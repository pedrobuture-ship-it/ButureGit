use std::path::Path;
use std::process::Command;

use buturegit_nucleo::{alteracoes, git};
use tempfile::TempDir;

fn rodar(dir: &Path, args: &[&str]) -> String {
    let s = Command::new("git")
        .args(["-c", "user.name=Teste", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "-C"])
        .arg(dir)
        .args(args)
        .output()
        .unwrap();
    assert!(s.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&s.stderr));
    String::from_utf8_lossy(&s.stdout).trim_end().to_string()
}

fn gravar(dir: &Path, nome: &str, texto: &str) {
    let caminho = dir.join(nome);
    std::fs::create_dir_all(caminho.parent().unwrap()).unwrap();
    std::fs::write(caminho, texto).unwrap();
}

fn repo() -> TempDir {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    rodar(d, &["init", "-q", "-b", "main"]);
    for (chave, valor) in [("user.name", "Teste"), ("user.email", "t@t"), ("commit.gpgsign", "false"), ("core.autocrlf", "false")] {
        rodar(d, &["config", chave, valor]);
    }
    for nome in ["a.txt", "b.txt", "apagar.txt", "velho nome.txt"] {
        gravar(d, nome, &if nome == "a.txt" { "um\ndois\ntrês\n".to_string() } else { format!("conteúdo de {nome}\n") });
    }
    rodar(d, &["add", "."]);
    rodar(d, &["commit", "-qm", "início"]);
    t
}

fn situacoes(d: &Path) -> Vec<(String, String)> {
    alteracoes::listar(d).unwrap().arquivos.into_iter().map(|m| (m.caminho, m.situacao)).collect()
}

fn marcar(nomes: &[&str]) -> Vec<String> {
    nomes.iter().map(|s| s.to_string()).collect()
}

#[test]
fn commit_leva_so_o_que_foi_marcado() {
    let t = repo();
    let d = t.path();
    gravar(d, "a.txt", "mudou a\n");
    gravar(d, "b.txt", "mudou b\n");
    // Preparado por fora: tem de continuar preparado.
    rodar(d, &["add", "b.txt"]);
    std::fs::remove_file(d.join("apagar.txt")).unwrap();
    rodar(d, &["mv", "velho nome.txt", "nome novo ção.txt"]);
    gravar(d, "pasta/novo [1].txt", "novo\n");
    gravar(d, "fica.txt", "não marcado\n");
    gravar(d, "ButureGitNotes/x.md", "nota");

    let lista = alteracoes::listar(d).unwrap();
    assert_eq!(lista.branch.as_deref(), Some("main"));
    assert_eq!(lista.impedimento, None);
    assert!(!lista.arquivos.iter().any(|m| m.caminho.starts_with("ButureGitNotes")));
    let renomeado = lista.arquivos.iter().find(|m| m.situacao == "R").unwrap();
    assert_eq!((renomeado.caminho.as_str(), renomeado.antigo.as_deref()), ("nome novo ção.txt", Some("velho nome.txt")));

    let marcados = marcar(&["a.txt", "apagar.txt", "nome novo ção.txt", "pasta/novo [1].txt"]);
    let hash = alteracoes::commitar(d, &marcados, "  Só os marcados  ").unwrap();
    assert_eq!(rodar(d, &["rev-parse", "HEAD"]), hash);
    assert_eq!(rodar(d, &["log", "-1", "--format=%s"]), "Só os marcados");
    let no_commit = rodar(d, &["-c", "core.quotepath=false", "show", "--name-status", "--format=", "-M", "HEAD"]);
    assert_eq!(no_commit.lines().count(), 4, "{no_commit}");
    assert!(no_commit.contains("D\tapagar.txt") && no_commit.contains("nome novo ção.txt") && no_commit.contains("pasta/novo [1].txt"));
    assert_eq!(rodar(d, &["diff", "--cached", "--name-only"]), "b.txt");
    assert_eq!(situacoes(d), [("b.txt".into(), "M".into()), ("fica.txt".into(), "A".into())]);
    assert_eq!(std::fs::read_to_string(d.join("fica.txt")).unwrap(), "não marcado\n");
}

#[test]
fn recusa_o_que_nao_esta_na_lista_e_mensagem_vazia() {
    let t = repo();
    let d = t.path();
    gravar(d, "a.txt", "x\n");
    let antes = rodar(d, &["rev-parse", "HEAD"]);
    for (caminhos, mensagem) in [(marcar(&["a.txt"]), "  "), (marcar(&[]), "m"), (marcar(&["b.txt"]), "m"), (marcar(&["../fora"]), "m"), (marcar(&["."]), "m")] {
        assert!(alteracoes::commitar(d, &caminhos, mensagem).is_err(), "{caminhos:?}");
    }
    assert!(alteracoes::diff(d, "b.txt", false).is_err());
    assert_eq!(rodar(d, &["rev-parse", "HEAD"]), antes);
}

#[cfg(unix)]
#[test]
fn gancho_que_recusa_deixa_tudo_como_estava() {
    use std::os::unix::fs::PermissionsExt;
    let t = repo();
    let d = t.path();
    let gancho = d.join(".git/hooks/pre-commit");
    gravar(d, ".git/hooks/pre-commit", "#!/bin/sh\necho reprovado pelo gancho >&2\nexit 1\n");
    std::fs::set_permissions(&gancho, std::fs::Permissions::from_mode(0o755)).unwrap();
    gravar(d, "a.txt", "x\n");
    gravar(d, "novo.txt", "x\n");
    let antes = git::ler_saida(d, &["status", "--porcelain"]).unwrap();
    let erro = alteracoes::commitar(d, &marcar(&["a.txt", "novo.txt"]), "m").unwrap_err().to_string();
    assert!(erro.contains("reprovado pelo gancho"), "{erro}");
    assert_eq!(git::ler_saida(d, &["status", "--porcelain"]).unwrap(), antes);
}

#[test]
fn merge_pela_metade_e_head_solto_impedem() {
    let t = repo();
    let d = t.path();
    rodar(d, &["checkout", "-qb", "outra"]);
    gravar(d, "a.txt", "da outra\n");
    rodar(d, &["commit", "-qam", "outra"]);
    rodar(d, &["checkout", "-q", "main"]);
    gravar(d, "a.txt", "da main\n");
    rodar(d, &["commit", "-qam", "main"]);
    let _ = Command::new("git").arg("-C").arg(d).args(["merge", "outra"]).output().unwrap();
    let lista = alteracoes::listar(d).unwrap();
    assert!(lista.impedimento.unwrap().contains("merge"));
    assert_eq!(lista.arquivos[0].situacao, "U");
    assert!(alteracoes::commitar(d, &marcar(&["a.txt"]), "m").is_err());

    rodar(d, &["merge", "--abort"]);
    rodar(d, &["checkout", "-q", "--detach"]);
    gravar(d, "a.txt", "solto\n");
    assert!(alteracoes::listar(d).unwrap().impedimento.unwrap().contains("HEAD solto"));
}

#[test]
fn diff_do_alterado_do_novo_e_do_binario() {
    let t = repo();
    let d = t.path();
    gravar(d, "a.txt", "um\nDOIS\ntrês\n");
    gravar(d, "novo.rs", "fn a() {}\nfn b() {}\n");
    std::fs::write(d.join("foto.bin"), [0u8, 1, 2]).unwrap();
    let a = alteracoes::diff(d, "a.txt", false).unwrap();
    let tipos: String = a.blocos[0].linhas.iter().map(|l| l.tipo).collect();
    assert_eq!(tipos, " -+ ");
    let novo = alteracoes::diff(d, "novo.rs", false).unwrap();
    assert_eq!((novo.total_linhas, novo.blocos[0].linhas[1].depois), (2, Some(2)));
    assert!(alteracoes::diff(d, "foto.bin", false).unwrap().binario);
}

#[test]
fn primeiro_commit_de_um_repositorio_vazio() {
    let t = tempfile::tempdir().unwrap();
    let d = t.path();
    rodar(d, &["init", "-q", "-b", "main"]);
    for (chave, valor) in [("user.name", "Teste"), ("user.email", "t@t"), ("commit.gpgsign", "false")] {
        rodar(d, &["config", chave, valor]);
    }
    gravar(d, "a.txt", "x\n");
    assert_eq!(alteracoes::diff(d, "a.txt", false).unwrap().total_linhas, 1);
    alteracoes::commitar(d, &marcar(&["a.txt"]), "primeiro").unwrap();
    assert!(situacoes(d).is_empty());
}
