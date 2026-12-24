use std::path::{Path, PathBuf};
use std::process::Command;

use crate::config::Programas;
use crate::erro::msg;
use crate::Resultado;

pub fn pasta_config() -> PathBuf {
    std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| super::pasta_pessoal().join(".config"))
        .join("buturegit")
}

pub fn pasta_documentos() -> PathBuf {
    Command::new("xdg-user-dir")
        .arg("DOCUMENTS")
        .output()
        .ok()
        .map(|s| PathBuf::from(String::from_utf8_lossy(&s.stdout).trim()))
        .filter(|p| p.is_absolute() && *p != super::pasta_pessoal())
        .unwrap_or_else(|| super::pasta_pessoal().join("Documents"))
}

pub fn programas_padrao() -> Programas {
    Programas {
        editor: "kate {caminho}".into(),
        terminal: "konsole --workdir {caminho}".into(),
        arquivos: "dolphin {caminho}".into(),
        lazygit: "konsole --workdir {caminho} -e lazygit".into(),
        claude: "claude".into(),
        agy: "agy".into(),
        codex: "codex".into(),
        gemini: "gemini".into(),
        opencode: "opencode".into(),
        shell: String::new(),
    }
}

/// O shell de login da pessoa, o mesmo que o terminal do sistema abre.
pub fn shell_padrao() -> String {
    std::env::var("SHELL").ok().filter(|s| Path::new(s).is_file()).unwrap_or_else(|| "/bin/sh".into())
}

pub fn abrir_url(url: &str) -> Resultado<()> {
    super::abrir_programa("xdg-open {caminho}", Path::new(url))
}

pub fn enviar_para_lixeira(caminho: &Path) -> Resultado<()> {
    let saida = Command::new("gio").arg("trash").arg("--").arg(caminho).output()?;
    if saida.status.success() {
        return Ok(());
    }
    Err(msg(format!(
        "Não foi possível mover para a lixeira: {}",
        String::from_utf8_lossy(&saida.stderr).trim()
    )))
}

/// O sistema guarda `info/x.trashinfo` e, ao lado, o arquivo em `files/x`.
pub fn conteudo_na_lixeira(id: &Path) -> PathBuf {
    let nome = id.file_stem().unwrap_or_default();
    id.parent().and_then(Path::parent).unwrap_or(id).join("files").join(nome)
}

pub fn preparar_comando(_comando: &mut Command) {}

/// Arquivos que um processo mantém abertos.
pub fn arquivos_abertos(pid: u32) -> Vec<PathBuf> {
    let Ok(lista) = std::fs::read_dir(format!("/proc/{pid}/fd")) else { return vec![] };
    lista.filter_map(|d| std::fs::read_link(d.ok()?.path()).ok()).collect()
}
