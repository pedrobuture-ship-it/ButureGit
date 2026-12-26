//! Núcleo do ButureGit: tudo que não depende da interface.
pub mod alteracoes;
pub mod antigravity;
pub mod area;
pub mod busca;
pub mod cofre;
pub mod sessoes;
pub mod terminal;
pub mod uso;
pub mod config;
pub mod conversas;
pub mod dados;
pub mod envio;
pub mod erro;
pub mod git;
pub mod github;
pub mod historico;
pub mod idioma;
pub mod lateral;
pub mod midia;
pub mod modelos;
pub mod plataforma;
pub mod ramos;
pub mod remoto;
pub mod servico;
pub mod sons;
pub mod vigia;

pub use erro::{Erro, Resultado};
