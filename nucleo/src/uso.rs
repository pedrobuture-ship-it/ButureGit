//! Quantas vezes cada projeto foi usado (aberto, ou com terminal ou sessão iniciados), por dia. É só uma contagem:
//! fica na pasta de configuração, guarda 90 dias e a pessoa pode apagar.
use std::collections::BTreeMap;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::erro::msg;
use crate::Resultado;

const ARQUIVO: &str = "uso.json";
const GUARDAR_DIAS: i64 = 90;
const JANELA_DIAS: i64 = 30;

#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Arquivo {
    /// Primeiro dia contado.
    pub desde: Option<i64>,
    /// Dia, caminho do projeto e quantas vezes.
    pub dias: BTreeMap<i64, BTreeMap<String, u32>>,
    #[serde(flatten)]
    pub outros: Map<String, Value>,
}

/// Número do dia de hoje, no fuso da pessoa.
pub fn hoje() -> i64 {
    use chrono::Datelike;
    i64::from(chrono::Local::now().num_days_from_ce())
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
        let json = serde_json::to_vec_pretty(self).expect("uso sempre serializa");
        crate::dados::gravar_atomico(&pasta.join(ARQUIVO), &json)
    }

    pub fn registrar(&mut self, dia: i64, caminho: &str) {
        self.desde.get_or_insert(dia);
        *self.dias.entry(dia).or_default().entry(caminho.to_string()).or_default() += 1;
        self.dias.retain(|d, _| *d > dia - GUARDAR_DIAS);
    }

    /// Caminhos e vezes nos últimos 30 dias, do mais usado para o menos.
    pub fn mais_usados(&self, dia: i64) -> Vec<(String, u32)> {
        let mut soma: BTreeMap<&str, u32> = BTreeMap::new();
        for (_, projetos) in self.dias.range(dia - JANELA_DIAS + 1..) {
            for (caminho, vezes) in projetos {
                *soma.entry(caminho).or_default() += vezes;
            }
        }
        let mut lista: Vec<(String, u32)> = soma.into_iter().map(|(c, v)| (c.to_string(), v)).collect();
        lista.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        lista
    }

    pub fn apagar(&mut self) {
        self.desde = None;
        self.dias.clear();
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn conta_por_dia_soma_trinta_e_guarda_noventa() {
        let pasta = tempfile::tempdir().unwrap();
        let mut a = Arquivo::carregar(pasta.path()).unwrap();
        a.registrar(1000, "/antigo");
        for _ in 0..3 {
            a.registrar(1080, "/pouco");
        }
        for _ in 0..5 {
            a.registrar(1090, "/muito");
        }
        assert!(!a.dias.contains_key(&1000), "passou dos 90 dias");
        a.salvar(pasta.path()).unwrap();
        let b = Arquivo::carregar(pasta.path()).unwrap();
        assert_eq!(b.desde, Some(1000));
        assert_eq!(b.mais_usados(1090), vec![("/muito".into(), 5), ("/pouco".into(), 3)]);
        assert_eq!(b.mais_usados(1110), vec![("/muito".into(), 5)]);
    }

    #[test]
    fn preserva_campos_desconhecidos_e_nao_toca_arquivo_ilegivel() {
        let pasta = tempfile::tempdir().unwrap();
        std::fs::write(pasta.path().join(ARQUIVO), r#"{"novo": 7, "dias": {"5": {"/a": 2}}}"#).unwrap();
        let mut a = Arquivo::carregar(pasta.path()).unwrap();
        a.apagar();
        a.salvar(pasta.path()).unwrap();
        let texto = std::fs::read_to_string(pasta.path().join(ARQUIVO)).unwrap();
        assert!(texto.contains("\"novo\": 7") && !texto.contains("/a"));
        std::fs::write(pasta.path().join(ARQUIVO), "quebrado").unwrap();
        assert!(Arquivo::carregar(pasta.path()).is_err());
    }
}
