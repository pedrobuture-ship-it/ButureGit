//! Arquivos que a pessoa guarda para usar com IA, em `<dados>/<projeto>/documentos/`.
//! Ficam sempre na pasta de dados: nunca no Git nem na ButureGitNotes.
use std::fs::File;
use std::io::{ErrorKind, Read};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::{gravar_atomico, nome_seguro, pasta_base};
use crate::erro::msg;
use crate::Resultado;

pub const PASTA: &str = "documentos";
const MARCAS: &str = "documentos.json";
const PARCIAL: &str = ".parcial-";
/// De quanto em quanto a cópia avisa o progresso e olha se foi cancelada.
const BLOCO: u64 = 32 * 1024 * 1024;
/// Em bytes, com folga para o " (2)" e para o nome das miniaturas.
const NOME_MAXIMO: usize = 180;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Especie {
    Imagem,
    Video,
    Pdf,
    Outro,
}

pub fn extensao(nome: &str) -> String {
    Path::new(nome).extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase()
}

pub fn especie(nome: &str) -> Especie {
    match extensao(nome).as_str() {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "tif" | "tiff" | "avif" | "heic" | "svg" => Especie::Imagem,
        "mp4" | "mkv" | "webm" | "mov" | "avi" | "m4v" | "mpg" | "mpeg" | "ogv" | "3gp" | "flv" | "wmv" => Especie::Video,
        "pdf" => Especie::Pdf,
        _ => Especie::Outro,
    }
}

/// Só estes o app manda abrir: um programa ou script guardado aqui nunca é executado por um clique.
pub fn pode_abrir(nome: &str) -> bool {
    especie(nome) != Especie::Outro && extensao(nome) != "svg"
        || matches!(
            extensao(nome).as_str(),
            "txt" | "md" | "log" | "csv" | "tsv" | "json" | "yaml" | "yml" | "toml" | "mp3" | "wav" | "ogg" | "flac" | "m4a"
                | "opus" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "odt" | "ods" | "odp" | "rtf" | "epub" | "zip"
                | "7z" | "rar" | "gz" | "xz" | "zst" | "tar"
        )
}

#[derive(Debug, Clone, Serialize)]
pub struct Documento {
    pub nome: String,
    pub tamanho: u64,
    /// Quando entrou (ou mudou), em milissegundos desde 1970.
    pub quando: i64,
    pub especie: Especie,
    pub fixado: bool,
}

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct Marcas {
    fixados: Vec<String>,
    #[serde(flatten)]
    outros: Map<String, Value>,
}

fn marcas(base: &Path) -> Resultado<Marcas> {
    match std::fs::read_to_string(base.join(MARCAS)) {
        Ok(texto) => serde_json::from_str(&texto).map_err(|_| msg(format!("O arquivo {MARCAS} está ilegível. Ele não será alterado."))),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(Marcas::default()),
        Err(e) => Err(msg(format!("Não consegui ler {MARCAS}: {e}"))),
    }
}

fn gravar_marcas(base: &Path, m: &Marcas) -> Resultado<()> {
    let json = serde_json::to_vec_pretty(m).expect("marcas sempre serializa");
    gravar_atomico(&base.join(MARCAS), &json)
}

pub fn pasta(dados: &Path, projeto: &str) -> Resultado<PathBuf> {
    Ok(pasta_base(dados, projeto)?.join(PASTA))
}

fn visivel(nome: &str) -> bool {
    !nome.starts_with('.') && !nome.chars().any(char::is_control)
}

/// Milissegundos da última mudança.
pub fn modificado(meta: &std::fs::Metadata) -> i64 {
    meta.modified().ok().and_then(|m| m.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as i64)
}

pub fn listar(dados: &Path, projeto: &str) -> Resultado<Vec<Documento>> {
    let base = pasta_base(dados, projeto)?;
    let Ok(entradas) = std::fs::read_dir(base.join(PASTA)) else { return Ok(vec![]) };
    let fixados = marcas(&base).unwrap_or_default().fixados;
    let mut saida: Vec<Documento> = entradas
        .flatten()
        // Sem seguir atalhos: eles poderiam apontar para qualquer lugar.
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| {
            let nome = e.file_name().into_string().ok().filter(|n| visivel(n) && nome_seguro(n).is_ok())?;
            let meta = e.metadata().ok()?;
            Some(Documento {
                tamanho: meta.len(),
                quando: modificado(&meta),
                especie: especie(&nome),
                fixado: fixados.contains(&nome),
                nome,
            })
        })
        .collect();
    saida.sort_by(|a, b| (b.fixado, b.quando).cmp(&(a.fixado, a.quando)).then_with(|| a.nome.cmp(&b.nome)));
    Ok(saida)
}

pub fn contar(dados: &Path, projeto: &str) -> u32 {
    listar(dados, projeto).map_or(0, |l| l.len() as u32)
}

/// O caminho de um documento que existe.
pub fn caminho(dados: &Path, projeto: &str, nome: &str) -> Resultado<PathBuf> {
    let arquivo = pasta(dados, projeto)?.join(nome_seguro(nome)?);
    if !visivel(nome) || !std::fs::symlink_metadata(&arquivo).is_ok_and(|m| m.is_file()) {
        return Err(msg("Esse documento não existe mais."));
    }
    Ok(arquivo)
}

/// Um nome que vale no Linux e no Windows e não atrapalha o terminal.
pub fn nome_limpo(original: &str) -> String {
    let ultimo = original.rsplit(['/', '\\']).next().unwrap_or_default();
    let limpo: String = ultimo
        .chars()
        .filter(|c| !c.is_control())
        .map(|c| if matches!(c, '<' | '>' | ':' | '"' | '|' | '?' | '*') { '-' } else { c })
        .collect();
    let limpo = limpo.trim().trim_start_matches('.').trim_end_matches(['.', ' ']);
    if limpo.is_empty() {
        return "arquivo".into();
    }
    if limpo.len() <= NOME_MAXIMO {
        return limpo.into();
    }
    let (base, ext) = partes(limpo);
    let ext = if ext.len() > 20 { "" } else { ext };
    let mut cabe = NOME_MAXIMO - ext.len();
    while !base.is_char_boundary(cabe.min(base.len())) {
        cabe -= 1;
    }
    format!("{}{ext}", &base[..cabe.min(base.len())])
}

/// Nome e extensão (com o ponto).
fn partes(nome: &str) -> (&str, &str) {
    match nome.rfind('.') {
        Some(i) if i > 0 => nome.split_at(i),
        _ => (nome, ""),
    }
}

/// Dá o nome final a um arquivo sem nunca passar por cima de outro.
fn publicar(origem: &Path, destino: &Path) -> std::io::Result<()> {
    match std::fs::hard_link(origem, destino) {
        Ok(()) => std::fs::remove_file(origem),
        Err(e) if e.kind() == ErrorKind::AlreadyExists => Err(e),
        // Sistema de arquivos sem ligação direta (pendrive, por exemplo).
        Err(_) if destino.exists() => Err(ErrorKind::AlreadyExists.into()),
        Err(_) => std::fs::rename(origem, destino),
    }
}

/// Um arquivo escondido, onde a cópia cresce até estar completa.
pub fn temporario(pasta: &Path) -> Resultado<(PathBuf, File)> {
    static SEQ: AtomicU64 = AtomicU64::new(0);
    std::fs::create_dir_all(pasta)?;
    let caminho = pasta.join(format!("{PARCIAL}{}-{}", std::process::id(), SEQ.fetch_add(1, Ordering::Relaxed)));
    let arquivo = File::create(&caminho)?;
    Ok((caminho, arquivo))
}

/// Publica a cópia pronta. Nome repetido vira "nome (2)".
pub fn concluir(temporario: &Path, pasta: &Path, original: &str) -> Resultado<String> {
    let nome = nome_limpo(original);
    let (base, ext) = partes(&nome);
    for n in 1..1000 {
        let tentativa = if n == 1 { nome.clone() } else { format!("{base} ({n}){ext}") };
        match publicar(temporario, &pasta.join(&tentativa)) {
            Ok(()) => return Ok(tentativa),
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
            Err(e) => return Err(e.into()),
        }
    }
    Err(msg("Há arquivos demais com esse nome."))
}

/// Copia um arquivo para dentro da pasta. O original não é tocado. No mesmo disco btrfs, a cópia é quase instantânea.
pub fn copiar(origem: &Path, pasta: &Path, cancelar: &AtomicBool, mut progresso: impl FnMut(u64, u64)) -> Resultado<String> {
    let meta = std::fs::metadata(origem)?;
    if !meta.is_file() {
        return Err(msg("Só dá para guardar arquivos, não pastas."));
    }
    let nome = origem.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let mut fonte = File::open(origem)?;
    let (parcial, mut destino) = temporario(pasta)?;
    let resultado = (|| {
        let mut feito = 0;
        loop {
            if cancelar.load(Ordering::Relaxed) {
                return Err(msg("Cópia cancelada."));
            }
            let lidos = std::io::copy(&mut (&mut fonte).take(BLOCO), &mut destino)?;
            if lidos == 0 {
                break;
            }
            feito += lidos;
            progresso(feito, meta.len().max(feito));
        }
        concluir(&parcial, pasta, &nome)
    })();
    if resultado.is_err() {
        let _ = std::fs::remove_file(&parcial);
    }
    resultado
}

/// Sobras de cópias interrompidas (o app fechou no meio) há mais de um dia.
pub fn limpar_parciais(pasta: &Path) {
    let Ok(entradas) = std::fs::read_dir(pasta) else { return };
    for e in entradas.flatten().filter(|e| e.file_name().to_string_lossy().starts_with(PARCIAL)) {
        let velho = e.metadata().and_then(|m| m.modified()).ok().and_then(|m| m.elapsed().ok());
        if velho.is_some_and(|i| i > Duration::from_secs(24 * 3600)) {
            let _ = std::fs::remove_file(e.path());
        }
    }
}

pub fn renomear(dados: &Path, projeto: &str, nome: &str, novo: &str) -> Resultado<String> {
    let origem = caminho(dados, projeto, nome)?;
    let novo = novo.trim();
    if novo == nome {
        return Ok(novo.into());
    }
    if nome_limpo(novo) != novo {
        return Err(msg("Use um nome sem barras, aspas ou dois-pontos, que não comece com ponto."));
    }
    let destino = origem.with_file_name(novo);
    // No Windows, mudar só maiúsculas é o mesmo arquivo.
    if cfg!(windows) && novo.to_lowercase() == nome.to_lowercase() {
        std::fs::rename(&origem, &destino)?;
    } else {
        publicar(&origem, &destino).map_err(|e| match e.kind() {
            ErrorKind::AlreadyExists => msg("Já existe um arquivo com esse nome."),
            _ => e.into(),
        })?;
    }
    let base = pasta_base(dados, projeto)?;
    if let Ok(mut m) = marcas(&base)
        && let Some(f) = m.fixados.iter_mut().find(|f| *f == nome)
    {
        *f = novo.into();
        gravar_marcas(&base, &m)?;
    }
    Ok(novo.into())
}

pub fn fixar(dados: &Path, projeto: &str, nome: &str, valor: bool) -> Resultado<()> {
    caminho(dados, projeto, nome)?;
    let base = pasta_base(dados, projeto)?;
    let mut m = marcas(&base)?;
    m.fixados.retain(|f| f != nome);
    if valor {
        m.fixados.push(nome.into());
    }
    gravar_marcas(&base, &m)
}

/// Tira a marca de um documento que saiu.
pub fn esquecer(dados: &Path, projeto: &str, nome: &str) -> Resultado<()> {
    let base = pasta_base(dados, projeto)?;
    let mut m = marcas(&base)?;
    if m.fixados.iter().any(|f| f == nome) {
        m.fixados.retain(|f| f != nome);
        gravar_marcas(&base, &m)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nomes_ficam_validos_e_sem_controle() {
        assert_eq!(nome_limpo("../../etc/passwd"), "passwd");
        assert_eq!(nome_limpo(".env"), "env");
        assert_eq!(nome_limpo("a\u{1b}[201~\r\nb?.png"), "a[201~b-.png");
        assert_eq!(nome_limpo("  "), "arquivo");
        let longo = nome_limpo(&format!("{}.mp4", "ã".repeat(300)));
        assert!(longo.len() <= NOME_MAXIMO && longo.ends_with(".mp4"), "{}", longo.len());
    }

    #[test]
    fn programa_nao_abre_com_um_clique() {
        for n in ["a.sh", "a.exe", "a.desktop", "a.bat", "a.py", "a.AppImage", "a.svg", "a.html", "sem-extensao"] {
            assert!(!pode_abrir(n), "{n}");
        }
        for n in ["a.PNG", "a.mp4", "a.pdf", "a.txt", "a.zip"] {
            assert!(pode_abrir(n), "{n}");
        }
    }
}
