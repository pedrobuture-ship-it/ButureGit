//! Imagens copiadas para `<projeto>/anexos/`.
use std::path::Path;

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use chrono::Local;

use super::{apelido, gravar_atomico, nome_seguro, pasta_projeto};
use crate::erro::msg;
use crate::Resultado;

const LIMITE: usize = 20 * 1024 * 1024;

/// O tipo vem do conteúdo, não do nome. SVG fica de fora porque pode ter script.
pub(crate) fn tipo_da_imagem(b: &[u8]) -> Option<(&'static str, &'static str)> {
    match b {
        [0x89, b'P', b'N', b'G', ..] => Some(("png", "image/png")),
        [0xFF, 0xD8, 0xFF, ..] => Some(("jpg", "image/jpeg")),
        [b'G', b'I', b'F', b'8', ..] => Some(("gif", "image/gif")),
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'E', b'B', b'P', ..] => Some(("webp", "image/webp")),
        _ => None,
    }
}

pub fn decodificar(texto: &str) -> Resultado<Vec<u8>> {
    if texto.len() > LIMITE / 3 * 4 + 8 {
        return Err(msg("Imagem maior que 20 MB."));
    }
    B64.decode(texto).map_err(|_| msg("Imagem corrompida no envio."))
}

/// Devolve o link relativo a usar dentro do Markdown.
pub fn anexar(dados: &Path, projeto: &str, nome_original: &str, bytes: &[u8]) -> Resultado<String> {
    if bytes.len() > LIMITE {
        return Err(msg("Imagem maior que 20 MB."));
    }
    let (extensao, _) = tipo_da_imagem(bytes).ok_or_else(|| msg("Use uma imagem PNG, JPG, GIF ou WebP."))?;
    let base = apelido(Path::new(nome_original).file_stem().and_then(|s| s.to_str()).unwrap_or("imagem"));
    let pasta = pasta_projeto(dados, projeto)?.join("anexos");
    let momento = Local::now().format("%Y%m%d-%H%M%S");
    let mut nome = format!("{momento}-{base}.{extensao}");
    let mut n = 2;
    while pasta.join(&nome).exists() {
        nome = format!("{momento}-{base}-{n}.{extensao}");
        n += 1;
    }
    gravar_atomico(&pasta.join(&nome), bytes)?;
    Ok(format!("../anexos/{nome}"))
}

/// Entrega o anexo como `data:` para a interface, que não acessa o disco.
pub fn ler(dados: &Path, projeto: &str, link: &str) -> Resultado<String> {
    let nome = link.strip_prefix("../anexos/").ok_or_else(|| msg("Só imagens da pasta anexos."))?;
    let arquivo = pasta_projeto(dados, projeto)?.join("anexos").join(nome_seguro(nome)?);
    if std::fs::metadata(&arquivo)?.len() as usize > LIMITE {
        return Err(msg("Imagem maior que 20 MB."));
    }
    let bytes = std::fs::read(arquivo)?;
    let (_, mime) = tipo_da_imagem(&bytes).ok_or_else(|| msg("O anexo não é uma imagem."))?;
    Ok(format!("data:{mime};base64,{}", B64.encode(bytes)))
}
