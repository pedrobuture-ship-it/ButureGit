//! Os dados do app são arquivos Markdown, legíveis por pessoas e por IAs.
pub mod anexos;
pub mod documentos;
pub mod itens;
pub mod projetos;
pub mod revisoes;

use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde_yaml_ng::{Mapping, Value};

use crate::erro::msg;
use crate::{cofre, Resultado};

/// Grava em um temporário na mesma pasta e troca de uma vez.
pub fn gravar_atomico(destino: &Path, conteudo: &[u8]) -> Resultado<()> {
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let pasta = destino.parent().ok_or_else(|| msg("Caminho sem pasta."))?;
    std::fs::create_dir_all(pasta)?;
    let temporario = pasta.join(format!(".tmp-{}-{}", std::process::id(), SEQ.fetch_add(1, Ordering::Relaxed)));
    let resultado = (|| {
        let mut arquivo = std::fs::File::create(&temporario)?;
        arquivo.write_all(conteudo)?;
        arquivo.sync_all()?;
        std::fs::rename(&temporario, destino)
    })();
    if resultado.is_err() {
        let _ = std::fs::remove_file(&temporario);
    }
    Ok(resultado?)
}

pub fn versao(conteudo: &str) -> String {
    let mut h = DefaultHasher::new();
    conteudo.hash(&mut h);
    format!("{:016x}", h.finish())
}

/// Nome de arquivo válido no Linux e no Windows.
pub fn apelido(texto: &str) -> String {
    let mut saida = String::new();
    for c in texto.chars().flat_map(char::to_lowercase) {
        let c = match c {
            'á' | 'à' | 'â' | 'ã' | 'ä' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'õ' | 'ö' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ç' => 'c',
            'ñ' => 'n',
            c => c,
        };
        if c.is_ascii_alphanumeric() || c == '_' {
            saida.push(c);
        } else if !saida.ends_with('-') && !saida.is_empty() {
            saida.push('-');
        }
        if saida.len() >= 60 {
            break;
        }
    }
    let saida = saida.trim_end_matches('-').to_string();
    let reservado = matches!(saida.as_str(), "con" | "prn" | "aux" | "nul")
        || (saida.len() == 4 && (saida.starts_with("com") || saida.starts_with("lpt")) && saida.ends_with(|c: char| c.is_ascii_digit()));
    match saida {
        s if s.is_empty() => "sem-titulo".into(),
        s if reservado => format!("{s}-1"),
        s => s,
    }
}

/// Recusa qualquer nome que possa sair da pasta de dados.
pub fn nome_seguro(nome: &str) -> Resultado<&str> {
    let ruim = nome.is_empty()
        || nome.starts_with('.')
        || nome.contains(['/', '\\', ':', '\0']);
    if ruim {
        return Err(msg(format!("Nome inválido: {nome}")));
    }
    Ok(nome)
}

/// A pasta do app para o projeto (`projeto.md` sempre fica aqui).
pub fn pasta_base(dados: &Path, projeto: &str) -> Resultado<PathBuf> {
    Ok(dados.join(nome_seguro(projeto)?))
}

/// O cabeçalho de `projeto.md`; vazio se não der para ler.
pub fn cabecalho_projeto(base: &Path) -> Mapping {
    std::fs::read_to_string(base.join("projeto.md"))
        .ok()
        .and_then(|c| ler_documento(&c).ok())
        .and_then(|(m, _)| m)
        .unwrap_or_default()
}

/// Caminho do repositório, quando as notas dele ficam em ButureGitNotes.
pub fn repo_das_notas(dados: &Path, projeto: &str) -> Option<PathBuf> {
    let mapa = cabecalho_projeto(&pasta_base(dados, projeto).ok()?);
    (campo(&mapa, "notas_no_repo").as_deref() == Some("true"))
        .then(|| campo(&mapa, "caminho"))
        .flatten()
        .map(PathBuf::from)
}

/// Onde ficam tarefas, notas, anexos e revisões: em `dados/<projeto>` ou, se o
/// projeto foi ativado, na ButureGitNotes dele.
pub fn pasta_projeto(dados: &Path, projeto: &str) -> Resultado<PathBuf> {
    let base = pasta_base(dados, projeto)?;
    let Some(repo) = repo_das_notas(dados, projeto) else { return Ok(base) };
    let pasta = repo.join(cofre::PASTA);
    if cofre::valida(&pasta) {
        Ok(pasta)
    } else {
        // Nunca cair de volta em `dados/`: a pessoa passaria a escrever no lugar errado.
        Err(msg("A pasta ButureGitNotes deste projeto sumiu ou saiu da branch das notas."))
    }
}

/// Separa o cabeçalho YAML do corpo. `Err` quando o cabeçalho é inválido.
pub fn ler_documento(conteudo: &str) -> Result<(Option<Mapping>, String), String> {
    let texto = conteudo.strip_prefix('\u{feff}').unwrap_or(conteudo).replace("\r\n", "\n");
    let Some(resto) = texto.strip_prefix("---\n") else {
        return Ok((None, texto));
    };
    let mut fim = None;
    let mut posicao = 0;
    for linha in resto.split_inclusive('\n') {
        if linha.trim_end() == "---" {
            fim = Some((posicao, posicao + linha.len()));
            break;
        }
        posicao += linha.len();
    }
    let Some((fim_yaml, inicio_corpo)) = fim else {
        return Err("O cabeçalho não foi fechado com ---.".into());
    };
    let cabecalho = match serde_yaml_ng::from_str::<Value>(&resto[..fim_yaml]) {
        Ok(Value::Mapping(m)) => m,
        Ok(Value::Null) => Mapping::new(),
        Ok(_) => return Err("O cabeçalho precisa ser uma lista de campos.".into()),
        Err(e) => return Err(format!("Cabeçalho inválido: {e}")),
    };
    let corpo = &resto[inicio_corpo..];
    Ok((Some(cabecalho), corpo.strip_prefix('\n').unwrap_or(corpo).to_string()))
}

pub fn montar_documento(cabecalho: &Mapping, corpo: &str) -> String {
    let yaml = serde_yaml_ng::to_string(cabecalho).expect("mapa YAML sempre serializa");
    let corpo = corpo.trim_end();
    if corpo.is_empty() {
        format!("---\n{yaml}---\n")
    } else {
        format!("---\n{yaml}---\n\n{corpo}\n")
    }
}

pub fn campo(mapa: &Mapping, chave: &str) -> Option<String> {
    match mapa.get(chave)? {
        Value::String(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

/// Grava o campo, ou o remove quando não há valor. Campos desconhecidos ficam.
pub fn definir(mapa: &mut Mapping, chave: &str, valor: Option<Value>) {
    match valor {
        Some(v) => {
            mapa.insert(chave.into(), v);
        }
        None => {
            mapa.shift_remove(chave);
        }
    }
}
