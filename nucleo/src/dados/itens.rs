//! Tarefas e notas: um arquivo Markdown para cada.
use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDate};
use serde_yaml_ng::{Mapping, Value};

use super::{apelido, campo, definir, gravar_atomico, ler_documento, montar_documento, nome_seguro, pasta_projeto, versao};
use crate::erro::{msg, Erro};
use crate::modelos::{Edicao, Item, Tipo};
use crate::{plataforma, Resultado};

pub const PRIORIDADES: [&str; 4] = ["urgente", "alta", "media", "baixa"];
pub const STATUS: [&str; 3] = ["a-fazer", "fazendo", "feita"];

pub fn hoje() -> String {
    Local::now().format("%Y-%m-%d").to_string()
}

pub fn caminho(dados: &Path, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<PathBuf> {
    let arquivo = nome_seguro(arquivo)?;
    if !arquivo.ends_with(".md") {
        return Err(msg("Só arquivos .md."));
    }
    Ok(pasta_projeto(dados, projeto)?.join(tipo.pasta()).join(arquivo))
}

fn normalizar(valor: &str) -> String {
    valor.trim().to_lowercase().replace('é', "e").replace([' ', '_'], "-")
}

fn interpretar(projeto: &str, tipo: Tipo, arquivo: &str, conteudo: &str) -> Item {
    let base = arquivo.trim_end_matches(".md").to_string();
    let mut item = Item {
        projeto: projeto.into(),
        tipo,
        arquivo: arquivo.into(),
        titulo: base.clone(),
        prioridade: "media".into(),
        status: "a-fazer".into(),
        prazo: None,
        branch: None,
        criada: None,
        concluida: None,
        corpo: String::new(),
        versao: versao(conteudo),
        aviso: None,
    };
    let (cabecalho, corpo) = match ler_documento(conteudo) {
        Ok(d) => d,
        Err(e) => {
            item.aviso = Some(e);
            item.corpo = conteudo.to_string();
            return item;
        }
    };
    item.corpo = corpo;
    let Some(mapa) = cabecalho else {
        if tipo == Tipo::Tarefa {
            item.aviso = Some("Tarefa sem cabeçalho (--- campos ---).".into());
        } else if let Some(t) = item.corpo.lines().find_map(|l| l.strip_prefix("# ")) {
            item.titulo = t.trim().to_string();
        }
        return item;
    };
    item.titulo = campo(&mapa, "titulo").unwrap_or(base);
    item.branch = campo(&mapa, "branch");
    item.criada = campo(&mapa, "criada");
    if tipo == Tipo::Tarefa {
        let mut avisos = Vec::new();
        if let Some(p) = campo(&mapa, "prioridade") {
            let n = normalizar(&p);
            if PRIORIDADES.contains(&n.as_str()) {
                item.prioridade = n;
            } else {
                avisos.push(format!("prioridade desconhecida: {p}"));
            }
        }
        if let Some(s) = campo(&mapa, "status") {
            let n = normalizar(&s);
            if STATUS.contains(&n.as_str()) {
                item.status = n;
            } else {
                avisos.push(format!("status desconhecido: {s}"));
            }
        }
        if let Some(p) = campo(&mapa, "prazo") {
            if NaiveDate::parse_from_str(&p, "%Y-%m-%d").is_ok() {
                item.prazo = Some(p);
            } else {
                avisos.push(format!("prazo precisa ser AAAA-MM-DD: {p}"));
            }
        }
        item.concluida = campo(&mapa, "concluida");
        if !avisos.is_empty() {
            item.aviso = Some(avisos.join("; "));
        }
    }
    item
}

pub fn ler(dados: &Path, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<Item> {
    let conteudo = std::fs::read(caminho(dados, projeto, tipo, arquivo)?)?;
    Ok(interpretar(projeto, tipo, arquivo, &String::from_utf8_lossy(&conteudo)))
}

pub fn listar(dados: &Path, projeto: &str, tipo: Tipo) -> Vec<Item> {
    let Ok(pasta) = pasta_projeto(dados, projeto) else { return vec![] };
    let Ok(entradas) = std::fs::read_dir(pasta.join(tipo.pasta())) else { return vec![] };
    let mut itens: Vec<Item> = entradas
        .flatten()
        .filter_map(|e| {
            let nome = e.file_name().to_string_lossy().into_owned();
            (nome.ends_with(".md") && !nome.starts_with('.') && e.path().is_file())
                .then(|| ler(dados, projeto, tipo, &nome).ok())
                .flatten()
        })
        .collect();
    itens.sort_by(|a, b| a.arquivo.cmp(&b.arquivo));
    itens
}

fn validar(tipo: Tipo, e: &Edicao) -> Resultado<()> {
    if e.titulo.trim().is_empty() {
        return Err(msg("O título não pode ficar vazio."));
    }
    if tipo == Tipo::Tarefa {
        if !PRIORIDADES.contains(&e.prioridade.as_str()) || !STATUS.contains(&e.status.as_str()) {
            return Err(msg("Prioridade ou status inválido."));
        }
        if e.prazo.as_deref().is_some_and(|p| !p.is_empty() && NaiveDate::parse_from_str(p, "%Y-%m-%d").is_err()) {
            return Err(msg("Prazo inválido."));
        }
    }
    Ok(())
}

fn aplicar(mapa: &mut Mapping, tipo: Tipo, e: &Edicao) {
    let texto = |s: &str| (!s.trim().is_empty()).then(|| Value::String(s.trim().to_string()));
    definir(mapa, "titulo", texto(&e.titulo));
    if tipo == Tipo::Tarefa {
        definir(mapa, "prioridade", texto(&e.prioridade));
        definir(mapa, "status", texto(&e.status));
        definir(mapa, "prazo", e.prazo.as_deref().and_then(texto));
    }
    definir(mapa, "branch", e.branch.as_deref().and_then(texto));
    if campo(mapa, "criada").is_none() {
        definir(mapa, "criada", texto(&hoje()));
    }
    if tipo == Tipo::Tarefa {
        if e.status != "feita" {
            definir(mapa, "concluida", None);
        } else if campo(mapa, "concluida").is_none() {
            definir(mapa, "concluida", texto(&hoje()));
        }
    }
}

pub fn criar(dados: &Path, projeto: &str, tipo: Tipo, edicao: &Edicao) -> Resultado<Item> {
    validar(tipo, edicao)?;
    let pasta = pasta_projeto(dados, projeto)?.join(tipo.pasta());
    std::fs::create_dir_all(&pasta)?;
    let slug = apelido(&edicao.titulo);
    let mut mapa = Mapping::new();
    let arquivo = if tipo == Tipo::Tarefa {
        let numero = listar(dados, projeto, tipo)
            .iter()
            .filter_map(|i| i.arquivo.split(['-', '.']).next()?.parse::<u32>().ok())
            .max()
            .unwrap_or(0)
            + 1;
        mapa.insert("id".into(), Value::Number(numero.into()));
        let mut arquivo = format!("{numero:04}-{slug}.md");
        let mut n = 2;
        while pasta.join(&arquivo).exists() {
            arquivo = format!("{numero:04}-{slug}-{n}.md");
            n += 1;
        }
        arquivo
    } else {
        let mut arquivo = format!("{slug}.md");
        let mut n = 2;
        while pasta.join(&arquivo).exists() {
            arquivo = format!("{slug}-{n}.md");
            n += 1;
        }
        arquivo
    };
    aplicar(&mut mapa, tipo, edicao);
    gravar_atomico(&pasta.join(&arquivo), montar_documento(&mapa, &edicao.corpo).as_bytes())?;
    ler(dados, projeto, tipo, &arquivo)
}

/// Salva só se o arquivo ainda está como foi lido (`versao_lida`).
pub fn salvar(dados: &Path, projeto: &str, tipo: Tipo, arquivo: &str, edicao: &Edicao, versao_lida: &str) -> Resultado<Item> {
    validar(tipo, edicao)?;
    let destino = caminho(dados, projeto, tipo, arquivo)?;
    let conteudo = std::fs::read(&destino).map_err(|_| msg("O arquivo não existe mais."))?;
    let conteudo = String::from_utf8(conteudo).map_err(|_| msg("O arquivo não está em UTF-8; não vou sobrescrever."))?;
    let atual = interpretar(projeto, tipo, arquivo, &conteudo);
    if atual.versao != versao_lida {
        return Err(Erro::Conflito(Box::new(atual)));
    }
    let (cabecalho, _) = ler_documento(&conteudo).map_err(|e| msg(format!("Não vou sobrescrever: {e}")))?;
    if atual.aviso.is_some() {
        return Err(msg("Corrija o aviso no arquivo antes de editar pelo app."));
    }
    let mut mapa = cabecalho.unwrap_or_default();
    aplicar(&mut mapa, tipo, edicao);
    gravar_atomico(&destino, montar_documento(&mapa, &edicao.corpo).as_bytes())?;
    ler(dados, projeto, tipo, arquivo)
}

pub fn excluir(dados: &Path, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<()> {
    plataforma::enviar_para_lixeira(&caminho(dados, projeto, tipo, arquivo)?)
}
