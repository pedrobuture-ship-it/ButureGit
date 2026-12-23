//! Conversas antigas que as ferramentas de IA guardaram neste computador.
//! Lê só o necessário para dar nome a cada uma (título ou primeira frase) e não
//! guarda nem envia nada.
use std::collections::HashMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use serde_json::Value;

use crate::sessoes::{id_valido, Ferramenta};

/// Quantas conversas por ferramenta.
const LIMITE: usize = 200;
const CABECA: u64 = 512 * 1024;
const CAUDA: u64 = 256 * 1024;
const LETRAS: usize = 90;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Antiga {
    pub ferramenta: Ferramenta,
    pub ferramenta_nome: &'static str,
    pub id: String,
    pub titulo: String,
    pub pasta: String,
    /// Milissegundos desde 1970.
    pub quando: i64,
}

/// Onde cada ferramenta guarda as conversas.
#[derive(Debug, Clone)]
pub struct Origens {
    pub claude: PathBuf,
    pub antigravity: PathBuf,
    pub codex: PathBuf,
}

impl Origens {
    pub fn de(casa: &Path) -> Origens {
        let ou = |variavel: &str, padrao: &str| std::env::var_os(variavel).map(PathBuf::from).unwrap_or_else(|| casa.join(padrao));
        Origens {
            claude: ou("CLAUDE_CONFIG_DIR", ".claude"),
            antigravity: casa.join(".gemini").join("antigravity-cli"),
            codex: ou("CODEX_HOME", ".codex"),
        }
    }
}

/// Nome que o Claude Code dá à pasta de um projeto.
pub fn pasta_do_claude(caminho: &str) -> String {
    caminho.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect()
}

/// No Windows as ferramentas variam a caixa da letra da unidade.
fn comparavel(texto: &str) -> String {
    if cfg!(windows) { texto.to_lowercase() } else { texto.to_string() }
}

fn titulo_curto(texto: &str) -> Option<String> {
    let linha = texto.lines().map(str::trim).find(|l| !l.is_empty())?;
    let mut curto: String = linha.chars().filter(|c| !c.is_control()).take(LETRAS).collect();
    if linha.chars().count() > LETRAS {
        curto.push('…');
    }
    Some(curto)
}

fn modificado(caminho: &Path) -> i64 {
    std::fs::metadata(caminho)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_millis() as i64)
}

/// As linhas do começo e do fim do arquivo: conversas longas têm muitos megas.
fn pontas(caminho: &Path) -> std::io::Result<(Vec<Value>, Vec<Value>)> {
    let linhas = |bytes: &[u8]| bytes.split(|b| *b == b'\n').filter_map(|l| serde_json::from_slice(l).ok()).collect();
    let mut arquivo = File::open(caminho)?;
    let tamanho = arquivo.metadata()?.len();
    let mut cabeca = Vec::new();
    (&mut arquivo).take(CABECA).read_to_end(&mut cabeca)?;
    let mut cauda = Vec::new();
    if tamanho > CABECA {
        arquivo.seek(SeekFrom::Start(tamanho.saturating_sub(CAUDA).max(CABECA)))?;
        arquivo.read_to_end(&mut cauda)?;
    }
    Ok((linhas(&cabeca), linhas(&cauda)))
}

/// O que a pessoa escreveu em uma linha do Claude, se for um pedido dela.
fn pedido_do_claude(o: &Value) -> Option<String> {
    if o["type"] != "user" || o["isMeta"] == true || o["isSidechain"] == true || o["isCompactSummary"] == true {
        return None;
    }
    let conteudo = &o["message"]["content"];
    let texto = conteudo.as_str().or_else(|| conteudo.as_array()?.iter().find(|p| p["type"] == "text")?["text"].as_str())?;
    // Marcas de comando e de sistema não são um pedido.
    if texto.starts_with('<') || texto.starts_with("Caveat:") || texto.starts_with('[') {
        return None;
    }
    titulo_curto(texto)
}

fn do_claude(arquivo: &Path) -> Option<(String, String)> {
    let (cabeca, cauda) = pontas(arquivo).ok()?;
    let todas = || cabeca.iter().chain(&cauda);
    let pasta = todas().find_map(|o| o["cwd"].as_str())?.to_string();
    let ultimo = |tipo: &str, campo: &str| {
        todas().filter(|o| o["type"] == tipo).filter_map(|o| o[campo].as_str()).next_back().and_then(titulo_curto)
    };
    // O nome dado pela pessoa vale mais que o sugerido.
    let titulo = ultimo("custom-title", "customTitle")
        .or_else(|| ultimo("ai-title", "aiTitle"))
        .or_else(|| ultimo("summary", "summary"))
        .or_else(|| cabeca.iter().find_map(pedido_do_claude))?;
    Some((pasta, titulo))
}

fn conversas_do_claude(origem: &Path, pastas: &[PathBuf]) -> Vec<Antiga> {
    // O Claude corta nomes longos e acrescenta um código.
    let nomes: Vec<String> = pastas
        .iter()
        .map(|p| comparavel(&pasta_do_claude(&p.to_string_lossy())).chars().take(200).collect())
        .collect();
    let mut arquivos: Vec<(i64, PathBuf)> = Vec::new();
    let Ok(projetos) = std::fs::read_dir(origem.join("projects")) else { return vec![] };
    for projeto in projetos.flatten() {
        let nome = comparavel(&projeto.file_name().to_string_lossy());
        // Também as conversas abertas em uma subpasta; a pasta real é conferida depois.
        if !nomes.iter().any(|n| nome == *n || nome.starts_with(&format!("{n}-")) || (n.len() >= 200 && nome.starts_with(n.as_str()))) {
            continue;
        }
        let Ok(dentro) = std::fs::read_dir(projeto.path()) else { continue };
        for f in dentro.flatten().map(|f| f.path()).filter(|f| f.extension().is_some_and(|e| e == "jsonl")) {
            arquivos.push((modificado(&f), f));
        }
    }
    arquivos.sort_by_key(|(quando, _)| std::cmp::Reverse(*quando));
    arquivos
        .into_iter()
        .take(LIMITE)
        .filter_map(|(quando, f)| {
            let id = f.file_stem()?.to_string_lossy().into_owned();
            let (pasta, titulo) = do_claude(&f)?;
            Some(nova(Ferramenta::Claude, id, titulo, pasta, quando))
        })
        .collect()
}

fn do_antigravity(origem: &Path) -> Vec<Antiga> {
    let Ok(arquivo) = File::open(origem.join("history.jsonl")) else { return vec![] };
    let mut achadas: HashMap<String, (Option<String>, String, i64)> = HashMap::new();
    for linha in BufReader::new(arquivo).lines().map_while(Result::ok) {
        let Ok(o) = serde_json::from_str::<Value>(&linha) else { continue };
        let (Some(id), Some(pasta)) = (o["conversationId"].as_str(), o["workspace"].as_str()) else { continue };
        let c = achadas.entry(id.to_string()).or_insert_with(|| (None, pasta.to_string(), 0));
        c.2 = c.2.max(o["timestamp"].as_i64().unwrap_or(0));
        if c.0.is_none() {
            c.0 = o["display"].as_str().filter(|t| !t.starts_with('/')).and_then(titulo_curto);
        }
    }
    achadas
        .into_iter()
        // Só as que ainda existem.
        .filter(|(id, _)| origem.join("conversations").join(format!("{id}.db")).is_file())
        .filter_map(|(id, (titulo, pasta, quando))| Some(nova(Ferramenta::Antigravity, id, titulo?, pasta, quando)))
        .collect()
}

fn arquivos_do_codex(pasta: &Path, nivel: u8, saida: &mut Vec<(i64, PathBuf)>) {
    let Ok(itens) = std::fs::read_dir(pasta) else { return };
    for item in itens.flatten() {
        let caminho = item.path();
        if item.file_type().is_ok_and(|t| t.is_dir()) && nivel < 4 {
            arquivos_do_codex(&caminho, nivel + 1, saida);
        } else if caminho.extension().is_some_and(|e| e == "jsonl") {
            saida.push((modificado(&caminho), caminho));
        }
    }
}

fn do_codex(origem: &Path, interessa: impl Fn(&str) -> bool) -> Vec<Antiga> {
    let mut arquivos = Vec::new();
    arquivos_do_codex(&origem.join("sessions"), 0, &mut arquivos);
    arquivos.sort_by_key(|(quando, _)| std::cmp::Reverse(*quando));
    arquivos
        .into_iter()
        .filter_map(|(quando, f)| {
            let mut linhas = BufReader::new(File::open(&f).ok()?).take(CABECA).lines().map_while(Result::ok);
            let meta: Value = serde_json::from_str(&linhas.next()?).ok()?;
            let dados = &meta["payload"];
            let (id, pasta) = (dados["id"].as_str()?, dados["cwd"].as_str()?);
            // Aqui as conversas de todos os projetos ficam juntas: filtra antes de ler o resto.
            if !interessa(pasta) {
                return None;
            }
            let titulo = linhas.filter_map(|l| serde_json::from_str::<Value>(&l).ok()).find_map(|o| {
                let p = &o["payload"];
                (p["type"] == "user_message").then(|| p["message"].as_str().and_then(titulo_curto)).flatten()
            })?;
            Some(nova(Ferramenta::Codex, id.to_string(), titulo, pasta.to_string(), quando))
        })
        .take(LIMITE)
        .collect()
}

fn nova(ferramenta: Ferramenta, id: String, titulo: String, pasta: String, quando: i64) -> Antiga {
    Antiga { ferramenta, ferramenta_nome: ferramenta.nome(), id, titulo, pasta, quando }
}

/// Conversas abertas em alguma das `pastas` (o projeto e suas worktrees) ou
/// abaixo delas, da mais nova para a mais antiga. `outras` são projetos dentro
/// dessas pastas, que têm a própria lista.
pub fn listar(origens: &Origens, pastas: &[PathBuf], outras: &[PathBuf]) -> Vec<Antiga> {
    let base = |p: &PathBuf| PathBuf::from(comparavel(&p.to_string_lossy()));
    let bases: Vec<PathBuf> = pastas.iter().map(base).collect();
    let outras: Vec<PathBuf> = outras.iter().map(base).collect();
    let interessa = |pasta: &str| {
        let pasta = PathBuf::from(comparavel(pasta));
        bases.iter().any(|b| pasta.starts_with(b) && !outras.iter().any(|o| o.starts_with(b) && o != b && pasta.starts_with(o)))
    };
    let mut todas = conversas_do_claude(&origens.claude, pastas);
    todas.extend(do_antigravity(&origens.antigravity));
    todas.extend(do_codex(&origens.codex, interessa));
    // O identificador vai para a linha de comando: nada que pareça uma opção.
    todas.retain(|c| id_valido(&c.id) && interessa(&c.pasta));
    todas.sort_by(|a, b| b.quando.cmp(&a.quando).then_with(|| a.id.cmp(&b.id)));
    todas
}
