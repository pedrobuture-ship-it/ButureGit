//! Testes com repositórios temporários. Nada aqui toca nos repos reais.
use std::path::{Path, PathBuf};
use std::process::Command;

use buturegit_nucleo::config::Config;
use buturegit_nucleo::modelos::{Edicao, RepoInfo, Tipo};
use buturegit_nucleo::servico::Servico;
use buturegit_nucleo::{Erro, git, github, plataforma, remoto};
use tempfile::TempDir;

fn g(dir: &Path, args: &[&str]) -> String {
    let saida = Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["-c", "user.name=Teste", "-c", "user.email=teste@exemplo.invalid", "-c", "commit.gpgsign=false"])
        .args(args)
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .output()
        .unwrap();
    assert!(saida.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&saida.stderr));
    String::from_utf8_lossy(&saida.stdout).trim().to_string()
}

fn repo(pasta: &Path, commits: u32) -> PathBuf {
    std::fs::create_dir_all(pasta).unwrap();
    g(pasta, &["init", "-q", "-b", "main"]);
    for i in 0..commits {
        std::fs::write(pasta.join("arquivo.txt"), format!("{} {i}", pasta.display())).unwrap();
        g(pasta, &["add", "."]);
        g(pasta, &["commit", "-q", "-m", &format!("commit {i}")]);
    }
    pasta.to_path_buf()
}

struct Cena {
    tmp: TempDir,
    servico: Servico,
}

impl Cena {
    fn nova() -> Cena {
        let tmp = TempDir::new().unwrap();
        let servico = Servico::novo(tmp.path().join("config"));
        let config = Config {
            pastas: vec![tmp.path().join("projetos").to_string_lossy().into_owned()],
            pasta_dados: tmp.path().join("dados").to_string_lossy().into_owned(),
            ..Default::default()
        };
        servico.salvar_config(config).unwrap();
        Cena { tmp, servico }
    }

    fn projetos(&self) -> PathBuf {
        self.tmp.path().join("projetos")
    }

    fn achar(&self, caminho: &Path) -> RepoInfo {
        let p = self.servico.panorama().unwrap();
        p.repos.into_iter().find(|r| Path::new(&r.caminho) == caminho).expect("repo na lista")
    }
}

fn tarefa(titulo: &str) -> Edicao {
    Edicao { titulo: titulo.into(), prioridade: "alta".into(), status: "a-fazer".into(), ..Default::default() }
}

#[test]
fn le_os_casos_dificeis_e_bate_com_o_git() {
    let c = Cena::nova();
    let vazio = repo(&c.projetos().join("vazio"), 0);
    std::fs::write(vazio.join("solto"), "x").unwrap();
    let acentos = repo(&c.projetos().join("a/Projeto Ação"), 3);
    let repetido = repo(&c.projetos().join("b/Projeto Ação"), 1);
    let solto = repo(&c.projetos().join("solto"), 2);
    g(&solto, &["checkout", "-q", "--detach"]);
    let principal = repo(&c.projetos().join("principal"), 2);
    let ligado = c.projetos().join("principal-ramo");
    g(&principal, &["worktree", "add", "-q", ligado.to_str().unwrap(), "-b", "ramo"]);
    repo(&c.projetos().join("node_modules/ignorado"), 1);
    repo(&c.projetos().join(".oculto/escondido"), 1);

    let panorama = c.servico.panorama().unwrap();
    let nomes: Vec<&str> = panorama.repos.iter().map(|r| r.nome.as_str()).collect();
    assert_eq!(panorama.repos.len(), 5, "{nomes:?}");

    let v = c.achar(&vazio);
    assert_eq!((v.commits, v.alteracoes, v.sem_push, v.remoto), (0, 1, 0, None));
    assert_eq!(v.branch.as_deref(), Some("main"));

    let a = c.achar(&acentos);
    assert_eq!(a.commits.to_string(), g(&acentos, &["rev-list", "--count", "HEAD"]));
    let b = c.achar(&repetido);
    assert_ne!(a.id, b.id);
    assert_eq!(a.id, "projeto-acao");

    assert_eq!(c.achar(&solto).branch, None);
    let p = c.achar(&principal);
    assert_eq!(p.worktrees, vec![ligado.to_string_lossy().into_owned()]);
    assert_eq!(p.branches.len(), 2);

    let dados = c.servico.dados();
    assert!(dados.join("LEIA-ME-IA.md").is_file());
    assert!(dados.join("projeto-acao/projeto.md").is_file());
}

#[test]
fn pasta_movida_leva_as_notas() {
    let c = Cena::nova();
    let antes = repo(&c.projetos().join("app"), 2);
    let id = c.achar(&antes).id;
    c.servico.criar(&id, Tipo::Tarefa, &tarefa("Testar")).unwrap();

    let depois = c.projetos().join("outra/app-renomeado");
    std::fs::create_dir_all(depois.parent().unwrap()).unwrap();
    std::fs::rename(&antes, &depois).unwrap();
    let r = c.achar(&depois);
    assert_eq!(r.id, id);
    assert_eq!(r.tarefas_abertas, 1);
}

#[test]
fn primeiro_commit_depois_nao_separa_o_projeto() {
    let c = Cena::nova();
    let pasta = repo(&c.projetos().join("novo"), 0);
    let id = c.achar(&pasta).id;
    std::fs::write(pasta.join("a"), "a").unwrap();
    g(&pasta, &["add", "."]);
    g(&pasta, &["commit", "-q", "-m", "um"]);
    assert_eq!(c.achar(&pasta).id, id);
}

#[test]
fn orfao_pode_ser_religado() {
    let c = Cena::nova();
    let antes = repo(&c.projetos().join("sem-commits"), 0);
    let id = c.achar(&antes).id;
    c.servico.criar(&id, Tipo::Nota, &Edicao { titulo: "Ideias".into(), ..Default::default() }).unwrap();
    let depois = c.projetos().join("novo-nome");
    std::fs::rename(&antes, &depois).unwrap();

    let p = c.servico.panorama().unwrap();
    assert_eq!(p.orfaos.len(), 1);
    let novo_id = p.repos[0].id.clone();
    assert_ne!(novo_id, id);

    // Religar mexe na lixeira (pasta vazia do projeto novo); só com ambiente isolado.
    if std::env::var_os("BUTUREGIT_TESTAR_LIXEIRA").is_some() {
        c.servico.religar(&id, &novo_id).unwrap();
        let r = c.achar(&depois);
        assert_eq!((r.id, r.notas), (id, 1));
    }
}

#[test]
fn markdown_preserva_campos_e_detecta_conflito() {
    let c = Cena::nova();
    let pasta = repo(&c.projetos().join("app"), 1);
    let id = c.achar(&pasta).id;
    let item = c.servico.criar(&id, Tipo::Tarefa, &tarefa("Corrigir login: celular")).unwrap();
    assert_eq!(item.arquivo, "0001-corrigir-login-celular.md");
    assert_eq!(item.titulo, "Corrigir login: celular");

    // Edição externa, como a de uma IA.
    let arquivo = c.servico.dados().join(&id).join("tarefas").join(&item.arquivo);
    let texto = std::fs::read_to_string(&arquivo).unwrap().replace("status: a-fazer", "status: fazendo\nresponsavel: ia");
    std::fs::write(&arquivo, texto).unwrap();

    let mut edicao = tarefa("Corrigir login");
    let erro = c.servico.salvar(&id, Tipo::Tarefa, &item.arquivo, &edicao, &item.versao).unwrap_err();
    let Erro::Conflito(atual) = erro else { panic!("esperava conflito") };
    assert_eq!(atual.status, "fazendo");

    edicao.status = "feita".into();
    edicao.corpo = "Feito.\n\n---\n\ncom separador no corpo".into();
    let salvo = c.servico.salvar(&id, Tipo::Tarefa, &item.arquivo, &edicao, &atual.versao).unwrap();
    assert_eq!(salvo.status, "feita");
    assert!(salvo.concluida.is_some());
    assert_eq!(salvo.corpo.trim_end(), edicao.corpo);
    assert!(std::fs::read_to_string(&arquivo).unwrap().contains("responsavel: ia"));

    let segundo = c.servico.criar(&id, Tipo::Tarefa, &tarefa("Outra")).unwrap();
    assert!(segundo.arquivo.starts_with("0002-"));
}

#[test]
fn arquivo_invalido_nunca_e_sobrescrito() {
    let c = Cena::nova();
    let pasta = repo(&c.projetos().join("app"), 1);
    let id = c.achar(&pasta).id;
    let tarefas = c.servico.dados().join(&id).join("tarefas");
    std::fs::create_dir_all(&tarefas).unwrap();
    for (nome, conteudo) in [
        ("quebrado.md", "---\ntitulo: a: b\n---\ntexto"),
        ("aberto.md", "---\ntitulo: x\nsem fim"),
        ("valor.md", "---\ntitulo: x\nprioridade: gigante\n---\n"),
        ("sem-cabecalho.md", "só texto"),
    ] {
        std::fs::write(tarefas.join(nome), conteudo).unwrap();
        let item = c.servico.itens(&id, Tipo::Tarefa).unwrap().into_iter().find(|i| i.arquivo == nome).unwrap();
        assert!(item.aviso.is_some(), "{nome}");
        assert!(c.servico.salvar(&id, Tipo::Tarefa, nome, &tarefa("Y"), &item.versao).is_err(), "{nome}");
        assert_eq!(std::fs::read_to_string(tarefas.join(nome)).unwrap(), conteudo);
    }
    // Arquivo com CRLF e acento na prioridade é aceito.
    std::fs::write(tarefas.join("crlf.md"), "---\r\ntitulo: Windows\r\nprioridade: Média\r\n---\r\ncorpo\r\n").unwrap();
    let item = c.servico.itens(&id, Tipo::Tarefa).unwrap().into_iter().find(|i| i.arquivo == "crlf.md").unwrap();
    assert_eq!((item.aviso, item.prioridade.as_str()), (None, "media"));
}

#[test]
fn nao_sai_da_pasta_de_dados() {
    let c = Cena::nova();
    for ruim in ["..", "../x", "a/b", ".oculto", "C:x", ""] {
        assert!(c.servico.itens(ruim, Tipo::Tarefa).is_err(), "{ruim}");
        assert!(c.servico.criar(ruim, Tipo::Tarefa, &tarefa("x")).is_err(), "{ruim}");
    }
    assert!(c.servico.salvar("p", Tipo::Nota, "../../fora.md", &tarefa("x"), "0").is_err());
    assert!(c.servico.ler_anexo("p", "../anexos/../../segredo").is_err());
    assert!(c.servico.ler_anexo("p", "/etc/passwd").is_err());
    assert!(c.servico.abrir_url("file:///etc/passwd").is_err());
}

#[test]
fn anexos_aceitam_so_imagens() {
    let c = Cena::nova();
    let png = [0x89, b'P', b'N', b'G', 13, 10, 26, 10, 0];
    let link = c.servico.anexar("p", "Meu Print.png", &png).unwrap();
    assert!(link.starts_with("../anexos/") && link.ends_with("-meu-print.png"), "{link}");
    assert!(c.servico.ler_anexo("p", &link).unwrap().starts_with("data:image/png;base64,"));
    assert_ne!(c.servico.anexar("p", "Meu Print.png", &png).unwrap(), link);
    assert!(c.servico.anexar("p", "x.svg", b"<svg onload=alert(1)>").is_err());
}

#[test]
fn urls_nao_guardam_token_e_viram_pagina() {
    assert_eq!(git::limpar_url("https://user:ghp_abc@github.com/a/b.git"), "https://github.com/a/b.git");
    assert_eq!(git::limpar_url("ssh://git:senha@host:22/a/b"), "ssh://git@host:22/a/b");
    for url in ["git@github.com:a/b.git", "https://x@github.com/a/b", "ssh://git@github.com:22/a/b.git"] {
        assert_eq!(git::pagina_web(url).as_deref(), Some("https://github.com/a/b"), "{url}");
    }
    assert_eq!(git::pagina_web("/pasta/local.git"), None);
    assert_eq!(github::repositorio("https://github.com/a/b"), Some("a/b"));
    assert_eq!(github::repositorio("https://gitlab.com/a/b"), None);
}

#[test]
fn comando_respeita_aspas() {
    assert_eq!(plataforma::dividir_comando(r#""/opt/Meu Editor/bin" -n  {caminho}"#), ["/opt/Meu Editor/bin", "-n", "{caminho}"]);
}

#[test]
fn fetch_pull_e_push_contra_um_remoto_local() {
    let c = Cena::nova();
    let remoto_nu = c.tmp.path().join("remoto.git");
    std::fs::create_dir_all(&remoto_nu).unwrap();
    g(&remoto_nu, &["init", "-q", "--bare", "-b", "main"]);
    let a = repo(&c.projetos().join("a"), 1);
    g(&a, &["remote", "add", "origin", remoto_nu.to_str().unwrap()]);

    let r = c.achar(&a);
    assert_eq!(r.sem_push, 1);
    let plano = c.servico.planejar_push(&r.id).unwrap();
    assert_eq!((plano.commits, plano.cria_upstream, plano.destino.as_str()), (1, true, "main"));
    c.servico.push(&r.id, &plano).unwrap();
    assert_eq!(c.achar(&a).sem_push, 0);

    let b = c.projetos().join("b");
    g(c.tmp.path(), &["clone", "-q", remoto_nu.to_str().unwrap(), b.to_str().unwrap()]);
    std::fs::write(b.join("novo"), "1").unwrap();
    g(&b, &["add", "."]);
    g(&b, &["commit", "-q", "-m", "de b"]);
    let plano_b = remoto::planejar_push(&b).unwrap();
    remoto::push(&b, &plano_b).unwrap();

    c.servico.fetch(&r.id).unwrap();
    let r = c.achar(&a);
    assert_eq!(r.atras, 1);
    assert!(r.ultimo_fetch.is_some());
    c.servico.pull(&r.id).unwrap();
    assert!(a.join("novo").exists());

    // Plano velho: um commit novo depois da confirmação.
    std::fs::write(a.join("x"), "1").unwrap();
    g(&a, &["add", "."]);
    g(&a, &["commit", "-q", "-m", "x"]);
    let velho = c.servico.planejar_push(&r.id).unwrap();
    std::fs::write(a.join("y"), "1").unwrap();
    g(&a, &["add", "."]);
    g(&a, &["commit", "-q", "-m", "y"]);
    assert!(c.servico.push(&r.id, &velho).is_err());

    // Históricos divergentes: o pull recusa em vez de criar merge.
    g(&b, &["pull", "-q", "--ff-only"]);
    std::fs::write(b.join("z"), "1").unwrap();
    g(&b, &["add", "."]);
    g(&b, &["commit", "-q", "-m", "z"]);
    remoto::push(&b, &remoto::planejar_push(&b).unwrap()).unwrap();
    assert!(c.servico.pull(&r.id).is_err());
    assert!(c.servico.push(&r.id, &c.servico.planejar_push(&r.id).unwrap()).is_err(), "push sem force");
}

#[test]
fn busca_exporta_e_gera_pedido() {
    let c = Cena::nova();
    let pasta = repo(&c.projetos().join("app"), 1);
    let id = c.achar(&pasta).id;
    let item = c.servico.criar(&id, Tipo::Tarefa, &tarefa("Botão azul")).unwrap();
    assert_eq!(c.servico.buscar_itens("BOTÃO").len(), 1);
    assert!(c.servico.buscar_itens("  ").is_empty());

    let pedido = c.servico.pedido_para_ia(&id, Some((Tipo::Tarefa, &item.arquivo))).unwrap();
    assert!(pedido.contains("LEIA-ME-IA.md") && pedido.contains(&item.arquivo));
    assert!(pedido.contains(pasta.to_str().unwrap()));

    let zip = c.tmp.path().join("saida/backup.zip");
    c.servico.exportar(Some(zip.clone())).unwrap();
    let arquivo = zip::ZipArchive::new(std::fs::File::open(&zip).unwrap()).unwrap();
    let nomes: Vec<&str> = arquivo.file_names().collect();
    assert!(nomes.iter().any(|n| n.ends_with(&item.arquivo)), "{nomes:?}");
    assert!(c.servico.exportar(Some(zip)).is_err(), "não sobrescreve");
}

#[test]
fn vigia_percebe_edicao_externa() {
    let tmp = TempDir::new().unwrap();
    let (envio, recepcao) = std::sync::mpsc::channel();
    let _vigia = buturegit_nucleo::vigia::vigiar(&[tmp.path().to_path_buf()], move || {
        let _ = envio.send(());
    })
    .unwrap();
    std::thread::sleep(std::time::Duration::from_millis(200));
    std::fs::write(tmp.path().join("projeto.md"), "gerado").unwrap();
    assert!(recepcao.recv_timeout(std::time::Duration::from_millis(700)).is_err());
    std::fs::write(tmp.path().join("nota.md"), "oi").unwrap();
    assert!(recepcao.recv_timeout(std::time::Duration::from_secs(5)).is_ok());
}

#[test]
fn excluir_manda_para_a_lixeira() {
    if std::env::var_os("BUTUREGIT_TESTAR_LIXEIRA").is_none() {
        return;
    }
    let c = Cena::nova();
    let item = c.servico.criar("p", Tipo::Tarefa, &tarefa("Apagar")).unwrap();
    c.servico.excluir("p", Tipo::Tarefa, &item.arquivo).unwrap();
    assert!(c.servico.itens("p", Tipo::Tarefa).unwrap().is_empty());

    // Só aparece no próprio projeto e no próprio tipo.
    let na_lixeira = c.servico.lixeira("p", Tipo::Tarefa).unwrap();
    assert_eq!((na_lixeira.len(), na_lixeira[0].item.titulo.as_str()), (1, "Apagar"));
    assert!(na_lixeira[0].quando > 1_700_000_000);
    assert!(c.servico.lixeira("outro", Tipo::Tarefa).unwrap().is_empty());
    assert!(c.servico.lixeira("p", Tipo::Nota).unwrap().is_empty());

    // O número foi reaproveitado enquanto ela estava lá: a que volta ganha outro, e nada é sobrescrito.
    let nova = c.servico.criar("p", Tipo::Tarefa, &tarefa("Apagar")).unwrap();
    assert_eq!(nova.arquivo, item.arquivo);
    assert!(c.servico.recuperar("p", Tipo::Tarefa, "inventada").is_err());
    let volta = c.servico.recuperar("p", Tipo::Tarefa, &na_lixeira[0].chave).unwrap();
    assert_eq!(volta.arquivo, "0002-apagar.md");
    assert_eq!(c.servico.itens("p", Tipo::Tarefa).unwrap().len(), 2);
    assert!(c.servico.lixeira("p", Tipo::Tarefa).unwrap().is_empty());
}

#[cfg(unix)]
#[test]
fn github_le_a_saida_do_gh() {
    use std::os::unix::fs::PermissionsExt;
    let tmp = TempDir::new().unwrap();
    let falso = tmp.path().join("gh");
    std::fs::write(&falso, "#!/bin/sh\necho '[{\"number\":7,\"title\":\"Erro\",\"url\":\"https://github.com/a/b/issues/7\"}]'\n").unwrap();
    std::fs::set_permissions(&falso, std::fs::Permissions::from_mode(0o755)).unwrap();
    // Executar um script recém-gravado pode dar "Text file busy" com testes em paralelo.
    let mut r = github::listar(falso.to_str().unwrap(), "a/b");
    for _ in 0..20 {
        if r.is_ok() {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(50));
        r = github::listar(falso.to_str().unwrap(), "a/b");
    }
    let r = r.unwrap();
    assert_eq!((r.issues[0].number, r.prs.len()), (7, 1));
}

fn commitar(dir: &Path, mensagem: &str) -> String {
    g(dir, &["add", "-A"]);
    g(dir, &["commit", "-q", "-m", mensagem]);
    g(dir, &["rev-parse", "HEAD"])
}

#[test]
fn historico_e_diff_batem_com_o_git() {
    let c = Cena::nova();
    let r = repo(&c.projetos().join("h"), 0);
    let escrever = |nome: &str, texto: &[u8]| std::fs::write(r.join(nome), texto).unwrap();
    escrever("Ação com espaço.txt", b"um\ndois\ntres\n");
    escrever("mover.txt", b"a\nb\nc\nd\ne\nf\n");
    let inicial = commitar(&r, "inicial: acentos ç");
    g(&r, &["checkout", "-q", "-b", "lado"]);
    escrever("lado.txt", b"x\n");
    let do_lado = commitar(&r, "no lado");
    g(&r, &["checkout", "-q", "main"]);
    g(&r, &["mv", "mover.txt", "movido.txt"]);
    escrever("Ação com espaço.txt", b"um\nDOIS\ntres\n");
    escrever("bin.dat", &[0, 1, 2, 3, 0]);
    // O Windows não aceita este nome.
    #[cfg(unix)]
    escrever(":(glob)*", b"nome estranho\n");
    let meio = commitar(&r, "renomeia | altera\n\nCorpo da mensagem.");
    g(&r, &["merge", "-q", "--no-ff", "lado", "-m", "junta o lado"]);
    g(&r, &["tag", "v1"]);
    let junta = g(&r, &["rev-parse", "HEAD"]);
    c.achar(&r);
    let id = c.achar(&r).id;

    let h = c.servico.historico(&id, None, 200).unwrap();
    assert_eq!(h.total, 4);
    let esperado = g(&r, &["log", "--topo-order", "--branches", "--tags", "--remotes", "HEAD", "--format=%H"]);
    assert_eq!(h.commits.iter().map(|c| c.hash.as_str()).collect::<Vec<_>>(), esperado.lines().collect::<Vec<_>>());
    assert_eq!(h.colunas, 2);
    assert_eq!(h.commits[0].hash, junta);
    assert_eq!(h.commits[0].pais.len(), 2);
    let nomes: Vec<(&str, &str)> = h.commits[0].refs.iter().map(|r| (r.tipo, r.nome.as_str())).collect();
    assert!(nomes.contains(&("atual", "main")) && nomes.contains(&("tag", "v1")), "{nomes:?}");
    // O merge abre uma segunda coluna e o commit inicial fecha as duas.
    assert_eq!(h.commits[0].tracos.iter().filter(|t| t.parte == "baixo").count(), 2);
    let ultimo = h.commits.last().unwrap();
    assert_eq!((ultimo.hash.as_str(), ultimo.coluna), (inicial.as_str(), 0));
    assert!(ultimo.tracos.iter().all(|t| t.parte == "cima"));

    assert_eq!(c.servico.historico(&id, Some("lado"), 200).unwrap().total, 2);
    assert!(c.servico.historico(&id, Some("--all"), 200).is_err());
    assert_eq!(c.servico.historico(&id, None, 2).unwrap().commits.len(), 2);

    let d = c.servico.commit(&id, &meio[..8]).unwrap();
    assert_eq!(d.hash, meio);
    assert!(d.mensagem.ends_with("Corpo da mensagem."));
    assert_eq!(d.titulo, "renomeia | altera");
    let achar = |n: &str| d.arquivos.iter().find(|a| a.caminho == n).unwrap_or_else(|| panic!("{n}"));
    assert_eq!(achar("movido.txt").situacao, "R");
    assert_eq!(achar("movido.txt").antigo.as_deref(), Some("mover.txt"));
    assert_eq!(achar("bin.dat").mais, None);
    let acentos = achar("Ação com espaço.txt");
    assert_eq!((acentos.mais, acentos.menos), (Some(1), Some(1)));
    #[cfg(unix)]
    assert_eq!(achar(":(glob)*").situacao, "A");

    let diff = c.servico.diff(&id, &meio, "Ação com espaço.txt", None, false).unwrap();
    let linhas: Vec<(char, Option<u32>, Option<u32>, &str)> =
        diff.blocos[0].linhas.iter().map(|l| (l.tipo, l.antes, l.depois, l.texto.as_str())).collect();
    assert_eq!(
        linhas,
        [(' ', Some(1), Some(1), "um"), ('-', Some(2), None, "dois"), ('+', None, Some(2), "DOIS"), (' ', Some(3), Some(3), "tres")]
    );
    #[cfg(unix)]
    assert_eq!(c.servico.diff(&id, &meio, ":(glob)*", None, false).unwrap().total_linhas, 1);
    assert!(c.servico.diff(&id, &meio, "bin.dat", None, false).unwrap().binario);
    // Merge compara com o primeiro pai; o commit inicial, com o vazio.
    let merge = c.servico.commit(&id, &junta).unwrap();
    assert_eq!(merge.arquivos.iter().map(|a| a.caminho.as_str()).collect::<Vec<_>>(), ["lado.txt"]);
    assert_eq!(c.servico.commit(&id, &inicial).unwrap().arquivos.len(), 2);
    assert_eq!(c.servico.commit(&id, &do_lado).unwrap().arquivos.len(), 1);
    assert!(c.servico.commit(&id, "HEAD").is_err());

    let vazio = repo(&c.projetos().join("nada"), 0);
    let id = c.achar(&vazio).id;
    assert_eq!(c.servico.historico(&id, None, 200).unwrap().total, 0);
}

#[test]
fn diff_grande_so_vem_quando_pedido_e_nada_externo_roda() {
    let c = Cena::nova();
    let r = repo(&c.projetos().join("g"), 0);
    let marca = c.tmp.path().join("executou");
    let comando = format!("touch {}", marca.display());
    g(&r, &["config", "diff.external", &comando]);
    g(&r, &["config", "diff.evil.textconv", &comando]);
    g(&r, &["config", "log.showSignature", "true"]);
    g(&r, &["config", "gpg.program", &comando]);
    std::fs::write(r.join(".gitattributes"), "* diff=evil\n").unwrap();
    std::fs::write(r.join("grande.txt"), "linha\n".repeat(1600)).unwrap();
    let hash = commitar(&r, "grande");
    let id = c.achar(&r).id;
    c.servico.historico(&id, None, 10).unwrap();
    c.servico.commit(&id, &hash).unwrap();
    let cortado = c.servico.diff(&id, &hash, "grande.txt", None, false).unwrap();
    assert!(cortado.cortado && cortado.blocos.is_empty() && cortado.total_linhas == 1600);
    let inteiro = c.servico.diff(&id, &hash, "grande.txt", None, true).unwrap();
    assert_eq!(inteiro.blocos[0].linhas.len(), 1600);
    assert!(!marca.exists(), "o repositório conseguiu executar um programa");
}

#[test]
fn ligar_commits_conclui_desfaz_e_preserva_o_arquivo() {
    let c = Cena::nova();
    let r = repo(&c.projetos().join("v"), 0);
    std::fs::write(r.join("a"), "1").unwrap();
    g(&r, &["add", "."]);
    g(&r, &["commit", "-q", "-m", "Corrige: login #1", "--date", "2026-11-05T12:00:00"]);
    let a = g(&r, &["rev-parse", "HEAD"]);
    std::fs::write(r.join("a"), "2").unwrap();
    let b = commitar(&r, "outro");
    let id = c.achar(&r).id;
    let t = c.servico.criar(&id, Tipo::Tarefa, &tarefa("Login")).unwrap();
    let arquivo = PathBuf::from(&c.servico.dados().join(&id).join("tarefas").join(&t.arquivo));
    // Campo desconhecido e corpo sobrevivem.
    let original = std::fs::read_to_string(&arquivo).unwrap().replace("prioridade:", "extra: fica\nprioridade:") + "\nDescrição.\n";
    std::fs::write(&arquivo, &original).unwrap();
    let ler = || c.servico.itens(&id, Tipo::Tarefa).unwrap().remove(0);

    let ligada = c.servico.ligar_commits(&id, &t.arquivo, &ler().versao, &[a[..9].to_string()], true).unwrap();
    assert_eq!((ligada.item.status.as_str(), ligada.item.concluida.as_deref()), ("feita", Some("2026-11-05")));
    assert_eq!((ligada.item.commits[0].hash.as_str(), ligada.item.commits[0].titulo.as_str()), (a.as_str(), "Corrige: login #1"));
    let texto = std::fs::read_to_string(&arquivo).unwrap();
    assert!(texto.contains("extra: fica") && texto.contains("Descrição."), "{texto}");

    // Desfazer devolve byte a byte; a segunda vez não faz nada.
    assert_eq!(c.servico.desfazer(ligada.desfazer).unwrap().status, "a-fazer");
    assert_eq!(std::fs::read_to_string(&arquivo).unwrap(), original);
    assert!(c.servico.desfazer(ligada.desfazer).is_err());

    // Vários de uma vez, sem concluir e sem repetir.
    let ligada = c.servico.ligar_commits(&id, &t.arquivo, &ler().versao, &[a.clone(), b.clone()], false).unwrap();
    assert_eq!((ligada.item.status.as_str(), ligada.item.commits.len()), ("a-fazer", 2));
    let de_novo = c.servico.ligar_commits(&id, &t.arquivo, &ligada.item.versao, &[a[..7].to_string()], false).unwrap();
    assert_eq!(de_novo.item.commits.len(), 2);
    // Salvar pelo editor não perde os vínculos.
    let salva = c.servico.salvar(&id, Tipo::Tarefa, &t.arquivo, &tarefa("Outro título"), &de_novo.item.versao).unwrap();
    assert_eq!(salva.commits.len(), 2);
    let sem = c.servico.desligar_commit(&id, &t.arquivo, &salva.versao, &a).unwrap();
    assert_eq!(sem.item.commits.iter().map(|v| v.hash.as_str()).collect::<Vec<_>>(), [b.as_str()]);

    // Versão velha é conflito, e desfazer não passa por cima de edição externa.
    assert!(matches!(c.servico.ligar_commits(&id, &t.arquivo, &salva.versao, std::slice::from_ref(&a), true), Err(Erro::Conflito(_))));
    std::fs::write(&arquivo, std::fs::read_to_string(&arquivo).unwrap() + "\nda IA\n").unwrap();
    assert!(c.servico.desfazer(sem.desfazer).is_err());
    assert!(std::fs::read_to_string(&arquivo).unwrap().contains("da IA"));
    assert!(c.servico.ligar_commits(&id, &t.arquivo, &ler().versao, &["--all".into()], true).is_err());

    // Formas que uma IA escreve: curta, só dígitos sem aspas e lixo (que fica no arquivo).
    std::fs::write(&arquivo, "---\ntitulo: X\nstatus: feita\ncommits:\n- \"1a2b3c4\"\n- 1234567\n- nada disso\n---\n").unwrap();
    let lida = ler();
    assert_eq!(lida.commits.iter().map(|v| v.hash.as_str()).collect::<Vec<_>>(), ["1a2b3c4", "1234567"]);
    c.servico.ligar_commits(&id, &t.arquivo, &lida.versao, &[a], false).unwrap();
    assert!(std::fs::read_to_string(&arquivo).unwrap().contains("nada disso"));
    std::fs::write(&arquivo, "---\ntitulo: X\ncommits: texto solto\n---\n").unwrap();
    assert!(c.servico.ligar_commits(&id, &t.arquivo, &ler().versao, &[b], false).is_err());
}

#[test]
fn leia_me_so_e_atualizado_se_ninguem_editou() {
    let c = Cena::nova();
    repo(&c.projetos().join("l"), 1);
    let arquivo = c.servico.dados().join("LEIA-ME-IA.md");
    std::fs::create_dir_all(c.servico.dados()).unwrap();
    std::fs::write(&arquivo, include_str!("../src/leia_me_ia_v1.md")).unwrap();
    c.servico.panorama().unwrap();
    assert_eq!(std::fs::read_to_string(&arquivo).unwrap(), include_str!("../src/leia_me_ia.md"));
    std::fs::write(&arquivo, "minhas regras").unwrap();
    c.servico.panorama().unwrap();
    assert_eq!(std::fs::read_to_string(&arquivo).unwrap(), "minhas regras");
}

#[test]
fn revisoes_contam_so_os_novos_e_preservam_o_arquivo() {
    let c = Cena::nova();
    let r = repo(&c.projetos().join("rev"), 0);
    std::fs::write(r.join("a"), "0").unwrap();
    g(&r, &["add", "."]);
    // Commit antigo: não vira pendência.
    let antigo = Command::new("git").arg("-C").arg(&r)
        .args(["-c", "user.name=T", "-c", "user.email=t@exemplo.invalid", "commit", "-q", "-m", "antigo"])
        .env("GIT_COMMITTER_DATE", "2020-01-01T00:00:00Z").env("GIT_AUTHOR_DATE", "2020-01-01T00:00:00Z").status().unwrap();
    assert!(antigo.success());
    std::fs::create_dir_all(c.servico.dados()).unwrap();
    let hora = chrono::Local::now().timestamp() - 3600;
    std::fs::write(c.servico.dados().join(".revisar-desde"), hora.to_string()).unwrap();
    assert_eq!(c.achar(&r).a_revisar, 0);
    std::fs::write(r.join("a"), "1").unwrap();
    let um = commitar(&r, "um: com dois pontos");
    std::fs::write(r.join("a"), "2").unwrap();
    let dois = commitar(&r, "dois");
    let id = c.achar(&r).id;
    assert_eq!(c.achar(&r).a_revisar, 2);

    c.servico.revisar(&id, std::slice::from_ref(&um), true, Some("Falta teste\n\"aspas\" e : pontos")).unwrap();
    assert_eq!(c.achar(&r).a_revisar, 1);
    let lidas = c.servico.revisoes(&id).unwrap();
    assert_eq!(lidas.desde, hora);
    assert_eq!((lidas.lista[0].hash.as_str(), lidas.lista[0].comentario.as_str()), (um.as_str(), "Falta teste\n\"aspas\" e : pontos"));
    let arquivo = c.servico.dados().join(&id).join("revisoes.md");
    assert!(std::fs::read_to_string(&arquivo).unwrap().contains("  > Falta teste"));

    // Desmarcar mantém o comentário; vários de uma vez.
    c.servico.revisar(&id, std::slice::from_ref(&um), false, None).unwrap();
    assert_eq!(c.achar(&r).a_revisar, 2);
    c.servico.revisar(&id, &[um.clone(), dois.clone()], true, None).unwrap();
    assert_eq!(c.achar(&r).a_revisar, 0);
    assert!(c.servico.revisoes(&id).unwrap().lista.iter().any(|x| x.comentario.starts_with("Falta teste")));
    // Sem marca e sem comentário sai da lista.
    c.servico.revisar(&id, std::slice::from_ref(&dois), false, Some("")).unwrap();
    assert_eq!(c.servico.revisoes(&id).unwrap().lista.len(), 1);

    // Campo desconhecido e texto escrito à mão ficam; hash curto vale.
    std::fs::write(&arquivo, format!("---\nextra: 1\nrevisoes:\n- \"{}\"\n---\n\nMeu texto.\n", &dois[..8])).unwrap();
    assert_eq!(c.achar(&r).a_revisar, 1);
    c.servico.revisar(&id, &[um], true, None).unwrap();
    let texto = std::fs::read_to_string(&arquivo).unwrap();
    assert!(texto.contains("extra: 1") && texto.contains("Meu texto.") && !texto.contains("gerada pelo"), "{texto}");
    // Arquivo inválido: erro, e nada é sobrescrito.
    std::fs::write(&arquivo, "---\nrevisoes: [\n---\n").unwrap();
    assert!(c.servico.revisar(&id, &[dois], true, None).is_err());
    assert_eq!(std::fs::read_to_string(&arquivo).unwrap(), "---\nrevisoes: [\n---\n");
}

#[test]
fn amend_e_percebido_e_so_religa_quando_pedem() {
    let c = Cena::nova();
    let r = repo(&c.projetos().join("am"), 1);
    std::fs::write(r.join("b"), "1").unwrap();
    let velho = commitar(&r, "vai mudar");
    let id = c.achar(&r).id;
    let t = c.servico.criar(&id, Tipo::Tarefa, &tarefa("Amend")).unwrap();
    let t = c.servico.ligar_commits(&id, &t.arquivo, &t.versao, std::slice::from_ref(&velho), true).unwrap().item;
    assert!(c.servico.vinculos_perdidos(&id).unwrap().is_empty());

    std::fs::write(r.join("b"), "2").unwrap();
    g(&r, &["add", "-A"]);
    // Outra data de gravação, para o hash mudar mesmo no mesmo segundo.
    g(&r, &["commit", "-q", "--amend", "--no-edit"]);
    let novo = g(&r, &["rev-parse", "HEAD"]);
    assert_ne!(velho, novo);
    let perdidos = c.servico.vinculos_perdidos(&id).unwrap();
    assert_eq!((perdidos.len(), perdidos[0].hash.as_str(), perdidos[0].sugestao.as_deref()), (1, velho.as_str(), Some(novo.as_str())));
    // Nada mudou sozinho.
    assert_eq!(c.servico.itens(&id, Tipo::Tarefa).unwrap()[0].versao, t.versao);

    let religada = c.servico.religar_commit(&id, &t.arquivo, &t.versao, &velho, &novo).unwrap().item;
    assert_eq!(religada.commits.iter().map(|v| v.hash.as_str()).collect::<Vec<_>>(), [novo.as_str()]);
    assert_eq!(religada.status, "feita");
    assert!(c.servico.vinculos_perdidos(&id).unwrap().is_empty());

    // Mensagem diferente: avisa, mas sem sugestão.
    g(&r, &["commit", "-q", "--amend", "-m", "outra coisa"]);
    let perdidos = c.servico.vinculos_perdidos(&id).unwrap();
    assert_eq!((perdidos.len(), perdidos[0].sugestao.is_none()), (1, true));
}
