//! Implementação para Windows. Ainda não foi executada em um Windows real.
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use crate::config::Programas;
use crate::erro::msg;
use crate::Resultado;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub fn pasta_config() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| super::pasta_pessoal().join("AppData").join("Roaming"))
        .join("ButureGit")
}

fn powershell(script: &str) -> Command {
    let mut comando = Command::new("powershell.exe");
    comando.args(["-NoProfile", "-NonInteractive", "-Command", script]);
    comando.creation_flags(CREATE_NO_WINDOW);
    comando
}

pub fn pasta_documentos() -> PathBuf {
    // Respeita a pasta Documentos redirecionada (OneDrive, por exemplo).
    powershell("[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('MyDocuments')")
        .output()
        .ok()
        .map(|s| PathBuf::from(String::from_utf8_lossy(&s.stdout).trim()))
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| super::pasta_pessoal().join("Documents"))
}

pub fn programas_padrao() -> Programas {
    Programas {
        editor: "code.cmd {caminho}".into(),
        terminal: "wt.exe -d {caminho}".into(),
        arquivos: "explorer.exe {caminho}".into(),
        lazygit: "wt.exe -d {caminho} lazygit".into(),
        claude: "claude".into(),
        agy: "agy".into(),
        codex: "codex".into(),
        gemini: "gemini".into(),
        opencode: "opencode".into(),
        shell: String::new(),
    }
}

pub fn shell_padrao() -> String {
    // O PowerShell novo, se houver; senão o que vem com o Windows.
    if super::achar_programa("pwsh").is_some() { "pwsh".into() } else { "powershell".into() }
}

pub fn abrir_url(url: &str) -> Resultado<()> {
    // rundll32 entrega a URL ao navegador sem passar pelo cmd.
    super::abrir_programa("rundll32.exe url.dll,FileProtocolHandler {caminho}", Path::new(url))
}

pub fn enviar_para_lixeira(caminho: &Path) -> Resultado<()> {
    // O caminho vai por variável de ambiente para nunca virar código.
    let metodo = if caminho.is_dir() { "DeleteDirectory" } else { "DeleteFile" };
    let script = format!(
        "Add-Type -AssemblyName Microsoft.VisualBasic; [Microsoft.VisualBasic.FileIO.FileSystem]::{metodo}($env:BUTUREGIT_ALVO,'OnlyErrorDialogs','SendToRecycleBin')"
    );
    let saida = powershell(&script).env("BUTUREGIT_ALVO", caminho).output()?;
    if saida.status.success() && !caminho.exists() {
        return Ok(());
    }
    Err(msg("Não foi possível mover para a Lixeira."))
}

/// No Windows o identificador já é o caminho do arquivo dentro da Lixeira.
pub fn conteudo_na_lixeira(id: &Path) -> PathBuf {
    id.to_path_buf()
}

/// No Windows não há um jeito simples de saber: a situação fica como "aberta".
pub fn arquivos_abertos(_pid: u32) -> Vec<PathBuf> {
    Vec::new()
}

pub fn preparar_comando(comando: &mut Command) {
    comando.creation_flags(CREATE_NO_WINDOW);
}
