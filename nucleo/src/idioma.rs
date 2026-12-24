//! O idioma em que o app está, para o pouco texto que o núcleo escreve para a IA.
//! Os dados das pessoas não mudam com ele.
use std::sync::atomic::{AtomicBool, Ordering};

static INGLES: AtomicBool = AtomicBool::new(false);

pub fn definir(ingles: bool) {
    INGLES.store(ingles, Ordering::Relaxed);
}

pub fn ingles() -> bool {
    INGLES.load(Ordering::Relaxed)
}

pub fn escolher(portugues: &'static str, em_ingles: &'static str) -> &'static str {
    if ingles() { em_ingles } else { portugues }
}
