//! ButureGitNotes. Só repositórios temporários.
use std::path::{Path, PathBuf};
use std::process::Command;

use buturegit_nucleo::config::Config;
use buturegit_nucleo::modelos::{Edicao, RepoInfo, Tipo};
use buturegit_nucleo::servico::Servico;
use tempfile::TempDir;

const PNG: &[u8] = &[0x89, b'P', b'N', b'G', 1, 2, 3];

fn g(dir: &Path, args: &[&str]) -> String {
    let saida = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "commit.gpgsign=false"])
        .args(args)
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .output()
        .unwrap();
    assert!(saida.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&saida.stderr));
    String::from_utf8_lossy(&saida.stdout).trim().to_string()
}

struct Cena {
    tmp: TempDir,
    servico: Servico,
    repo: PathBuf,
    id: String,
}

impl Cena {
    /// Um repositório com commit, mudança preparada, mudança solta e arquivo novo.
    fn nova() -> Cena {
        let tmp = TempDir::new().unwrap();
        let repo = tmp.path().join("projetos/app");
        std::fs::create_dir_all(&repo).unwrap();
        g(&repo, &["init", "-q", "-b", "main"]);
        g(&repo, &["config", "user.name", "Teste"]);
        g(&repo, &["config", "user.email", "teste@exemplo.invalid"]);
        std::fs::write(repo.join("a.txt"), "1").unwrap();
        g(&repo, &["add", "."]);
        g(&repo, &["commit", "-qm", "base"]);
        std::fs::write(repo.join("a.txt"), "2").unwrap();
        g(&repo, &["commit", "-qam", "segundo"]);
        std::fs::write(repo.join("preparado.txt"), "p").unwrap();
        g(&repo, &["add", "preparado.txt"]);
        std::fs::write(repo.join("a.txt"), "solto").unwrap();
        std::fs::write(repo.join("novo.txt"), "n").unwrap();
        let servico = Servico::novo(tmp.path().join("config"));
        let config = Config {
            pastas: vec![tmp.path().join("projetos").to_string_lossy().into_owned()],
            pasta_dados: tmp.path().join("dados").to_string_lossy().into_owned(),
            ..Default::default()
        };
        servico.salvar_config(config).unwrap();
        let id = servico.panorama().unwrap().repos[0].id.clone();
        Cena { tmp, servico, repo, id }
    }

    fn info(&self) -> RepoInfo {
        self.servico.panorama().unwrap().repos.into_iter().find(|r| r.id == self.id).expect("repo na lista")
    }

    fn notas(&self) -> PathBuf {
        self.repo.join("ButureGitNotes")
    }

    fn base(&self) -> PathBuf {
        self.tmp.path().join("dados").join(&self.id)
    }

    /// Tudo que pertence à pessoa e não pode mudar.
    fn estado(&self) -> String {
        [
            g(&self.repo, &["rev-parse", "HEAD"]),
            g(&self.repo, &["symbolic-ref", "HEAD"]),
            g(&self.repo, &["status", "--porcelain", "--untracked-files=all"]),
            g(&self.repo, &["diff", "--cached"]),
            g(&self.repo, &["diff"]),
            g(&self.repo, &["stash", "list"]),
            g(&self.repo, &["log", "--format=%H %s", "main"]),
        ]
        .join("\n---\n")
    }

    fn criar(&self, titulo: &str) -> String {
        self.servico.criar(&self.id, Tipo::Tarefa, &tarefa(titulo, "a-fazer")).unwrap().arquivo
    }

    fn salvar_status(&self, arquivo: &str, status: &str) {
        let item = self.servico.itens(&self.id, Tipo::Tarefa).unwrap().into_iter().find(|i| i.arquivo == arquivo).unwrap();
        self.servico
            .salvar(&self.id, Tipo::Tarefa, arquivo, &tarefa(&item.titulo, status), &item.versao)
            .unwrap();
    }
}

fn tarefa(titulo: &str, status: &str) -> Edicao {
    Edicao { titulo: titulo.into(), prioridade: "alta".into(), status: status.into(), ..Default::default() }
}

#[test]
fn ativar_nao_toca_em_nada_do_projeto_e_leva_as_notas() {
    let c = Cena::nova();
    let aberta = c.criar("aberta");
    let feita = c.criar("pronta");
    c.salvar_status(&feita, "feita");
    c.servico.criar(&c.id, Tipo::Nota, &tarefa("ideia", "a-fazer")).unwrap();
    let link = c.servico.anexar(&c.id, "tela.png", PNG).unwrap();
    let antes = c.estado();

    c.servico.ativar_notas(&c.id).unwrap();

    assert_eq!(antes, c.estado(), "commits, preparados e alterações têm de ficar iguais");
    let n = c.notas();
    assert!(n.join("README.md").is_file() && n.join("vercel.json").is_file());
    assert!(n.join("tarefas").join(&aberta).is_file());
    assert!(n.join("concluidas").join(&feita).is_file());
    assert!(n.join("notas/ideia.md").is_file());
    assert!(c.servico.ler_anexo(&c.id, &link).unwrap().starts_with("data:image/png"));
    assert!(!c.base().join("tarefas").exists(), "o original sai do caminho");
    assert!(c.base().join(".copia-antes-das-notas").is_dir(), "mas fica guardado");
    assert_eq!(c.servico.itens(&c.id, Tipo::Tarefa).unwrap().len(), 2);
    // Ativar de novo não duplica nada.
    c.servico.ativar_notas(&c.id).unwrap();
    assert_eq!(c.servico.itens(&c.id, Tipo::Tarefa).unwrap().len(), 2);

    let info = c.info();
    assert!(info.notas_no_repo && info.notas_problema.is_none());
    assert!(info.notas_pendentes > 0);
    assert_eq!(info.worktrees, Vec::<String>::new());
    assert!(info.branches.iter().all(|b| b.nome != "buturegit-notes"));
    let historico = c.servico.historico(&c.id, None, 100).unwrap();
    assert_eq!(historico.commits.len(), 2, "o commit das notas não aparece na aba Commits");
    assert_eq!(c.servico.panorama().unwrap().repos.len(), 1, "a pasta não vira projeto");

    // `git add .`, `git clean -fdx` e trocar para uma branch antiga não afetam a pasta.
    g(&c.repo, &["stash", "-q", "-u"]);
    g(&c.repo, &["branch", "antiga", "HEAD~1"]);
    g(&c.repo, &["switch", "-q", "antiga"]);
    g(&c.repo, &["clean", "-fdxq"]);
    g(&c.repo, &["add", "."]);
    assert_eq!(g(&c.repo, &["status", "--porcelain"]), "");
    assert!(n.join("tarefas").join(&aberta).is_file());
}

#[test]
fn concluida_muda_de_pasta_e_volta() {
    let c = Cena::nova();
    c.servico.ativar_notas(&c.id).unwrap();
    let um = c.criar("um");
    let (tarefas, concluidas) = (c.notas().join("tarefas"), c.notas().join("concluidas"));

    c.salvar_status(&um, "feita");
    assert!(concluidas.join(&um).is_file() && !tarefas.join(&um).exists());
    // O número seguinte considera as concluídas.
    let dois = c.criar("dois");
    assert!(dois.starts_with("0002-"), "{dois}");
    c.salvar_status(&um, "a-fazer");
    assert!(tarefas.join(&um).is_file() && !concluidas.join(&um).exists());

    // Uma IA marca como feita direto no arquivo: o app organiza na leitura.
    let texto = std::fs::read_to_string(tarefas.join(&um)).unwrap().replace("a-fazer", "feita");
    std::fs::write(tarefas.join(&um), texto).unwrap();
    c.info();
    assert!(concluidas.join(&um).is_file());

    // Ligar commit concluindo, e desfazer.
    let versao = c.servico.itens(&c.id, Tipo::Tarefa).unwrap().into_iter().find(|i| i.arquivo == dois).unwrap().versao;
    let cabeca = g(&c.repo, &["rev-parse", "HEAD"]);
    let ligacao = c.servico.ligar_commits(&c.id, &dois, &versao, &[cabeca], true).unwrap();
    assert!(concluidas.join(&dois).is_file());
    c.servico.desfazer(ligacao.desfazer).unwrap();
    assert!(tarefas.join(&dois).is_file() && !concluidas.join(&dois).exists());

    let pedido = c.servico.pedido_para_ia(&c.id, Some((Tipo::Tarefa, &um))).unwrap();
    assert!(pedido.contains("ButureGitNotes/README.md") && pedido.contains("concluidas"), "{pedido}");
}

#[test]
fn desativar_traz_tudo_de_volta_e_reativar_recupera() {
    let c = Cena::nova();
    // Regra de ignorar do projeto que pegaria as imagens.
    std::fs::write(c.repo.join(".git/info/exclude"), "*.png\n").unwrap();
    let antes = c.estado();
    c.servico.ativar_notas(&c.id).unwrap();
    let feita = c.criar("pronta");
    c.salvar_status(&feita, "feita");
    c.servico.anexar(&c.id, "tela.png", PNG).unwrap();
    std::fs::write(c.notas().join(".directory"), "lixo do Dolphin").unwrap();

    c.servico.desativar_notas(&c.id).unwrap();

    assert!(!c.notas().exists());
    assert_eq!(antes, c.estado());
    assert_eq!(std::fs::read_to_string(c.repo.join(".git/info/exclude")).unwrap(), "*.png\n");
    assert!(c.base().join("tarefas").join(&feita).is_file());
    assert_eq!(std::fs::read_dir(c.base().join("anexos")).unwrap().count(), 1);
    let na_branch = g(&c.repo, &["ls-tree", "-r", "--name-only", "buturegit-notes"]);
    assert!(na_branch.contains(".png") && na_branch.contains(&format!("concluidas/{feita}")), "{na_branch}");
    assert!(!na_branch.contains(".directory"));
    assert!(!c.info().notas_no_repo);

    c.servico.ativar_notas(&c.id).unwrap();
    assert!(c.notas().join("concluidas").join(&feita).is_file());
    assert_eq!(c.servico.itens(&c.id, Tipo::Tarefa).unwrap().len(), 1, "nada duplicado");
}

#[test]
fn nao_desativa_com_arquivo_que_nao_sabe_guardar() {
    let c = Cena::nova();
    c.servico.ativar_notas(&c.id).unwrap();
    std::fs::write(c.notas().join("codigo.rs"), "fn main(){}").unwrap();
    assert!(c.servico.desativar_notas(&c.id).is_err());
    assert!(c.notas().join("codigo.rs").is_file());
}

#[test]
fn pasta_ou_branch_alheia_nao_e_tomada() {
    let c = Cena::nova();
    std::fs::create_dir(c.notas()).unwrap();
    std::fs::write(c.notas().join("meu.txt"), "x").unwrap();
    assert!(c.servico.ativar_notas(&c.id).is_err());
    assert!(c.notas().join("meu.txt").is_file());
    std::fs::remove_dir_all(c.notas()).unwrap();

    g(&c.repo, &["branch", "buturegit-notes"]);
    let cabeca = g(&c.repo, &["rev-parse", "buturegit-notes"]);
    assert!(c.servico.ativar_notas(&c.id).is_err());
    assert_eq!(g(&c.repo, &["rev-parse", "buturegit-notes"]), cabeca);
    assert!(!c.info().notas_no_repo);
}

#[test]
fn pasta_apagada_ou_em_outra_branch_avisa_e_nao_grava_no_lugar_errado() {
    let c = Cena::nova();
    let outro = c.tmp.path().join("outro-worktree");
    g(&c.repo, &["worktree", "add", "-q", "-b", "ramo", outro.to_str().unwrap()]);
    std::fs::rename(&outro, c.tmp.path().join("guardado")).unwrap();
    c.servico.ativar_notas(&c.id).unwrap();
    c.criar("um");
    std::fs::remove_dir_all(c.notas()).unwrap();

    assert!(c.info().notas_problema.is_some());
    assert!(c.servico.criar(&c.id, Tipo::Tarefa, &tarefa("dois", "a-fazer")).is_err());
    assert!(!c.base().join("tarefas").exists());

    c.servico.ativar_notas(&c.id).unwrap();
    assert!(c.info().notas_problema.is_none());
    // O worktree da pessoa (ausente no momento) continua registrado.
    assert!(g(&c.repo, &["worktree", "list"]).contains("outro-worktree"));
}

#[test]
fn repo_movido_continua_funcionando() {
    let c = Cena::nova();
    g(&c.repo, &["remote", "add", "origin", "https://exemplo.invalid/pessoa/app.git"]);
    c.info();
    c.servico.ativar_notas(&c.id).unwrap();
    let um = c.criar("um");
    let novo = c.tmp.path().join("projetos/app-movido");
    std::fs::rename(&c.repo, &novo).unwrap();

    let info = c.info();
    assert_eq!(Path::new(&info.caminho), novo);
    assert!(info.notas_problema.is_none(), "{:?}", info.notas_problema);
    assert_eq!(c.servico.itens(&c.id, Tipo::Tarefa).unwrap()[0].arquivo, um);
}

#[cfg(unix)]
#[test]
fn link_simbolico_vindo_da_branch_vira_texto() {
    let c = Cena::nova();
    c.servico.ativar_notas(&c.id).unwrap();
    let segredo = c.tmp.path().join("segredo.md");
    std::fs::write(&segredo, "senha").unwrap();
    std::os::unix::fs::symlink(&segredo, c.notas().join("notas/atalho.md")).unwrap();
    g(&c.notas(), &["add", "-A"]);
    g(&c.notas(), &["commit", "-qm", "link"]);
    c.servico.desativar_notas(&c.id).unwrap();
    c.servico.ativar_notas(&c.id).unwrap();
    let atalho = c.notas().join("notas/atalho.md");
    assert!(!atalho.symlink_metadata().unwrap().file_type().is_symlink());
    assert!(!std::fs::read_to_string(atalho).unwrap().contains("senha"));
}
