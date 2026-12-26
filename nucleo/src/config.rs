use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::{plataforma, Resultado};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Programas {
    pub editor: String,
    pub terminal: String,
    pub arquivos: String,
    pub lazygit: String,
    /// Ferramentas de IA. Vazio volta ao nome padrão.
    pub claude: String,
    pub agy: String,
    pub codex: String,
    pub gemini: String,
    pub opencode: String,
    /// Shell do terminal embutido. Vazio usa o do sistema.
    pub shell: String,
}

impl Default for Programas {
    fn default() -> Self {
        plataforma::programas_padrao()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub pastas: Vec<String>,
    pub incluir_ocultas: bool,
    pub profundidade: usize,
    pub ocultos: Vec<String>,
    pub favoritos: Vec<String>,
    pub pasta_dados: String,
    pub tema: String,
    pub dias_parado: u32,
    pub programas: Programas,
    /// Usados nos commits das notas quando o repositório não tem nome e e-mail.
    pub git_nome: String,
    pub git_email: String,
    /// Aviso do sistema quando uma sessão de IA passa a esperar a pessoa.
    pub avisar_sessoes: bool,
    /// Quanto o mascote se mexe: "animado", "calmo" ou "desligado".
    pub mascote: String,
    pub sons: bool,
    /// De 0 a 100.
    pub volume: u32,
    /// A voz, os passos e a música do mascote.
    pub sons_mascote: bool,
    /// Perguntar ao GitHub se saiu versão nova.
    pub avisar_atualizacao: bool,
}

impl Default for Config {
    fn default() -> Self {
        Config {
            pastas: vec![texto(&plataforma::pasta_pessoal())],
            incluir_ocultas: false,
            profundidade: 6,
            ocultos: vec![],
            favoritos: vec![],
            pasta_dados: texto(&plataforma::pasta_documentos().join("ButureGit").join("dados")),
            tema: "sistema".into(),
            dias_parado: 30,
            programas: Programas::default(),
            git_nome: String::new(),
            git_email: String::new(),
            avisar_sessoes: true,
            mascote: "animado".into(),
            sons: true,
            volume: 50,
            sons_mascote: true,
            avisar_atualizacao: true,
        }
    }
}

fn texto(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

/// `BUTUREGIT_CONFIG` troca a pasta de configuração (usado nos testes).
pub fn pasta_config() -> PathBuf {
    std::env::var_os("BUTUREGIT_CONFIG").map(PathBuf::from).unwrap_or_else(plataforma::pasta_config)
}

impl Config {
    pub fn carregar(pasta: &Path) -> Config {
        let arquivo = pasta.join("config.json");
        let mut config = match std::fs::read_to_string(&arquivo) {
            Ok(conteudo) => serde_json::from_str(&conteudo).unwrap_or_else(|_| {
                // Guarda o arquivo estragado antes de voltar ao padrão.
                let _ = std::fs::copy(&arquivo, pasta.join("config.invalida.json"));
                Config::default()
            }),
            Err(_) => Config::default(),
        };
        if let Ok(dados) = std::env::var("BUTUREGIT_DADOS") {
            config.pasta_dados = dados;
        }
        config
    }

    pub fn salvar(&self, pasta: &Path) -> Resultado<()> {
        std::fs::create_dir_all(pasta)?;
        let json = serde_json::to_vec_pretty(self).expect("config sempre serializa");
        crate::dados::gravar_atomico(&pasta.join("config.json"), &json)
    }
}
