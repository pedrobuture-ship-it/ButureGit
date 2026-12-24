//! Tarefas e notas: um arquivo Markdown para cada.
use std::path::{Path, PathBuf};

use chrono::{Local, NaiveDate};
use serde_yaml_ng::{Mapping, Value};

use super::{apelido, campo, definir, gravar_atomico, ler_documento, montar_documento, nome_seguro, pasta_projeto, versao};
use crate::erro::{msg, Erro};
use crate::modelos::{Edicao, Excluido, Item, Tipo, Vinculo};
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
    let pasta = pasta_projeto(dados, projeto)?;
    let direto = pasta.join(tipo.pasta()).join(arquivo);
    let concluida = pasta.join(CONCLUIDAS).join(arquivo);
    Ok(if tipo == Tipo::Tarefa && !direto.is_file() && concluida.is_file() { concluida } else { direto })
}

const CONCLUIDAS: &str = "concluidas";

fn numero(nome: &str) -> Option<u32> {
    nome.split(['-', '.']).next()?.parse().ok()
}

/// Dois PCs podem ter criado tarefas com o mesmo número. A que veio do remoto
/// (`vindos`, caminhos relativos à pasta) ganha o próximo livre.
pub fn renumerar(pasta: &Path, vindos: &[String]) -> Resultado<()> {
    let todas = || -> Vec<(&'static str, String)> {
        ["tarefas", CONCLUIDAS]
            .into_iter()
            .flat_map(|s| {
                let nomes = std::fs::read_dir(pasta.join(s)).into_iter().flatten().flatten();
                nomes.map(move |e| (s, e.file_name().to_string_lossy().into_owned()))
            })
            .filter(|(_, n)| n.ends_with(".md") && !n.starts_with('.'))
            .collect()
    };
    let veio = |sub: &str, nome: &str| vindos.iter().any(|v| *v == format!("{sub}/{nome}"));
    for (sub, nome) in todas() {
        let atuais = todas();
        let Some(n) = numero(&nome) else { continue };
        if !veio(sub, &nome) || !atuais.iter().any(|(s, m)| numero(m) == Some(n) && !veio(s, m)) {
            continue;
        }
        let proximo = atuais.iter().filter_map(|(_, m)| numero(m)).max().unwrap_or(0) + 1;
        let origem = pasta.join(sub).join(&nome);
        let resto = nome.split_once('-').map_or(nome.as_str(), |(_, r)| r);
        let destino = pasta.join(sub).join(format!("{proximo:04}-{resto}"));
        let conteudo = std::fs::read_to_string(&origem)?;
        if let Ok((Some(mut mapa), corpo)) = ler_documento(&conteudo) {
            mapa.insert("id".into(), Value::Number(proximo.into()));
            gravar_atomico(&origem, montar_documento(&mapa, &corpo).as_bytes())?;
        }
        std::fs::rename(origem, destino)?;
    }
    Ok(())
}

/// Na ButureGitNotes, tarefa feita mora em `concluidas/`. Move o que estiver
/// fora do lugar (inclusive o que uma IA marcou direto no arquivo).
pub fn organizar(dados: &Path, projeto: &str) {
    if super::repo_das_notas(dados, projeto).is_none() {
        return;
    }
    let Ok(pasta) = pasta_projeto(dados, projeto) else { return };
    for (origem, destino, deve_sair) in [("tarefas", CONCLUIDAS, true), (CONCLUIDAS, "tarefas", false)] {
        let Ok(entradas) = std::fs::read_dir(pasta.join(origem)) else { continue };
        for entrada in entradas.flatten() {
            let nome = entrada.file_name().to_string_lossy().into_owned();
            if !nome.ends_with(".md") || nome.starts_with('.') {
                continue;
            }
            let Ok(conteudo) = std::fs::read_to_string(entrada.path()) else { continue };
            let item = interpretar(projeto, Tipo::Tarefa, &nome, &conteudo);
            let alvo = pasta.join(destino).join(&nome);
            // Arquivo com aviso fica onde está; nunca passa por cima de outro.
            if item.aviso.is_none() && (item.status == "feita") == deve_sair && !alvo.exists() {
                let _ = std::fs::create_dir_all(pasta.join(destino));
                let _ = std::fs::rename(entrada.path(), alvo);
            }
        }
    }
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
        commits: vec![],
        sessao: None,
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
        item.commits = vinculos(&mapa);
        item.sessao = campo(&mapa, "sessao");
        if !avisos.is_empty() {
            item.aviso = Some(avisos.join("; "));
        }
    }
    item
}

fn vinculo(valor: &Value) -> Option<Vinculo> {
    let (hash, titulo, data) = match valor {
        Value::Mapping(m) => (campo(m, "hash")?, campo(m, "titulo").unwrap_or_default(), campo(m, "data")),
        Value::String(s) => (s.trim().to_string(), String::new(), None),
        // Um hash curto só de dígitos, sem aspas, chega como número.
        Value::Number(n) => (n.to_string(), String::new(), None),
        _ => return None,
    };
    let hash = hash.to_lowercase();
    crate::historico::hexadecimal(&hash).then_some(Vinculo { hash, titulo, data })
}

/// Entradas que não dá para entender são ignoradas aqui e mantidas no arquivo.
fn vinculos(mapa: &Mapping) -> Vec<Vinculo> {
    match mapa.get("commits") {
        Some(Value::Sequence(lista)) => lista.iter().filter_map(vinculo).collect(),
        _ => vec![],
    }
}

/// Um dos hashes pode ser a forma curta do outro.
pub fn mesmo_commit(a: &str, b: &str) -> bool {
    a.starts_with(b) || b.starts_with(a)
}

fn valor_do_vinculo(v: &Vinculo) -> Value {
    let mut m = Mapping::new();
    m.insert("hash".into(), Value::String(v.hash.clone()));
    m.insert("titulo".into(), Value::String(v.titulo.clone()));
    definir(&mut m, "data", v.data.clone().map(Value::String));
    Value::Mapping(m)
}

/// Altera só o cabeçalho de uma tarefa, com a mesma conferência de versão do
/// editor. Devolve a tarefa nova e o conteúdo que estava no arquivo.
fn alterar(
    dados: &Path,
    projeto: &str,
    arquivo: &str,
    versao_lida: &str,
    mudar: impl FnOnce(&mut Mapping, &Item) -> Resultado<()>,
) -> Resultado<(Item, String)> {
    let destino = caminho(dados, projeto, Tipo::Tarefa, arquivo)?;
    let conteudo = std::fs::read(&destino).map_err(|_| msg("O arquivo não existe mais."))?;
    let conteudo = String::from_utf8(conteudo).map_err(|_| msg("O arquivo não está em UTF-8; não vou sobrescrever."))?;
    let atual = interpretar(projeto, Tipo::Tarefa, arquivo, &conteudo);
    if atual.versao != versao_lida {
        return Err(Erro::Conflito(Box::new(atual)));
    }
    if let Some(aviso) = &atual.aviso {
        return Err(msg(format!("Corrija o arquivo da tarefa antes: {aviso}")));
    }
    let (cabecalho, corpo) = ler_documento(&conteudo).map_err(|e| msg(format!("Não vou sobrescrever: {e}")))?;
    let mut mapa = cabecalho.unwrap_or_default();
    if mapa.get("commits").is_some_and(|c| !matches!(c, Value::Sequence(_) | Value::Null)) {
        return Err(msg("O campo `commits` da tarefa não é uma lista. Corrija-o no arquivo antes."));
    }
    mudar(&mut mapa, &atual)?;
    gravar_atomico(&destino, montar_documento(&mapa, &corpo).as_bytes())?;
    Ok((ler(dados, projeto, Tipo::Tarefa, arquivo)?, conteudo))
}

fn lista_de(mapa: &Mapping) -> Vec<Value> {
    match mapa.get("commits") {
        Some(Value::Sequence(l)) => l.clone(),
        _ => vec![],
    }
}

fn gravar_lista(mapa: &mut Mapping, lista: Vec<Value>) {
    definir(mapa, "commits", (!lista.is_empty()).then_some(Value::Sequence(lista)));
}

/// Liga commits a uma tarefa. Com `concluir`, ela fica feita na data do commit
/// mais recente dos que foram ligados agora.
pub fn ligar(
    dados: &Path,
    projeto: &str,
    arquivo: &str,
    versao_lida: &str,
    novos: &[Vinculo],
    concluir: bool,
) -> Resultado<(Item, String)> {
    alterar(dados, projeto, arquivo, versao_lida, |mapa, atual| {
        let mut lista = lista_de(mapa);
        for novo in novos {
            if !atual.commits.iter().any(|c| mesmo_commit(&c.hash, &novo.hash)) {
                lista.push(valor_do_vinculo(novo));
            }
        }
        gravar_lista(mapa, lista);
        if concluir && atual.status != "feita" {
            let dia = novos.iter().filter_map(|n| n.data.as_deref()?.get(..10)).max().map_or_else(hoje, str::to_string);
            definir(mapa, "status", Some(Value::String("feita".into())));
            definir(mapa, "concluida", Some(Value::String(dia)));
        }
        Ok(())
    })
}

/// Tira o vínculo. O status da tarefa não muda.
pub fn desligar(dados: &Path, projeto: &str, arquivo: &str, versao_lida: &str, hash: &str) -> Resultado<(Item, String)> {
    alterar(dados, projeto, arquivo, versao_lida, |mapa, _| {
        let mut lista = lista_de(mapa);
        lista.retain(|v| vinculo(v).is_none_or(|v| v.hash != hash));
        gravar_lista(mapa, lista);
        Ok(())
    })
}

/// Troca um commit que sumiu (rebase, amend) pelo que ficou no lugar dele.
pub fn religar(
    dados: &Path,
    projeto: &str,
    arquivo: &str,
    versao_lida: &str,
    antigo: &str,
    novo: &Vinculo,
) -> Resultado<(Item, String)> {
    alterar(dados, projeto, arquivo, versao_lida, |mapa, _| {
        let mut lista = lista_de(mapa);
        let e_o = |v: &Value, hash: &str| vinculo(v).is_some_and(|v| v.hash == hash);
        let i = lista.iter().position(|v| e_o(v, antigo)).ok_or_else(|| msg("Esse commit não está mais ligado à tarefa."))?;
        if lista.iter().any(|v| vinculo(v).is_some_and(|v| mesmo_commit(&v.hash, &novo.hash))) {
            lista.remove(i);
        } else {
            lista[i] = valor_do_vinculo(novo);
        }
        gravar_lista(mapa, lista);
        Ok(())
    })
}

/// Devolve o arquivo ao que era, se ninguém mexeu nele depois.
pub fn restaurar(dados: &Path, projeto: &str, arquivo: &str, versao_depois: &str, anterior: &str) -> Resultado<Item> {
    let atual = ler(dados, projeto, Tipo::Tarefa, arquivo).map_err(|_| msg("O arquivo não existe mais."))?;
    if atual.versao != versao_depois {
        return Err(msg("A tarefa mudou depois disso, então não desfiz para não perder a mudança."));
    }
    gravar_atomico(&caminho(dados, projeto, Tipo::Tarefa, arquivo)?, anterior.as_bytes())?;
    ler(dados, projeto, Tipo::Tarefa, arquivo)
}

pub fn ler(dados: &Path, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<Item> {
    let conteudo = std::fs::read(caminho(dados, projeto, tipo, arquivo)?)?;
    Ok(interpretar(projeto, tipo, arquivo, &String::from_utf8_lossy(&conteudo)))
}

/// Quando o arquivo mudou pela última vez, em segundos desde 1970 (0 se não der para saber).
pub fn modificado(dados: &Path, projeto: &str, tipo: Tipo, arquivo: &str) -> i64 {
    caminho(dados, projeto, tipo, arquivo)
        .ok()
        .and_then(|c| std::fs::metadata(c).ok()?.modified().ok())
        .and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs() as i64)
}

pub fn listar(dados: &Path, projeto: &str, tipo: Tipo) -> Vec<Item> {
    let Ok(pasta) = pasta_projeto(dados, projeto) else { return vec![] };
    let subpastas: &[&str] = if tipo == Tipo::Tarefa { &["tarefas", CONCLUIDAS] } else { &["notas"] };
    let mut nomes: Vec<String> = subpastas
        .iter()
        .filter_map(|s| std::fs::read_dir(pasta.join(s)).ok())
        .flat_map(|d| d.flatten())
        .filter(|e| e.path().is_file())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|n| n.ends_with(".md") && !n.starts_with('.'))
        .collect();
    nomes.sort();
    nomes.dedup();
    nomes.iter().filter_map(|n| ler(dados, projeto, tipo, n).ok()).collect()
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
        while caminho(dados, projeto, tipo, &arquivo)?.exists() {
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

pub fn entregar(dados: &Path, projeto: &str, arquivo: &str, sessao: &str) -> Resultado<Item> {
    let tipo = Tipo::Tarefa;
    let destino = caminho(dados, projeto, tipo, arquivo)?;
    let conteudo = std::fs::read_to_string(&destino).map_err(|_| msg("Não consegui ler a tarefa."))?;
    let atual = interpretar(projeto, tipo, arquivo, &conteudo);
    if atual.aviso.is_some() {
        return Err(msg("Corrija o aviso no arquivo antes de editar pelo app."));
    }
    let (cabecalho, corpo) = ler_documento(&conteudo).map_err(msg)?;
    let mut mapa = cabecalho.unwrap_or_default();
    definir(&mut mapa, "status", Some(Value::String("fazendo".into())));
    definir(&mut mapa, "concluida", None);
    definir(&mut mapa, "sessao", Some(Value::String(sessao.to_string())));
    gravar_atomico(&destino, montar_documento(&mapa, &corpo).as_bytes())?;
    ler(dados, projeto, tipo, arquivo)
}

pub fn excluir(dados: &Path, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<()> {
    plataforma::enviar_para_lixeira(&caminho(dados, projeto, tipo, arquivo)?)
}

/// Todas as pastas em que itens deste projeto já moraram: a da ButureGitNotes e a de dados.
fn pastas_do_projeto(dados: &Path, projeto: &str, tipo: Tipo) -> Resultado<Vec<PathBuf>> {
    let subpastas: &[&str] = if tipo == Tipo::Tarefa { &["tarefas", CONCLUIDAS] } else { &["notas"] };
    let bases = [pasta_projeto(dados, projeto)?, super::pasta_base(dados, projeto)?];
    let mut pastas: Vec<PathBuf> = bases.iter().flat_map(|b| subpastas.iter().map(move |s| b.join(s))).collect();
    pastas.sort();
    pastas.dedup();
    Ok(pastas)
}

fn da_lixeira(dados: &Path, projeto: &str, tipo: Tipo) -> Resultado<Vec<plataforma::NaLixeira>> {
    let mut achados = plataforma::listar_lixeira(&pastas_do_projeto(dados, projeto, tipo)?)?;
    achados.retain(|a| a.original.extension().is_some_and(|e| e == "md") && a.conteudo.is_file());
    achados.sort_by_key(|a| std::cmp::Reverse(a.quando));
    Ok(achados)
}

/// O que foi excluído deste projeto e ainda está na lixeira do sistema.
pub fn lixeira(dados: &Path, projeto: &str, tipo: Tipo) -> Resultado<Vec<Excluido>> {
    Ok(da_lixeira(dados, projeto, tipo)?
        .into_iter()
        .filter_map(|a| {
            let conteudo = std::fs::read(&a.conteudo).ok()?;
            let nome = a.original.file_name()?.to_string_lossy().into_owned();
            Some(Excluido {
                chave: versao(&a.id()),
                quando: a.quando,
                item: interpretar(projeto, tipo, &nome, &String::from_utf8_lossy(&conteudo)),
            })
        })
        .collect())
}

/// Traz de volta da lixeira, sem nunca passar por cima do que existe: se o nome
/// ou o número da tarefa já foi reaproveitado, o que volta ganha outro.
pub fn recuperar(dados: &Path, projeto: &str, tipo: Tipo, chave: &str) -> Resultado<Item> {
    let achado = da_lixeira(dados, projeto, tipo)?
        .into_iter()
        .find(|a| versao(&a.id()) == chave)
        .ok_or_else(|| msg("Este item não está mais na lixeira."))?;
    let nome = achado.original.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let mut conteudo = std::fs::read(&achado.conteudo)?;
    let mut arquivo = nome_seguro(&nome)?.to_string();

    let numeros: Vec<u32> = listar(dados, projeto, tipo).iter().filter_map(|i| numero(&i.arquivo)).collect();
    if tipo == Tipo::Tarefa && numero(&arquivo).is_some_and(|n| numeros.contains(&n)) {
        let proximo = numeros.iter().max().unwrap_or(&0) + 1;
        let resto = arquivo.split_once('-').map_or(arquivo.as_str(), |(_, r)| r);
        arquivo = format!("{proximo:04}-{resto}");
        // Um arquivo com problema volta como estava.
        if let Some((mut mapa, corpo)) = std::str::from_utf8(&conteudo)
            .ok()
            .and_then(|t| ler_documento(t).ok())
            .and_then(|(m, c)| Some((m?, c)))
        {
            mapa.insert("id".into(), Value::Number(proximo.into()));
            conteudo = montar_documento(&mapa, &corpo).into_bytes();
        }
    }
    let base = arquivo.trim_end_matches(".md").to_string();
    let mut n = 2;
    while caminho(dados, projeto, tipo, &arquivo)?.exists() {
        arquivo = format!("{base}-{n}.md");
        n += 1;
    }
    let destino = pasta_projeto(dados, projeto)?.join(tipo.pasta());
    std::fs::create_dir_all(&destino)?;
    let destino = destino.join(&arquivo);
    gravar_atomico(&destino, &conteudo)?;
    if std::fs::read(&destino)? != conteudo {
        return Err(msg("Não consegui restaurar. O item continua na lixeira."));
    }
    // Já está salvo: se não sair da lixeira, sobra só uma cópia lá.
    let _ = achado.descartar();
    ler(dados, projeto, tipo, &arquivo)
}
