//! Organização da barra lateral (grupos e recentes) e conversas que dá para
//! retomar. Fica em um arquivo próprio na pasta de configuração, para a tela de
//! Configurações não sobrescrever. Das conversas guarda só nome, pasta e data.
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::erro::msg;
use crate::Resultado;

const ARQUIVO: &str = "lateral.json";
const RECENTES: usize = 8;
const CONVERSAS: usize = 30;
/// Um nome novo é gravado na hora; a data só depois deste tempo, para não gravar a cada consulta.
const FOLGA_MS: i64 = 60_000;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Grupo {
    pub nome: String,
    pub recolhido: bool,
    /// Caminhos. Os que não estão na lista agora continuam guardados.
    pub projetos: Vec<String>,
    #[serde(flatten)]
    pub outros: Map<String, Value>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
#[serde(default)]
pub struct Conversa {
    pub sessao: String,
    pub nome: String,
    pub pasta: String,
    /// Milissegundos desde 1970.
    pub visto: i64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Arquivo {
    pub grupos: Vec<Grupo>,
    pub recentes: Vec<String>,
    pub conversas: Vec<Conversa>,
    #[serde(flatten)]
    pub outros: Map<String, Value>,
}

/// O que a interface pode pedir. Projetos vêm por `id`.
#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "acao", rename_all = "camelCase")]
pub enum Acao {
    Visitar { projeto: String },
    CriarGrupo { nome: String },
    RenomearGrupo { grupo: String, nome: String },
    ExcluirGrupo { grupo: String },
    Recolher { grupo: String, recolhido: bool },
    /// Sem `grupo`, tira o projeto de onde estiver.
    Mover { projeto: String, grupo: Option<String> },
}

impl Arquivo {
    /// Arquivo ausente vale o padrão; ilegível é um erro, para nunca ser sobrescrito.
    pub fn carregar(pasta: &Path) -> Resultado<Arquivo> {
        match std::fs::read_to_string(pasta.join(ARQUIVO)) {
            Ok(texto) => serde_json::from_str(&texto)
                .map_err(|_| msg(format!("O arquivo {ARQUIVO} está ilegível. Ele não será alterado."))),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Arquivo::default()),
            Err(e) => Err(msg(format!("Não consegui ler {ARQUIVO}: {e}"))),
        }
    }

    pub fn salvar(&self, pasta: &Path) -> Resultado<()> {
        std::fs::create_dir_all(pasta)?;
        let json = serde_json::to_vec_pretty(self).expect("lateral sempre serializa");
        crate::dados::gravar_atomico(&pasta.join(ARQUIVO), &json)
    }

    fn grupo(&mut self, nome: &str) -> Resultado<&mut Grupo> {
        self.grupos.iter_mut().find(|g| g.nome == nome).ok_or_else(|| msg("Esse grupo não existe mais."))
    }

    fn nome_novo(&self, nome: &str) -> Resultado<String> {
        let nome = nome.trim();
        if nome.is_empty() || nome.chars().count() > 40 {
            return Err(msg("Dê um nome de até 40 letras ao grupo."));
        }
        if self.grupos.iter().any(|g| g.nome.to_lowercase() == nome.to_lowercase()) {
            return Err(msg("Já existe um grupo com esse nome."));
        }
        Ok(nome.to_string())
    }

    /// `caminho` traduz o `id` do projeto.
    pub fn aplicar(&mut self, acao: Acao, caminho: impl Fn(&str) -> Resultado<String>) -> Resultado<()> {
        match acao {
            Acao::Visitar { projeto } => {
                let c = caminho(&projeto)?;
                self.recentes.retain(|r| r != &c);
                self.recentes.insert(0, c);
                self.recentes.truncate(RECENTES);
            }
            Acao::CriarGrupo { nome } => {
                let nome = self.nome_novo(&nome)?;
                self.grupos.push(Grupo { nome, ..Default::default() });
            }
            Acao::RenomearGrupo { grupo, nome } => {
                if grupo != nome.trim() {
                    let nome = self.nome_novo(&nome)?;
                    self.grupo(&grupo)?.nome = nome;
                }
            }
            Acao::ExcluirGrupo { grupo } => self.grupos.retain(|g| g.nome != grupo),
            Acao::Recolher { grupo, recolhido } => self.grupo(&grupo)?.recolhido = recolhido,
            Acao::Mover { projeto, grupo } => {
                let c = caminho(&projeto)?;
                if let Some(g) = &grupo {
                    self.grupo(g)?;
                }
                for g in &mut self.grupos {
                    g.projetos.retain(|p| p != &c);
                }
                if let Some(g) = grupo {
                    self.grupo(&g)?.projetos.push(c);
                }
            }
        }
        Ok(())
    }

    /// Guarda as conversas vistas agora. Devolve se precisa gravar.
    pub fn lembrar(&mut self, vistas: Vec<Conversa>) -> bool {
        let mut mudou = false;
        for v in vistas {
            match self.conversas.iter_mut().find(|c| c.sessao == v.sessao) {
                Some(c) if c.nome == v.nome && c.pasta == v.pasta && v.visto - c.visto < FOLGA_MS => {}
                Some(c) => {
                    *c = v;
                    mudou = true;
                }
                None => {
                    self.conversas.push(v);
                    mudou = true;
                }
            }
        }
        if mudou {
            self.conversas.sort_by_key(|c| std::cmp::Reverse(c.visto));
            self.conversas.truncate(CONVERSAS);
        }
        mudou
    }
}
