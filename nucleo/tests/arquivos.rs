use std::path::Path;
use std::process::Command;

use buturegit_nucleo::historico::{arquivo_do_repo, de_arquivo};

fn git(dir: &Path, args: &[&str]) {
    let ok = Command::new("git").current_dir(dir).env("GIT_CONFIG_GLOBAL", "/dev/null").args(args).status().unwrap();
    assert!(ok.success(), "git {args:?}");
}

#[test]
fn so_abre_o_que_esta_dentro_do_projeto() {
    let fora = tempfile::tempdir().unwrap();
    std::fs::write(fora.path().join("segredo.txt"), "x").unwrap();
    let repo = tempfile::tempdir().unwrap();
    std::fs::create_dir(repo.path().join("src")).unwrap();
    std::fs::write(repo.path().join("src/a.txt"), "a").unwrap();

    assert_eq!(arquivo_do_repo(repo.path(), "src/a.txt").unwrap(), repo.path().join("src/a.txt"));
    let absoluto = fora.path().join("segredo.txt");
    for ruim in ["", "..", "../segredo.txt", "src/../../x", "./src/a.txt", absoluto.to_str().unwrap(), "nao-existe"] {
        assert!(arquivo_do_repo(repo.path(), ruim).is_err(), "{ruim}");
    }
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(fora.path(), repo.path().join("atalho")).unwrap();
        assert!(arquivo_do_repo(repo.path(), "atalho/segredo.txt").is_err());
    }
}

#[test]
fn historico_de_um_arquivo_acompanha_o_nome() {
    let repo = tempfile::tempdir().unwrap();
    let d = repo.path();
    git(d, &["init", "-q", "-b", "main"]);
    git(d, &["config", "user.name", "Ana"]);
    git(d, &["config", "user.email", "ana@exemplo.invalid"]);
    git(d, &["config", "commit.gpgsign", "false"]);
    assert!(de_arquivo(d, "a.txt").unwrap().is_empty());
    std::fs::write(d.join("a.txt"), "uma linha\ne outra\n").unwrap();
    git(d, &["add", "."]);
    git(d, &["commit", "-qm", "Cria o a"]);
    git(d, &["mv", "a.txt", "b.txt"]);
    git(d, &["commit", "-qm", "Renomeia"]);
    std::fs::write(d.join("outro.txt"), "o").unwrap();
    git(d, &["add", "."]);
    git(d, &["commit", "-qm", "Outro"]);
    let titulos: Vec<String> = de_arquivo(d, "b.txt").unwrap().into_iter().map(|p| p.titulo).collect();
    assert_eq!(titulos, ["Renomeia", "Cria o a"]);
    // Um nome com cara de padrão é só um nome.
    assert!(de_arquivo(d, ":(glob)*").unwrap().is_empty());
}
