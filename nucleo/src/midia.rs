//! Miniaturas e quadros de vídeo com o ffmpeg, quando ele existe. Só lê o arquivo dado, sem usar a rede.
use std::ffi::OsString;
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use crate::plataforma;

const LIMITE: Duration = Duration::from_secs(30);

pub fn disponivel() -> bool {
    plataforma::achar_programa("ffmpeg").is_some()
}

fn rodar(programa: &str, argumentos: &[OsString]) -> Option<Vec<u8>> {
    let mut comando = Command::new(plataforma::achar_programa(programa)?);
    comando.args(argumentos).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    plataforma::preparar_comando(&mut comando);
    let mut filho = comando.spawn().ok()?;
    let saida = filho.stdout.take()?;
    let leitura = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        saida.take(32 * 1024 * 1024).read_to_end(&mut bytes).map(|_| bytes)
    });
    let inicio = Instant::now();
    let certo = loop {
        match filho.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) if inicio.elapsed() < LIMITE => std::thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = filho.kill();
                let _ = filho.wait();
                break false;
            }
        }
    };
    let bytes = leitura.join().ok()?.ok()?;
    (certo && !bytes.is_empty()).then_some(bytes)
}

/// Os primeiros argumentos: só arquivos locais, mesmo que o conteúdo peça um endereço.
fn entrada(arquivo: &Path) -> OsString {
    let mut texto = OsString::from("file:");
    texto.push(arquivo);
    texto
}

/// Uma imagem JPEG do arquivo, com no máximo `largura` pontos; em vídeo, no tempo pedido.
pub fn quadro(arquivo: &Path, segundos: Option<f64>, largura: u32) -> Option<Vec<u8>> {
    // O ffmpeg leria "%03d" no nome como uma sequência de arquivos.
    if arquivo.file_name()?.to_string_lossy().contains('%') {
        return None;
    }
    let mut a: Vec<OsString> = ["-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe"].map(Into::into).to_vec();
    if let Some(s) = segundos {
        a.extend(["-ss".into(), format!("{s:.2}").into()]);
    }
    a.extend(["-i".into(), entrada(arquivo)]);
    let escala = format!("scale='min({largura},iw)':-2");
    a.extend(["-frames:v", "1", "-vf", &escala, "-f", "image2pipe", "-c:v", "mjpeg", "pipe:1"].map(Into::into));
    rodar("ffmpeg", &a)
}

/// Duração de um vídeo, em segundos.
pub fn duracao(arquivo: &Path) -> Option<f64> {
    let mut a: Vec<OsString> =
        ["-v", "error", "-protocol_whitelist", "file,pipe", "-show_entries", "format=duration", "-of", "csv=p=0"].map(Into::into).to_vec();
    a.push(entrada(arquivo));
    String::from_utf8(rodar("ffprobe", &a)?).ok()?.trim().parse().ok().filter(|d: &f64| d.is_finite() && *d > 0.0)
}
