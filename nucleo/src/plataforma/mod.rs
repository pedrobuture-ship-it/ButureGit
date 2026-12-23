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

/// Um arquivo que está na lixeira do sistema.
pub struct NaLixeira {
    item: trash::TrashItem,
    /// Onde ele estava.
    pub original: PathBuf,
    /// Segundos desde 1970.
    pub quando: i64,
    /// Onde está o conteúdo agora.
    pub conteudo: PathBuf,
}

/// O que saiu de uma destas pastas e continua na lixeira.
pub fn listar_lixeira(pastas: &[PathBuf]) -> Resultado<Vec<NaLixeira>> {
    // O caminho anotado pode ter passado por um link simbólico.
    let real = |p: &Path| p.canonicalize().unwrap_or_else(|_| p.to_path_buf());
    let pastas: Vec<PathBuf> = pastas.iter().map(|p| real(p)).collect();
    let itens = trash::os_limited::list().map_err(|e| msg(format!("Não consegui ler a lixeira: {e}")))?;
    Ok(itens
        .into_iter()
        .filter(|i| pastas.contains(&real(&i.original_parent)))
        .map(|item| NaLixeira {
            original: item.original_path(),
            quando: item.time_deleted,
            conteudo: conteudo_na_lixeira(Path::new(&item.id)),
            item,
        })
        .collect())
}

impl NaLixeira {
    pub fn id(&self) -> String {
        self.item.id.to_string_lossy().into_owned()
    }

    /// Tira da lixeira de vez. Só depois de o conteúdo estar salvo em outro lugar.
    pub fn descartar(self) -> Resultado<()> {
        trash::os_limited::purge_all([self.item]).map_err(|e| msg(format!("Não consegui tirar da lixeira: {e}")))
    }
}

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

/// Onde está um programa. Um app aberto pelo menu nem sempre herda o PATH do
/// terminal, então olhamos também as pastas pessoais de instalação.
pub fn achar_programa(programa: &str) -> Option<PathBuf> {
    let nome = programa.trim();
    if nome.is_empty() {
        return None;
    }
    let caminho = Path::new(nome);
    if caminho.components().count() > 1 {
        return caminho.is_file().then(|| caminho.to_path_buf());
    }
    let extensoes: &[&str] = if cfg!(windows) { &["exe", "cmd", "bat"] } else { &[""] };
    let pessoais = [".local/bin", "bin", ".npm-global/bin", ".bun/bin", ".cargo/bin"].map(|p| pasta_pessoal().join(p));
    let do_path: Vec<PathBuf> = std::env::var_os("PATH").map(|p| std::env::split_paths(&p).collect()).unwrap_or_default();
    do_path.iter().chain(&pessoais).find_map(|pasta| {
        // Acrescenta em vez de trocar: "python3.12" tem ponto no nome.
        extensoes.iter().map(|e| pasta.join(if e.is_empty() { nome.into() } else { format!("{nome}.{e}") })).find(|c| c.is_file())
    })
}

/// Comando para um programa configurado, sem passar por shell.
pub fn comando_de(programa: &str) -> Resultado<Command> {
    let caminho = achar_programa(programa).ok_or_else(|| msg(format!("\"{programa}\" não foi encontrado.")))?;
    Ok(Command::new(caminho))
}
