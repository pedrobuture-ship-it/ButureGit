use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::UNIX_EPOCH;

use crate::modelos::{BranchInfo, RepoInfo};
use crate::plataforma;

/// Comando git preparado para nunca pedir senha no terminal nem rodar o
/// `fsmonitor` configurado por um repositório desconhecido.
pub fn comando(dir: &Path) -> Command {
    let mut c = Command::new("git");
    c.args(["-c", "core.fsmonitor=false", "-c", "core.quotepath=false", "-C"])
        .arg(dir)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C.UTF-8")
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_INDEX_FILE")
        .stdin(Stdio::null());
    plataforma::preparar_comando(&mut c);
    c
}

/// Leitura: `GIT_OPTIONAL_LOCKS=0` impede que até o índice seja reescrito.
pub fn ler_saida(dir: &Path, args: &[&str]) -> Result<String, String> {
    let saida = comando(dir)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .args(args)
        .output()
        .map_err(|e| format!("git não executou: {e}"))?;
    if saida.status.success() {
        Ok(String::from_utf8_lossy(&saida.stdout).trim_end().to_string())
    } else {
        Err(String::from_utf8_lossy(&saida.stderr).trim().to_string())
    }
}

/// Remove usuário e senha da URL: tokens não podem parar em arquivos nem na tela.
pub fn limpar_url(url: &str) -> String {
    if let Some((esquema, resto)) = url.split_once("://") {
        let fim = resto.find(['/', '?', '#']).unwrap_or(resto.len());
        let (autoridade, caminho) = resto.split_at(fim);
        if let Some((usuario, host)) = autoridade.rsplit_once('@') {
            // Em SSH o usuário (git@) faz parte do endereço; a senha não.
            if esquema == "ssh" {
                let nome = usuario.split(':').next().unwrap_or("");
                return format!("{esquema}://{nome}@{host}{caminho}");
            }
            return format!("{esquema}://{host}{caminho}");
        }
    }
    url.to_string()
}

/// Endereço da página do repositório no navegador, quando dá para deduzir.
pub fn pagina_web(url: &str) -> Option<String> {
    let url = limpar_url(url);
    let (host, caminho) = if let Some(resto) = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://")) {
        resto.split_once('/')?
    } else if let Some(resto) = url.strip_prefix("ssh://") {
        let resto = resto.split_once('@').map_or(resto, |(_, r)| r);
        let (host, caminho) = resto.split_once('/')?;
        (host.split(':').next()?, caminho)
    } else {
        // formato scp: git@host:dono/repo.git
        let (antes, caminho) = url.split_once(':')?;
        let (_, host) = antes.split_once('@')?;
        (host, caminho)
    };
    let caminho = caminho.trim_end_matches('/').trim_end_matches(".git").trim_start_matches('/');
    (!host.is_empty() && !caminho.is_empty()).then(|| format!("https://{host}/{caminho}"))
}

pub fn remoto_principal(dir: &Path) -> Option<(String, String)> {
    let nomes = ler_saida(dir, &["remote"]).ok()?;
    let nome = nomes.lines().find(|n| *n == "origin").or_else(|| nomes.lines().next())?;
    let url = ler_saida(dir, &["config", "--get", &format!("remote.{nome}.url")]).ok()?;
    Some((nome.to_string(), url))
}

/// O git para Windows responde com `/`; isto deixa no padrão do sistema.
fn caminho_nativo(texto: &str) -> PathBuf {
    Path::new(texto).components().collect()
}

pub fn ler(caminho: &Path) -> RepoInfo {
    let mut info = RepoInfo {
        nome: caminho.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        caminho: caminho.to_string_lossy().into_owned(),
        ..Default::default()
    };

    let status = match ler_saida(caminho, &["status", "--porcelain=v2", "--branch"]) {
        Ok(s) => s,
        Err(e) => {
            info.erro = Some(e);
            return info;
        }
    };
    let mut tem_commits = true;
    for linha in status.lines() {
        if let Some(oid) = linha.strip_prefix("# branch.oid ") {
            tem_commits = oid != "(initial)";
        } else if let Some(head) = linha.strip_prefix("# branch.head ") {
            info.branch = (head != "(detached)").then(|| head.to_string());
        } else if let Some(ab) = linha.strip_prefix("# branch.ab ") {
            info.atras = ab.split_whitespace().nth(1).and_then(|v| v.trim_start_matches('-').parse().ok()).unwrap_or(0);
        } else if !linha.starts_with('#') && !linha.starts_with('!') && !linha.is_empty() {
            info.alteracoes += 1;
        }
    }

    if tem_commits {
        info.commits = ler_saida(caminho, &["rev-list", "--count", "HEAD"]).ok().and_then(|s| s.parse().ok()).unwrap_or(0);
        info.primeiro_commit = ler_saida(caminho, &["rev-list", "--max-parents=0", "HEAD"])
            .ok()
            .and_then(|s| s.lines().min().map(str::to_string));
    }

    let formato = "--format=%(refname:short)%09%(committerdate:unix)%09%(upstream:short)%09%(upstream:track,nobracket)";
    if let Ok(refs) = ler_saida(caminho, &["for-each-ref", formato, "refs/heads"]) {
        for linha in refs.lines() {
            let mut p = linha.split('\t');
            let nome = p.next().unwrap_or("").to_string();
            // A branch das notas do app não é uma branch do projeto.
            if nome.is_empty() || nome == crate::cofre::BRANCH {
                continue;
            }
            let ultimo_commit = p.next().and_then(|v| v.parse().ok()).unwrap_or(0);
            let upstream = p.next().filter(|v| !v.is_empty()).map(str::to_string);
            let situacao = p.next().unwrap_or("").to_string();
            info.branches.push(BranchInfo { nome, ultimo_commit, upstream, situacao });
        }
    }
    info.ultimo_commit = info.branches.iter().map(|b| b.ultimo_commit).max();

    if let Some((_, url)) = remoto_principal(caminho) {
        info.pagina = pagina_web(&url);
        info.remoto = Some(limpar_url(&url));
        if tem_commits {
            info.sem_push = ler_saida(caminho, &["rev-list", "--count", "--exclude=buturegit-notes", "--branches", "--not", "--remotes"])
                .ok()
                .and_then(|s| s.parse().ok())
                .unwrap_or(0);
        }
    }

    if let Ok(saida) = ler_saida(caminho, &["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"]) {
        let mut linhas = saida.lines();
        if let (Some(git_dir), Some(comum)) = (linhas.next(), linhas.next()) {
            info.ultimo_fetch = std::fs::metadata(PathBuf::from(comum).join("FETCH_HEAD"))
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs() as i64);
            if git_dir != comum {
                info.principal = caminho_nativo(comum).parent().map(|p| p.to_string_lossy().into_owned());
            }
        }
    }

    if let Ok(lista) = ler_saida(caminho, &["worktree", "list", "--porcelain"]) {
        info.worktrees = lista
            .lines()
            .filter_map(|l| l.strip_prefix("worktree "))
            .map(caminho_nativo)
            .filter(|p| p != caminho && *p != caminho.join(crate::cofre::PASTA))
            .map(|p| p.to_string_lossy().into_owned())
            .collect();
    }
    info
}
