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
    assert_eq!(info.notas_pendentes, 0, "sem remoto não há o que enviar");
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
    // No Windows o caminho vem com `\\`.
    let barras = pedido.replace('\\', "/");
    assert!(barras.contains("ButureGitNotes/README.md") && barras.contains("concluidas"), "{pedido}");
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

// ---- envio, recebimento e dois PCs ----

/// Remoto em outra pasta deste computador, com os dois commits da pessoa NÃO enviados.
fn com_remoto(c: &Cena) -> PathBuf {
    let bare = c.tmp.path().join("remoto.git");
    g(c.tmp.path(), &["init", "-q", "--bare", "-b", "main", bare.to_str().unwrap()]);
    g(&c.repo, &["remote", "add", "origin", bare.to_str().unwrap()]);
    g(&c.repo, &["push", "-q", "origin", "HEAD~1:refs/heads/main"]);
    c.info();
    bare
}

fn refs(bare: &Path) -> String {
    g(bare, &["for-each-ref", "--format=%(refname) %(objectname)"])
}

fn enviar(c: &Cena) {
    let plano = c.servico.planejar_envio(&c.id).unwrap();
    c.servico.enviar_notas(&c.id, &plano).unwrap();
}

/// Outro computador: clone do remoto, outra configuração e outros dados.
fn outro_pc(bare: &Path) -> Cena {
    let tmp = TempDir::new().unwrap();
    let repo = tmp.path().join("projetos/app");
    std::fs::create_dir_all(repo.parent().unwrap()).unwrap();
    g(tmp.path(), &["clone", "-q", bare.to_str().unwrap(), repo.to_str().unwrap()]);
    g(&repo, &["config", "user.name", "Outro"]);
    g(&repo, &["config", "user.email", "outro@exemplo.invalid"]);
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

#[test]
fn envia_so_as_notas_e_nunca_o_commit_nao_enviado() {
    let c = Cena::nova();
    let bare = com_remoto(&c);
    c.servico.ativar_notas(&c.id).unwrap();
    c.criar("um");
    let (antes, main_no_remoto) = (c.estado(), g(&bare, &["rev-parse", "main"]));

    let plano = c.servico.planejar_envio(&c.id).unwrap();
    assert!(plano.arquivos.iter().any(|a| a.caminho.starts_with("tarefas/")), "{:?}", plano.arquivos);
    assert!(plano.ha_o_que_enviar && plano.suspeitas.is_empty());
    c.servico.enviar_notas(&c.id, &plano).unwrap();

    assert_eq!(antes, c.estado());
    assert_eq!(g(&bare, &["rev-parse", "main"]), main_no_remoto, "o commit não enviado continua só no PC");
    assert_eq!(g(&bare, &["for-each-ref", "--format=%(refname)"]), "refs/heads/buturegit-notes\nrefs/heads/main");
    let enviado = g(&bare, &["ls-tree", "-r", "--name-only", "buturegit-notes"]);
    assert!(enviado.contains("tarefas/0001-um.md") && !enviado.contains("a.txt"), "{enviado}");
    assert_eq!(c.info().notas_pendentes, 0);
    assert!(!c.servico.planejar_envio(&c.id).unwrap().ha_o_que_enviar);
}

#[test]
fn hooks_do_projeto_nao_rodam_e_mudanca_depois_da_confirmacao_barra() {
    let c = Cena::nova();
    com_remoto(&c);
    let marca = c.tmp.path().join("rodou");
    for hook in ["pre-commit", "pre-push", "post-checkout", "post-commit", "commit-msg"] {
        let caminho = c.repo.join(".git/hooks").join(hook);
        std::fs::write(&caminho, format!("#!/bin/sh\ntouch {}\nexit 1\n", marca.display())).unwrap();
        #[cfg(unix)]
        std::fs::set_permissions(&caminho, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
    }
    c.servico.ativar_notas(&c.id).unwrap();
    let um = c.criar("um");
    let plano = c.servico.planejar_envio(&c.id).unwrap();
    std::fs::write(c.notas().join("tarefas").join(&um), "---\ntitulo: mudou\n---\n").unwrap();
    assert!(c.servico.enviar_notas(&c.id, &plano).is_err());
    enviar(&c);
    assert!(!marca.exists());
}

#[test]
fn arquivo_que_nao_e_nota_nao_sai() {
    let c = Cena::nova();
    let bare = com_remoto(&c);
    c.servico.ativar_notas(&c.id).unwrap();
    std::fs::write(c.notas().join("codigo.rs"), "fn main(){}").unwrap();
    c.criar("um");
    enviar(&c);
    assert!(!g(&bare, &["ls-tree", "-r", "--name-only", "buturegit-notes"]).contains("codigo.rs"));

    // Se alguém fizer commit dele à mão na branch, o app recusa o envio inteiro.
    g(&c.notas(), &["add", "codigo.rs"]);
    g(&c.notas(), &["commit", "-qm", "codigo"]);
    let antes = refs(&bare);
    assert!(c.servico.planejar_envio(&c.id).is_err());
    assert_eq!(antes, refs(&bare));
}

#[test]
fn acha_segredo_mesmo_que_so_no_historico() {
    let c = Cena::nova();
    com_remoto(&c);
    c.servico.ativar_notas(&c.id).unwrap();
    let nota = c.notas().join("notas/x.md");
    let segredo = format!("token: ghp_{}\n", "a1".repeat(20));
    std::fs::write(&nota, &segredo).unwrap();
    g(&c.notas(), &["add", "-A"]);
    g(&c.notas(), &["commit", "-qm", "com segredo"]);
    std::fs::write(&nota, "limpo\n").unwrap();

    let plano = c.servico.planejar_envio(&c.id).unwrap();
    assert!(plano.suspeitas.iter().any(|s| s.arquivo == "notas/x.md" && s.tipo == "token do GitHub"), "{:?}", plano.suspeitas);
}

#[test]
fn reconhece_segredos_sem_alarme_em_texto_comum() {
    use buturegit_nucleo::envio::suspeitas_em;
    for texto in [
        "-----BEGIN OPENSSH PRIVATE KEY-----",
        "postgres://admin:s3nha@db.interno/x",
        "password=Xk9!mmqp2",
        r#"{"api_key": "abc123def456"}"#,
    ] {
        assert!(!suspeitas_em(texto).is_empty(), "{texto}");
    }
    for texto in ["token: precisa renovar", "a senha fica no cofre", "ver https://exemplo.com/a@b", "secret = variavel"] {
        assert!(suspeitas_em(texto).is_empty(), "{texto}");
    }
}

#[test]
fn entende_os_enderecos_do_github() {
    use buturegit_nucleo::envio::slug_github;
    for url in [
        "https://github.com/a/b.git",
        "https://x-token@github.com/a/b",
        "git@github.com:a/b.git",
        "ssh://git@github.com/a/b.git",
    ] {
        assert_eq!(slug_github(url).as_deref(), Some("a/b"), "{url}");
    }
    for url in ["https://github.com.evil.example/a/b", "https://example.com/github.com/a/b", "git@gitlab.com:a/b"] {
        assert_eq!(slug_github(url), None, "{url}");
    }
}

/// `gh` falso e `ssh` falso que entrega o envio a uma pasta local.
#[cfg(unix)]
#[test]
fn repositorio_publico_so_envia_depois_de_liberado() {
    let c = Cena::nova();
    let bare = com_remoto(&c);
    let ssh = c.tmp.path().join("ssh.sh");
    std::fs::write(&ssh, format!("for a; do ultimo=$a; done\nexec ${{ultimo%% *}} '{}'\n", bare.display())).unwrap();
    let gh = c.tmp.path().join("gh.sh");
    let responder = |visibilidade: &str, permissao: &str| {
        std::fs::write(&gh, format!("echo '{{\"visibility\":\"{visibilidade}\",\"viewerPermission\":\"{permissao}\"}}'\n")).unwrap();
    };
    g(&c.repo, &["remote", "set-url", "origin", "git@github.com:pessoa/app.git"]);
    g(&c.repo, &["config", "core.sshCommand", &format!("sh {}", ssh.display())]);
    g(&c.repo, &["config", "ssh.variant", "simple"]);
    c.servico.usar_gh(&format!("sh {}", gh.display()));
    c.info();
    c.servico.ativar_notas(&c.id).unwrap();
    c.criar("um");

    responder("PUBLIC", "ADMIN");
    let plano = c.servico.planejar_envio(&c.id).unwrap();
    assert!(!plano.liberado);
    assert!(c.servico.enviar_notas(&c.id, &plano).is_err());
    assert!(!refs(&bare).contains("buturegit-notes"));
    // A interface mentir que liberou não adianta.
    let mut falso = plano.clone();
    falso.liberado = true;
    assert!(c.servico.enviar_notas(&c.id, &falso).is_err());

    c.servico.liberar_envio(&c.id, true).unwrap();
    enviar(&c);
    assert!(refs(&bare).contains("buturegit-notes"));

    // Sem permissão de escrita, nem liberado.
    responder("PUBLIC", "READ");
    c.criar("dois");
    let plano = c.servico.planejar_envio(&c.id).unwrap();
    assert!(plano.destino.sem_escrita && c.servico.enviar_notas(&c.id, &plano).is_err());

    // Se o gh falhar, vale como público.
    std::fs::write(&gh, "exit 1\n").unwrap();
    let destino = c.servico.destino_das_notas(&c.id).unwrap();
    assert_eq!(destino.visibilidade, buturegit_nucleo::envio::Visibilidade::Desconhecida);
}

fn textos(c: &Cena) -> Vec<(String, String)> {
    let mut l: Vec<_> = c.servico.itens(&c.id, Tipo::Tarefa).unwrap().into_iter().map(|i| (i.arquivo, i.titulo)).collect();
    l.sort();
    l
}

fn editar(c: &Cena, arquivo: &str, titulo: &str) {
    let item = c.servico.itens(&c.id, Tipo::Tarefa).unwrap().into_iter().find(|i| i.arquivo == arquivo).unwrap();
    c.servico
        .salvar(&c.id, Tipo::Tarefa, arquivo, &tarefa(titulo, "a-fazer"), &item.versao)
        .unwrap();
}

#[test]
fn dois_pcs_juntam_sem_perder_nada() {
    let um = Cena::nova();
    let bare = com_remoto(&um);
    um.servico.ativar_notas(&um.id).unwrap();
    let base = um.criar("base");
    let outra = um.criar("outra");
    enviar(&um);

    let dois = outro_pc(&bare);
    assert!(dois.info().notas_no_remoto);
    dois.servico.ativar_notas(&dois.id).unwrap();
    assert_eq!(textos(&dois), textos(&um), "o outro PC recebe as notas");

    // Cada um cria uma tarefa (mesmo número) e um conclui o que o outro edita.
    um.criar("do primeiro");
    editar(&um, &outra, "editada no primeiro");
    enviar(&um);
    dois.criar("do segundo");
    dois.salvar_status(&outra, "feita");

    let plano = dois.servico.planejar_envio(&dois.id).unwrap();
    assert!(plano.atras > 0);
    assert!(dois.servico.enviar_notas(&dois.id, &plano).is_err(), "com novidades no remoto, não envia");
    let r = dois.servico.receber_notas(&dois.id, &Default::default()).unwrap();
    assert!(r.conflitos.is_empty(), "{:?}", r.conflitos);

    let lista = textos(&dois);
    assert_eq!(lista.len(), 4, "{lista:?}");
    let numeros: std::collections::HashSet<_> = lista.iter().map(|(a, _)| a[..4].to_string()).collect();
    assert_eq!(numeros.len(), 4, "número repetido é renumerado: {lista:?}");
    assert!(dois.notas().join("concluidas").join(&outra).is_file(), "a conclusão e a edição se juntam");
    assert!(lista.iter().any(|(a, t)| *a == outra && t == "editada no primeiro"));
    assert!(lista.iter().any(|(a, _)| *a == base));
    enviar(&dois);
    um.servico.receber_notas(&um.id, &Default::default()).unwrap();
    assert_eq!(textos(&um), textos(&dois));
}

#[test]
fn conflito_pergunta_antes_e_respeita_a_escolha() {
    use buturegit_nucleo::envio::Escolha;
    for escolha in [Escolha::Meu, Escolha::Deles, Escolha::Ambos] {
        let um = Cena::nova();
        let bare = com_remoto(&um);
        um.servico.ativar_notas(&um.id).unwrap();
        let arquivo = um.criar("base");
        enviar(&um);
        let dois = outro_pc(&bare);
        dois.servico.ativar_notas(&dois.id).unwrap();
        editar(&um, &arquivo, "versão do primeiro");
        enviar(&um);
        editar(&dois, &arquivo, "versão do segundo");

        let antes = textos(&dois);
        let r = dois.servico.receber_notas(&dois.id, &Default::default()).unwrap();
        assert_eq!(r.conflitos.len(), 1);
        assert!(r.conflitos[0].meu.as_ref().unwrap().contains("do segundo"));
        assert!(r.conflitos[0].deles.as_ref().unwrap().contains("do primeiro"));
        assert_eq!(textos(&dois), antes, "sem escolha, nada muda nem ganha marcas de conflito");

        let escolhas = [(r.conflitos[0].caminho.clone(), escolha)].into_iter().collect();
        assert!(dois.servico.receber_notas(&dois.id, &escolhas).unwrap().conflitos.is_empty());
        let titulos: Vec<String> = textos(&dois).into_iter().map(|(_, t)| t).collect();
        match escolha {
            Escolha::Meu => assert_eq!(titulos, ["versão do segundo"]),
            Escolha::Deles => assert_eq!(titulos, ["versão do primeiro"]),
            Escolha::Ambos => assert_eq!(titulos.len(), 2, "{titulos:?}"),
        }
        enviar(&dois);
    }
}

#[test]
fn apagada_em_um_pc_e_editada_no_outro_tambem_pergunta() {
    use buturegit_nucleo::envio::Escolha;
    let um = Cena::nova();
    let bare = com_remoto(&um);
    um.servico.ativar_notas(&um.id).unwrap();
    let arquivo = um.criar("base");
    enviar(&um);
    let dois = outro_pc(&bare);
    dois.servico.ativar_notas(&dois.id).unwrap();
    std::fs::remove_file(um.notas().join("tarefas").join(&arquivo)).unwrap();
    enviar(&um);
    editar(&dois, &arquivo, "ainda preciso");

    let r = dois.servico.receber_notas(&dois.id, &Default::default()).unwrap();
    assert!(r.conflitos[0].deles.is_none() && r.conflitos[0].meu.is_some());
    let escolhas = [(r.conflitos[0].caminho.clone(), Escolha::Deles)].into_iter().collect();
    dois.servico.receber_notas(&dois.id, &escolhas).unwrap();
    assert!(textos(&dois).is_empty());
}

#[test]
fn dois_pcs_que_criaram_a_pasta_separados_se_juntam() {
    let um = Cena::nova();
    let bare = com_remoto(&um);
    let dois = outro_pc(&bare);
    // Ativam antes de qualquer um enviar: históricos sem parentesco.
    um.servico.ativar_notas(&um.id).unwrap();
    dois.servico.ativar_notas(&dois.id).unwrap();
    um.criar("do primeiro");
    dois.criar("do segundo");
    enviar(&um);
    let r = dois.servico.receber_notas(&dois.id, &Default::default()).unwrap();
    assert!(r.conflitos.is_empty(), "{:?}", r.conflitos);
    assert_eq!(textos(&dois).len(), 2);
    enviar(&dois);
}

#[test]
fn revisoes_de_dois_pcs_se_somam() {
    let um = Cena::nova();
    let bare = com_remoto(&um);
    g(&um.repo, &["push", "-q", "origin", "main"]);
    um.servico.ativar_notas(&um.id).unwrap();
    enviar(&um);
    let dois = outro_pc(&bare);
    dois.servico.ativar_notas(&dois.id).unwrap();
    let cabeca = g(&um.repo, &["rev-parse", "HEAD"]);
    let anterior = g(&um.repo, &["rev-parse", "HEAD~1"]);
    um.servico.revisar(&um.id, std::slice::from_ref(&cabeca), true, Some("visto no primeiro")).unwrap();
    enviar(&um);
    dois.servico.revisar(&dois.id, &[anterior], true, None).unwrap();
    dois.servico.revisar(&dois.id, std::slice::from_ref(&cabeca), true, Some("visto no segundo")).unwrap();

    let r = dois.servico.receber_notas(&dois.id, &Default::default()).unwrap();
    assert!(r.conflitos.is_empty(), "{:?}", r.conflitos);
    let lista = dois.servico.revisoes(&dois.id).unwrap().lista;
    assert_eq!(lista.len(), 2);
    let comentario = &lista.iter().find(|r| cabeca.starts_with(&r.hash) || r.hash.starts_with(&cabeca)).unwrap().comentario;
    assert!(comentario.contains("primeiro") && comentario.contains("segundo"), "{comentario}");
}
