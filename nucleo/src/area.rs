//! Área de transferência. No Wayland o conteúdo só existe enquanto o objeto vive.
use std::sync::Mutex;

use arboard::Clipboard;

use crate::erro::msg;
use crate::Resultado;

#[derive(Default)]
pub struct Area(Mutex<Option<Clipboard>>);

impl Area {
    fn usar<T>(&self, f: impl FnOnce(&mut Clipboard) -> Result<T, arboard::Error>) -> Resultado<T> {
        let mut guarda = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if guarda.is_none() {
            *guarda = Some(Clipboard::new().map_err(|e| msg(format!("Área de transferência: {e}")))?);
        }
        f(guarda.as_mut().expect("criada acima")).map_err(|e| msg(format!("Área de transferência: {e}")))
    }

    pub fn copiar(&self, texto: String) -> Resultado<()> {
        self.usar(|c| c.set_text(texto))
    }

    pub fn texto(&self) -> Resultado<String> {
        self.usar(|c| c.get_text())
    }

    /// Imagem copiada (um print, por exemplo), já convertida para PNG.
    pub fn imagem_png(&self) -> Resultado<Vec<u8>> {
        let imagem = self.usar(|c| c.get_image())?;
        let mut saida = Vec::new();
        let mut codificador = png::Encoder::new(&mut saida, imagem.width as u32, imagem.height as u32);
        codificador.set_color(png::ColorType::Rgba);
        codificador.set_depth(png::BitDepth::Eight);
        codificador
            .write_header()
            .and_then(|mut w| w.write_image_data(&imagem.bytes))
            .map_err(|e| msg(format!("Não consegui converter a imagem: {e}")))?;
        Ok(saida)
    }
}
