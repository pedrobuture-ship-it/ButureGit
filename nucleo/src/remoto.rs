//! Fetch, pull e push. Só rodam quando a pessoa pede.
use std::io::Read;
use std::path::Path;
use std::process::Stdio;
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::erro::msg;
use crate::git;
use crate::Resultado;

const LIMITE: Duration = Duration::from_secs(120);

pub(crate) fn executar(dir: &Path, args: &[&str]) -> Resultado<String> {
    let mut filho = git::comando(dir).args(args).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn()?;
    let ler = |mut fluxo: Box<dyn Read + Send>| {
        std::thread::spawn(move || {
            let mut b = Vec::new();
            let _ = fluxo.read_to_end(&mut b);
            String::from_utf8_lossy(&b).into_owned()
        })
    };
    let saida = ler(Box::new(filho.stdout.take().expect("stdout pedido")));
    let erros = ler(Box::new(filho.stderr.take().expect("stderr pedido")));
    let inicio = Instant::now();
    let estado = loop {
        if let Some(estado) = filho.try_wait()? {
            break estado;
        }
        if inicio.elapsed() > LIMITE {
            let _ = filho.kill();
            let _ = filho.wait();
            return Err(msg("O git demorou mais de 2 minutos e foi interrompido."));
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let texto = format!("{}{}", saida.join().unwrap_or_default(), erros.join().unwrap_or_default());
    // Mensagens do git podem repetir a URL com o token.
    let texto = texto.split(' ').map(git::limpar_url).collect::<Vec<_>>().join(" ").trim().to_string();
    if estado.success() {
        Ok(if texto.is_empty() { "Tudo certo.".into() } else { texto })
    } else {
        Err(msg(texto))
    }
}

pub fn fetch(dir: &Path) -> Resultado<String> {
    executar(dir, &["fetch", "--all", "--prune"])
}

/// Só avanço direto: nunca cria merge nem reescreve commits.
pub fn pull(dir: &Path) -> Resultado<String> {
    executar(dir, &["pull", "--ff-only"])
}

#[derive(Debug, Clone, Serialize, serde::Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlanoPush {
    pub branch: String,
    pub remoto: String,
    pub destino: String,
    pub commits: u64,
    pub cria_upstream: bool,
}

pub fn planejar_push(dir: &Path) -> Resultado<PlanoPush> {
    let branch = git::ler_saida(dir, &["symbolic-ref", "--short", "HEAD"]).map_err(|_| msg("Nenhuma branch ativa."))?;
    let config = |chave: String| git::ler_saida(dir, &["config", "--get", &chave]).ok();
    let remoto_config = config(format!("branch.{branch}.remote"));
    let merge = config(format!("branch.{branch}.merge"));
    let (remoto, destino, cria_upstream) = match (remoto_config, merge) {
        (Some(r), Some(m)) if r != "." => (r, m.trim_start_matches("refs/heads/").to_string(), false),
        _ => {
            let (nome, _) = git::remoto_principal(dir).ok_or_else(|| msg("Este repositório não tem remoto."))?;
            (nome, branch.clone(), true)
        }
    };
    if remoto.starts_with('-') {
        return Err(msg("Nome de remoto inválido."));
    }
    let faixa = if cria_upstream {
        vec!["rev-list".to_string(), "--count".into(), branch.clone(), "--not".into(), format!("--remotes={remoto}")]
    } else {
        vec!["rev-list".to_string(), "--count".into(), format!("{branch}@{{upstream}}..{branch}")]
    };
    let faixa: Vec<&str> = faixa.iter().map(String::as_str).collect();
    let commits = git::ler_saida(dir, &faixa).ok().and_then(|s| s.parse().ok()).unwrap_or(0);
    Ok(PlanoPush { branch, remoto, destino, commits, cria_upstream })
}

/// Envia exatamente o que foi confirmado, sem `--force`.
pub fn push(dir: &Path, confirmado: &PlanoPush) -> Resultado<String> {
    let atual = planejar_push(dir)?;
    if atual != *confirmado {
        return Err(msg("O repositório mudou desde a confirmação. Confira de novo."));
    }
    let refspec = format!("refs/heads/{}:refs/heads/{}", atual.branch, atual.destino);
    let mut args = vec!["push"];
    if atual.cria_upstream {
        args.push("--set-upstream");
    }
    args.push(&atual.remoto);
    args.push(&refspec);
    executar(dir, &args)
}
