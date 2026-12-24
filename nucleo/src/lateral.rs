//! Organização da barra lateral (grupos e recentes) e conversas que dá para
//! retomar. Fica em um arquivo próprio na pasta de configuração, para a tela de
//! Configurações não sobrescrever. Das conversas guarda só nome, pasta e data.
use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::erro::msg;
use crate::sessoes::{Ferramenta, FERRAMENTAS};
use crate::Resultado;

const ARQUIVO: &str = "lateral.json";
const RECENTES: usize = 8;
const CONVERSAS: usize = 30;
/// Limites do que dá para fixar na tela Sessões.
const FIXADOS: usize = 12;
const CONVERSAS_FIXADAS: usize = 30;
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
    /// Caminho do projeto e nome do ícone.
    pub icones: BTreeMap<String, String>,
    /// Ordem escolhida em cada seção de projetos.
    pub ordens: BTreeMap<String, Vec<String>>,
    pub secoes: Vec<String>,
    pub menu: Vec<String>,
    /// Projetos fixados na tela Sessões (caminhos), na ordem da pessoa.
    pub fixados: Vec<String>,
    /// Identificadores das conversas fixadas. Elas não saem da lista quando ela enche.
    pub conversas_fixadas: Vec<String>,
    /// Caminho do projeto e a última ferramenta de IA iniciada nele.
    pub ferramentas: BTreeMap<String, String>,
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
    /// Sem `icone`, volta ao padrão.
    Icone { projeto: String, icone: Option<String> },
    /// Nova ordem do que a pessoa vê em uma seção (`secao`) ou grupo.
    OrdenarProjetos { secao: String, grupo: Option<String>, projetos: Vec<String> },
    OrdenarGrupos { grupos: Vec<String> },
    OrdenarSecoes { secoes: Vec<String> },
    OrdenarMenu { menu: Vec<String> },
    Fixar { projeto: String, fixar: bool },
    OrdenarFixados { projetos: Vec<String> },
    FixarConversa { sessao: String, fixar: bool },
}

pub const SECOES: [&str; 5] = ["abertos", "favoritos", "recentes", "grupos", "todos"];
pub const MENU: [&str; 4] = ["geral", "tarefas", "busca", "sessoes"];

/// Põe `nova` nos lugares que esses itens já ocupavam. O que a pessoa não via
/// (um projeto oculto ou fechado) fica onde estava; o que é novo vai para o fim.
fn reordenar(atual: &[String], nova: &[String]) -> Vec<String> {
    let mut fila = nova.iter();
    let mut saida: Vec<String> =
        atual.iter().filter_map(|a| if nova.contains(a) { fila.next().cloned() } else { Some(a.clone()) }).collect();
    saida.extend(fila.cloned());
    saida
}

/// A ordem guardada, só com o que existe e sem faltar nada.
pub fn completar(guardada: &[String], todos: &[&str]) -> Vec<String> {
    let mut saida: Vec<String> = Vec::new();
    for item in guardada.iter().map(String::as_str).filter(|i| todos.contains(i)).chain(todos.iter().copied()) {
        if !saida.iter().any(|s| s == item) {
            saida.push(item.to_string());
        }
    }
    saida
}

fn sem_repetir(lista: Vec<String>) -> Resultado<Vec<String>> {
    let unicos: std::collections::HashSet<&String> = lista.iter().collect();
    if unicos.len() == lista.len() { Ok(lista) } else { Err(msg("Ordem inválida.")) }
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
            Acao::Icone { projeto, icone } => {
                let c = caminho(&projeto)?;
                match icone {
                    None => drop(self.icones.remove(&c)),
                    Some(i) if !i.is_empty() && i.len() <= 24 && i.bytes().all(|b| b.is_ascii_lowercase()) => {
                        self.icones.insert(c, i);
                    }
                    Some(_) => return Err(msg("Ícone desconhecido.")),
                }
            }
            Acao::OrdenarProjetos { secao, grupo, projetos } => {
                let nova = sem_repetir(projetos.iter().map(|p| caminho(p)).collect::<Resultado<Vec<_>>>()?)?;
                if let Some(g) = grupo {
                    let g = self.grupo(&g)?;
                    // Ordenar não põe ninguém no grupo.
                    let nova: Vec<String> = nova.into_iter().filter(|p| g.projetos.contains(p)).collect();
                    g.projetos = reordenar(&g.projetos, &nova);
                } else if SECOES.contains(&secao.as_str()) {
                    let ordem = self.ordens.entry(secao).or_default();
                    *ordem = reordenar(ordem, &nova);
                } else {
                    return Err(msg("Seção desconhecida."));
                }
            }
            Acao::OrdenarGrupos { grupos } => {
                let nomes: Vec<String> = self.grupos.iter().map(|g| g.nome.clone()).collect();
                let nova: Vec<String> = sem_repetir(grupos)?.into_iter().filter(|g| nomes.contains(g)).collect();
                let ordem = reordenar(&nomes, &nova);
                self.grupos.sort_by_key(|g| ordem.iter().position(|n| n == &g.nome));
            }
            Acao::OrdenarSecoes { secoes } => {
                self.secoes = completar(&reordenar(&completar(&self.secoes, &SECOES), &sem_repetir(secoes)?), &SECOES);
            }
            Acao::OrdenarMenu { menu } => {
                self.menu = completar(&reordenar(&completar(&self.menu, &MENU), &sem_repetir(menu)?), &MENU);
            }
            Acao::Fixar { projeto, fixar } => {
                let c = caminho(&projeto)?;
                if !fixar {
                    self.fixados.retain(|f| f != &c);
                } else if !self.fixados.contains(&c) {
                    if self.fixados.len() >= FIXADOS {
                        return Err(msg(format!("Já há {FIXADOS} projetos fixados. Desafixe um antes.")));
                    }
                    self.fixados.push(c);
                }
            }
            Acao::OrdenarFixados { projetos } => {
                let nova = sem_repetir(projetos.iter().map(|p| caminho(p)).collect::<Resultado<Vec<_>>>()?)?;
                // Ordenar não fixa ninguém.
                let nova: Vec<String> = nova.into_iter().filter(|p| self.fixados.contains(p)).collect();
                self.fixados = reordenar(&self.fixados, &nova);
            }
            Acao::FixarConversa { sessao, fixar } => {
                if !fixar {
                    self.conversas_fixadas.retain(|s| s != &sessao);
                } else if !self.conversas_fixadas.contains(&sessao) {
                    if !self.conversas.iter().any(|c| c.sessao == sessao) {
                        return Err(msg("Não conheço essa conversa."));
                    }
                    if self.conversas_fixadas.len() >= CONVERSAS_FIXADAS {
                        return Err(msg(format!("Já há {CONVERSAS_FIXADAS} conversas fixadas. Desafixe uma antes.")));
                    }
                    self.conversas_fixadas.push(sessao);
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
            // As fixadas ficam além do limite.
            let (fixadas, mut soltas) = (&self.conversas_fixadas, 0);
            self.conversas.retain(|c| {
                fixadas.contains(&c.sessao) || {
                    soltas += 1;
                    soltas <= CONVERSAS
                }
            });
        }
        mudou
    }

    /// Anota a ferramenta iniciada em um projeto. Devolve se precisa gravar.
    pub fn lembrar_ferramenta(&mut self, caminho: &str, ferramenta: Ferramenta) -> bool {
        let chave = ferramenta.chave();
        self.ferramentas.insert(caminho.to_string(), chave.to_string()).as_deref() != Some(chave)
    }

    /// Só as que este app conhece; um nome estranho no arquivo é ignorado.
    pub fn ferramenta_de(nome: &str) -> Option<Ferramenta> {
        FERRAMENTAS.into_iter().find(|f| f.chave() == nome)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conversa(n: i64) -> Conversa {
        Conversa { sessao: format!("s{n}"), nome: format!("c{n}"), pasta: "/p".into(), visto: n * FOLGA_MS }
    }

    #[test]
    fn conversa_fixada_fica_alem_do_limite() {
        let mut a = Arquivo::default();
        a.lembrar(vec![conversa(1)]);
        a.aplicar(Acao::FixarConversa { sessao: "s1".into(), fixar: true }, |_| unreachable!()).unwrap();
        a.lembrar((2..60).map(conversa).collect());
        assert_eq!(a.conversas.len(), CONVERSAS + 1);
        assert_eq!(a.conversas.last().unwrap().sessao, "s1");
        a.aplicar(Acao::FixarConversa { sessao: "s1".into(), fixar: false }, |_| unreachable!()).unwrap();
        a.lembrar(vec![conversa(60)]);
        assert_eq!(a.conversas.len(), CONVERSAS);
        assert!(!a.conversas.iter().any(|c| c.sessao == "s1"));
        assert!(a.aplicar(Acao::FixarConversa { sessao: "s1".into(), fixar: true }, |_| unreachable!()).is_err());
    }
}
