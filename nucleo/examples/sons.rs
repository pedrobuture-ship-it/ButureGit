//! Grava os sons do app em WAV, para ouvir sem abrir o app:
//! `cargo run --release -p buturegit-nucleo --example sons -- pasta`
use buturegit_nucleo::sons::{fala, gerar, NOMES, TAXA};
use std::path::PathBuf;

fn wav(amostras: &[f32]) -> Vec<u8> {
    let dados: Vec<u8> = amostras.iter().flat_map(|x| ((x.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes()).collect();
    let mut v = b"RIFF".to_vec();
    v.extend((36 + dados.len() as u32).to_le_bytes());
    v.extend(b"WAVEfmt ");
    v.extend(16u32.to_le_bytes());
    v.extend([1, 0, 1, 0]);
    v.extend(TAXA.to_le_bytes());
    v.extend((TAXA * 2).to_le_bytes());
    v.extend([2, 0, 16, 0]);
    v.extend(b"data");
    v.extend((dados.len() as u32).to_le_bytes());
    v.extend(dados);
    v
}

fn main() -> std::io::Result<()> {
    let pasta = PathBuf::from(std::env::args().nth(1).expect("diga a pasta de saída"));
    std::fs::create_dir_all(&pasta)?;
    for nome in NOMES {
        std::fs::write(pasta.join(format!("{nome}.wav")), wav(&gerar(nome).unwrap()))?;
    }
    std::fs::write(pasta.join("fala.wav"), wav(&fala("Oi! Quer que eu te mostre a casa?")))
}
