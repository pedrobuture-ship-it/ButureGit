//! Issues e PRs pela CLI `gh`, que já guarda o login da pessoa.
use std::process::{Command, Stdio};

use serde::{Deserialize, Serialize};

use crate::erro::msg;
use crate::{plataforma, Resultado};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Entrada {
    pub number: u64,
    pub title: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct GitHub {
    pub issues: Vec<Entrada>,
    pub prs: Vec<Entrada>,
}

/// `dono/repo` quando a página é do GitHub.
pub fn repositorio(pagina: &str) -> Option<&str> {
    let resto = pagina.strip_prefix("https://github.com/")?;
    let ok = resto.split('/').count() == 2
        && !resto.starts_with('-')
        && resto.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c));
    ok.then_some(resto)
}

fn pedir(programa: &str, tipo: &str, repo: &str) -> Resultado<Vec<Entrada>> {
    let mut comando = Command::new(programa);
    comando
        .args([tipo, "list", "--repo", repo, "--limit", "30", "--json", "number,title,url"])
        .env("GH_PROMPT_DISABLED", "1")
        .stdin(Stdio::null());
    plataforma::preparar_comando(&mut comando);
    let saida = comando.output().map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => msg("Instale o GitHub CLI (gh) e entre com gh auth login."),
        _ => msg(format!("Não consegui executar o gh: {e}")),
    })?;
    if !saida.status.success() {
        return Err(msg(String::from_utf8_lossy(&saida.stderr).trim().to_string()));
    }
    serde_json::from_slice(&saida.stdout).map_err(|_| msg("Resposta inesperada do gh."))
}

pub fn listar(programa: &str, repo: &str) -> Resultado<GitHub> {
    Ok(GitHub { issues: pedir(programa, "issue", repo)?, prs: pedir(programa, "pr", repo)? })
}
