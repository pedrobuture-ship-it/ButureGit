use crate::modelos::Item;

#[derive(Debug, thiserror::Error)]
pub enum Erro {
    #[error("{0}")]
    Msg(String),
    #[error("O arquivo mudou no disco desde que foi aberto.")]
    Conflito(Box<Item>),
    #[error("Erro de arquivo: {0}")]
    Io(#[from] std::io::Error),
}

pub type Resultado<T> = Result<T, Erro>;

pub fn msg(texto: impl Into<String>) -> Erro {
    Erro::Msg(texto.into())
}
