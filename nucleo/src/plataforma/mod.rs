//! Tudo que depende do sistema operacional fica nesta pasta.
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[cfg(not(windows))]
mod linux;
#[cfg(not(windows))]
pub use linux::*;

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::*;

use crate::erro::msg;
use crate::Resultado;

/// Divide um comando em argumentos, respeitando aspas. Não passa por shell.
pub fn dividir_comando(comando: &str) -> Vec<String> {
    let mut partes = Vec::new();
    let mut atual = String::new();
    let mut aspas: Option<char> = None;
    let mut tem = false;
    for c in comando.chars() {
        match aspas {
            Some(q) if c == q => aspas = None,
            Some(_) => atual.push(c),
            None if c == '"' || c == '\'' => {
                aspas = Some(c);
                tem = true;
            }
            None if c.is_whitespace() => {
                if tem || !atual.is_empty() {
                    partes.push(std::mem::take(&mut atual));
                    tem = false;
                }
            }
            None => atual.push(c),
        }
    }
    if tem || !atual.is_empty() {
        partes.push(atual);
    }
    partes
}

/// Executa o programa configurado, trocando `{caminho}` dentro de cada argumento.
/// A troca vem depois da divisão, então caminhos com espaços não quebram.
pub fn abrir_programa(modelo: &str, caminho: &Path) -> Resultado<()> {
    let caminho_texto = caminho.to_string_lossy();
    let partes: Vec<String> = dividir_comando(modelo)
        .into_iter()
        .map(|p| p.replace("{caminho}", &caminho_texto))
        .collect();
    let Some((programa, args)) = partes.split_first() else {
        return Err(msg("Nenhum programa configurado."));
    };
    let mut comando = Command::new(programa);
    comando.args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if caminho.is_dir() {
        comando.current_dir(caminho);
    }
    let mut filho = comando
        .spawn()
        .map_err(|e| msg(format!("Não consegui abrir \"{programa}\": {e}")))?;
    // Recolhe o processo quando ele terminar, para não sobrar zumbi.
    std::thread::spawn(move || {
        let _ = filho.wait();
    });
    Ok(())
}

pub fn pasta_pessoal() -> PathBuf {
    std::env::home_dir().unwrap_or_else(|| PathBuf::from("."))
}
