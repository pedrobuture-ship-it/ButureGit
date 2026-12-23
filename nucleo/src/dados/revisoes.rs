//! Revisão de código: quais commits já foram lidos e o que se comentou deles.
//! Tudo fica em `dados/<projeto>/revisoes.md`; o cabeçalho é a fonte.
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_yaml_ng::{Mapping, Value};

use super::itens::mesmo_commit;
use super::{campo, definir, gravar_atomico, ler_documento, montar_documento, pasta_projeto};
use crate::erro::msg;
use crate::historico::hexadecimal;
use crate::Resultado;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Revisao {
    pub hash: String,
    pub titulo: String,
    /// Data da revisão, AAAA-MM-DD.
    pub data: Option<String>,
    pub revisado: bool,
    pub comentario: String,
}

fn arquivo(dados: &Path, projeto: &str) -> Resultado<PathBuf> {
    Ok(pasta_projeto(dados, projeto)?.join("revisoes.md"))
}

fn interpretar(valor: &Value) -> Option<Revisao> {
    let (hash, titulo, data, revisado, comentario) = match valor {
        Value::Mapping(m) => (
            campo(m, "hash")?,
            campo(m, "titulo").unwrap_or_default(),
            campo(m, "data"),
            // Sem o campo, estar na lista já quer dizer revisado.
            m.get("revisado").and_then(Value::as_bool).unwrap_or(true),
            campo(m, "comentario").unwrap_or_default(),
        ),
        Value::String(s) => (s.trim().to_string(), String::new(), None, true, String::new()),
        Value::Number(n) => (n.to_string(), String::new(), None, true, String::new()),
        _ => return None,
    };
    let hash = hash.to_lowercase();
    hexadecimal(&hash).then_some(Revisao { hash, titulo, data, revisado, comentario })
}

/// Cabeçalho e corpo do arquivo; vazio se ele ainda não existe.
fn abrir(dados: &Path, projeto: &str) -> Resultado<(Mapping, String)> {
    let conteudo = match std::fs::read(arquivo(dados, projeto)?) {
        Ok(c) => String::from_utf8(c).map_err(|_| msg("O revisoes.md não está em UTF-8."))?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok((Mapping::new(), String::new())),
        Err(e) => return Err(e.into()),
    };
    let (mapa, corpo) = ler_documento(&conteudo).map_err(|e| msg(format!("Corrija o revisoes.md: {e}")))?;
    let mapa = mapa.unwrap_or_default();
    if mapa.get("revisoes").is_some_and(|r| !matches!(r, Value::Sequence(_) | Value::Null)) {
        return Err(msg("Corrija o revisoes.md: `revisoes` precisa ser uma lista."));
    }
    Ok((mapa, corpo))
}

fn lista(mapa: &Mapping) -> Vec<Value> {
    match mapa.get("revisoes") {
        Some(Value::Sequence(l)) => l.clone(),
        _ => vec![],
    }
}

pub fn ler(dados: &Path, projeto: &str) -> Resultado<Vec<Revisao>> {
    Ok(lista(&abrir(dados, projeto)?.0).iter().filter_map(interpretar).collect())
}

/// Texto para leitura, montado a partir do cabeçalho.
fn relatorio(revisoes: &[Revisao]) -> String {
    let mut texto = String::from("# Revisões de código\n\nEsta parte é gerada pelo ButureGit a partir da lista acima.\n");
    for (nome, revisado) in [("Revisados", true), ("Com comentário, ainda não revisados", false)] {
        let grupo: Vec<&Revisao> = revisoes.iter().filter(|r| r.revisado == revisado).collect();
        if grupo.is_empty() {
            continue;
        }
        texto += &format!("\n## {nome}\n\n");
        for r in grupo {
            texto += &format!("- `{}` {}\n", r.hash.get(..8).unwrap_or(&r.hash), r.titulo);
            for linha in r.comentario.lines() {
                texto += &format!("  > {linha}\n");
            }
        }
    }
    texto
}

/// Grava a revisão de um commit. Sem marca e sem comentário, ela sai da lista.
pub fn gravar(dados: &Path, projeto: &str, nova: &Revisao) -> Resultado<Vec<Revisao>> {
    let (mut mapa, corpo) = abrir(dados, projeto)?;
    let mut valores = lista(&mapa);
    let ler_todas = |v: &[Value]| v.iter().filter_map(interpretar).collect::<Vec<_>>();
    // Se alguém escreveu no corpo, ele fica como está.
    let corpo_nosso = corpo.trim().is_empty() || corpo.trim() == relatorio(&ler_todas(&valores)).trim();

    let posicao = valores.iter().position(|v| interpretar(v).is_some_and(|r| mesmo_commit(&r.hash, &nova.hash)));
    if !nova.revisado && nova.comentario.trim().is_empty() {
        if let Some(i) = posicao {
            valores.remove(i);
        }
    } else {
        // Mantém campos que o app não conhece.
        let mut m = match posicao.map(|i| &valores[i]) {
            Some(Value::Mapping(m)) => m.clone(),
            _ => Mapping::new(),
        };
        let texto = |s: &str| (!s.trim().is_empty()).then(|| Value::String(s.trim().to_string()));
        definir(&mut m, "hash", texto(&nova.hash));
        definir(&mut m, "titulo", texto(&nova.titulo));
        definir(&mut m, "data", nova.data.as_deref().and_then(texto));
        definir(&mut m, "revisado", Some(Value::Bool(nova.revisado)));
        definir(&mut m, "comentario", texto(&nova.comentario));
        match posicao {
            Some(i) => valores[i] = Value::Mapping(m),
            None => valores.push(Value::Mapping(m)),
        }
    }

    let revisoes = ler_todas(&valores);
    let corpo = if corpo_nosso { relatorio(&revisoes) } else { corpo };
    definir(&mut mapa, "revisoes", Some(Value::Sequence(valores)));
    gravar_atomico(&arquivo(dados, projeto)?, montar_documento(&mapa, &corpo).as_bytes())?;
    Ok(revisoes)
}

/// Junta o `revisoes.md` de dois PCs, commit por commit: revisão feita em qualquer
/// um deles não se perde. `None` se algum arquivo não puder ser lido com segurança.
pub fn juntar_textos(meu: &str, base: Option<&str>, dele: &str) -> Option<String> {
    let abrir = |t: &str| {
        let (mapa, corpo) = ler_documento(t).ok()?;
        let mapa = mapa.unwrap_or_default();
        matches!(mapa.get("revisoes"), None | Some(Value::Sequence(_) | Value::Null)).then_some((mapa, corpo))
    };
    let (mut mapa, corpo) = abrir(meu)?;
    let meus = lista(&mapa);
    let deles = lista(&abrir(dele)?.0);
    let antes = match base {
        Some(b) => lista(&abrir(b)?.0),
        None => vec![],
    };
    let achar = |lista: &[Value], hash: &str| {
        lista.iter().find(|v| interpretar(v).is_some_and(|r| mesmo_commit(&r.hash, hash))).cloned()
    };
    let mut valores = Vec::new();
    let mut vistos: Vec<String> = Vec::new();
    for valor in meus.iter().chain(&deles) {
        let Some(r) = interpretar(valor) else {
            // O que o app não entende é mantido como está.
            if !valores.contains(valor) {
                valores.push(valor.clone());
            }
            continue;
        };
        if vistos.iter().any(|h| mesmo_commit(h, &r.hash)) {
            continue;
        }
        vistos.push(r.hash.clone());
        let (m, d, b) = (achar(&meus, &r.hash), achar(&deles, &r.hash), achar(&antes, &r.hash));
        let fica = if m == d || d == b {
            m
        } else if m == b {
            d
        } else {
            match (m, d) {
                (Some(Value::Mapping(mut m)), Some(d)) => {
                    let outra = interpretar(&d)?;
                    let minha = interpretar(&Value::Mapping(m.clone()))?;
                    definir(&mut m, "revisado", Some(Value::Bool(minha.revisado || outra.revisado)));
                    if !outra.comentario.is_empty() && !minha.comentario.contains(&outra.comentario) {
                        let junto = format!("{}\n{}", minha.comentario, outra.comentario);
                        definir(&mut m, "comentario", Some(Value::String(junto.trim().to_string())));
                    }
                    Some(Value::Mapping(m))
                }
                (m, d) => m.or(d),
            }
        };
        valores.extend(fica);
    }
    let ler_todas = |v: &[Value]| v.iter().filter_map(interpretar).collect::<Vec<_>>();
    let corpo_nosso = corpo.trim().is_empty() || corpo.trim() == relatorio(&ler_todas(&meus)).trim();
    let corpo = if corpo_nosso { relatorio(&ler_todas(&valores)) } else { corpo };
    definir(&mut mapa, "revisoes", Some(Value::Sequence(valores)));
    Some(montar_documento(&mapa, &corpo))
}
