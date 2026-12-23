//! Envio e recebimento da branch das notas. Só esta branch sai daqui, sempre com
//! o mesmo refspec e nunca com `--force`.
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::LazyLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::cofre::{self, Identidade, BRANCH};
use crate::dados::gravar_atomico;
use crate::erro::msg;
use crate::{git, plataforma, remoto, Resultado};

const REFSPEC: &str = "refs/heads/buturegit-notes:refs/heads/buturegit-notes";
/// Arquivos que o próprio app cria; sozinhos não contam como "notas por enviar".
const DO_APP: [&str; 3] = ["README.md", "vercel.json", "netlify.toml"];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Visibilidade {
    Privado,
    Publico,
    /// Não deu para confirmar: vale como público.
    Desconhecida,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Destino {
    pub remoto: String,
    /// Endereços de envio, sem senha nem token.
    pub url: String,
    pub visibilidade: Visibilidade,
    pub sem_escrita: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Arquivo {
    /// `A` novo, `M` alterado, `D` removido.
    pub situacao: char,
    pub caminho: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Suspeita {
    pub arquivo: String,
    pub tipo: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PlanoEnvio {
    pub destino: Destino,
    pub liberado: bool,
    pub arquivos: Vec<Arquivo>,
    pub suspeitas: Vec<Suspeita>,
    /// Commits que o remoto tem e este PC não.
    pub atras: u32,
    pub ha_o_que_enviar: bool,
    /// Muda se qualquer conteúdo mudar depois da confirmação.
    pub assinatura: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Escolha {
    Meu,
    Deles,
    Ambos,
}

#[derive(Debug, Clone, Serialize)]
pub struct Conflito {
    pub caminho: String,
    /// `None` quando o arquivo foi apagado deste lado.
    pub meu: Option<String>,
    pub deles: Option<String>,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct Recebimento {
    pub novidades: u32,
    /// Se vier algo aqui, nada foi alterado: a pessoa precisa escolher.
    pub conflitos: Vec<Conflito>,
    /// Arquivos que não existiam neste PC antes.
    #[serde(skip)]
    pub vindos: Vec<String>,
}

fn remoto_de(repo: &Path) -> Resultado<String> {
    let (nome, _) = git::remoto_principal(repo)
        .ok_or_else(|| msg("Este repositório não tem remoto: as notas ficam só neste PC."))?;
    if nome.starts_with('-') {
        return Err(msg("Nome de remoto inválido."));
    }
    Ok(nome)
}

fn ref_de(remoto: &str) -> String {
    format!("refs/remotes/{remoto}/{BRANCH}")
}

fn existe(dir: &Path, referencia: &str) -> bool {
    git::ler_saida(dir, &["rev-parse", "--verify", "--quiet", "--end-of-options", referencia]).is_ok()
}

fn ancestral(dir: &Path, a: &str, b: &str) -> bool {
    cofre::comando(dir, None).args(["merge-base", "--is-ancestor", a, b]).status().is_ok_and(|s| s.success())
}

/// Traz a branch das notas do remoto, se ela existir lá.
pub fn buscar(repo: &Path) -> Resultado<()> {
    let nome = remoto_de(repo)?;
    let refspec = format!("+refs/heads/{BRANCH}:{}", ref_de(&nome));
    match remoto::executar(repo, &["fetch", "--no-tags", "--no-recurse-submodules", &nome, &refspec]) {
        Ok(_) => Ok(()),
        Err(e) if e.to_string().contains("couldn't find remote ref") => Ok(()),
        Err(e) => Err(e),
    }
}

/// `dono/repo` quando o endereço é do GitHub.
pub fn slug_github(url: &str) -> Option<String> {
    let resto = if let Some(r) = url.strip_prefix("git@github.com:") {
        r
    } else {
        let sem = url.strip_prefix("https://").or_else(|| url.strip_prefix("ssh://"))?;
        let sem = match sem.split_once('@') {
            Some((usuario, depois)) if !usuario.contains('/') => depois,
            _ => sem,
        };
        sem.strip_prefix("github.com/")?
    };
    let resto = resto.trim_end_matches('/');
    let resto = resto.strip_suffix(".git").unwrap_or(resto);
    let ok = resto.split('/').count() == 2
        && resto.split('/').all(|p| !p.is_empty() && !p.starts_with(['-', '.']))
        && resto.chars().all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c));
    ok.then(|| resto.to_string())
}

/// Uma pasta neste computador (ou rede local montada), não um servidor.
fn local(url: &str) -> bool {
    url.starts_with("file://") || Path::new(url).is_absolute() || url.starts_with("./") || url.starts_with("../")
}

fn perguntar_ao_github(gh: &str, slug: &str) -> (Visibilidade, bool) {
    let partes = plataforma::dividir_comando(gh);
    let Some((programa, antes)) = partes.split_first() else { return (Visibilidade::Desconhecida, false) };
    let mut c = Command::new(programa);
    c.args(antes)
        .args(["repo", "view", slug, "--json", "visibility,viewerPermission"])
        .env("GH_PROMPT_DISABLED", "1")
        .stdin(Stdio::null());
    plataforma::preparar_comando(&mut c);
    let Some(resposta) = c
        .output()
        .ok()
        .filter(|s| s.status.success())
        .and_then(|s| serde_json::from_slice::<serde_json::Value>(&s.stdout).ok())
    else {
        return (Visibilidade::Desconhecida, false);
    };
    let visibilidade = match resposta["visibility"].as_str() {
        Some("PRIVATE" | "INTERNAL") => Visibilidade::Privado,
        Some("PUBLIC") => Visibilidade::Publico,
        _ => Visibilidade::Desconhecida,
    };
    let sem_escrita = matches!(resposta["viewerPermission"].as_str(), Some("READ" | "NONE" | "TRIAGE"));
    (visibilidade, sem_escrita)
}

/// Para onde o envio iria e quem consegue ler lá.
pub fn destino(repo: &Path, gh: &str) -> Resultado<Destino> {
    let remoto = remoto_de(repo)?;
    // O endereço de envio pode ser diferente do de busca, e pode haver vários.
    let urls = git::ler_saida(repo, &["remote", "get-url", "--push", "--all", &remoto]).map_err(msg)?;
    let mut visibilidade = Visibilidade::Privado;
    let mut sem_escrita = false;
    for url in urls.lines() {
        let (v, s) = match slug_github(url) {
            _ if local(url) => (Visibilidade::Privado, false),
            Some(slug) => perguntar_ao_github(gh, &slug),
            None => (Visibilidade::Desconhecida, false),
        };
        sem_escrita |= s;
        // Vale o mais exposto.
        if v == Visibilidade::Publico || (v == Visibilidade::Desconhecida && visibilidade == Visibilidade::Privado) {
            visibilidade = v;
        }
    }
    let url = urls.lines().map(git::limpar_url).collect::<Vec<_>>().join(", ");
    Ok(Destino { remoto, url, visibilidade, sem_escrita })
}

static PADROES: LazyLock<Vec<(&'static str, Regex)>> = LazyLock::new(|| {
    [
        ("chave privada", r"-----BEGIN [A-Z ]*PRIVATE KEY"),
        ("token do GitHub", r"\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})"),
        ("chave da AWS", r"\bAKIA[0-9A-Z]{16}\b"),
        ("chave de API", r"\bsk-[A-Za-z0-9_-]{20,}"),
        ("token do Slack", r"\bxox[abprs]-[A-Za-z0-9-]{10,}"),
        ("chave do Google", r"\bAIza[0-9A-Za-z_-]{30,}"),
        ("token do GitLab", r"\bglpat-[A-Za-z0-9_-]{20,}"),
        ("token JWT", r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\."),
        ("endereço com senha", r"[a-z][a-z0-9+.-]*://[^/\s:@]+:[^/\s@]+@"),
    ]
    .into_iter()
    .map(|(nome, r)| (nome, Regex::new(r).expect("padrão fixo")))
    .collect()
});

static ATRIBUICAO: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"(?i)\b(senha|password|passwd|secret|token|api[_-]?key)\b["']?\s*[:=]\s*["'`]?([^\s"'`]{8,})"#)
        .expect("padrão fixo")
});

pub fn suspeitas_em(texto: &str) -> Vec<&'static str> {
    let mut tipos: Vec<&'static str> = PADROES.iter().filter(|(_, r)| r.is_match(texto)).map(|(n, _)| *n).collect();
    // Só palavras, como "token: precisa renovar", não contam.
    if ATRIBUICAO.captures_iter(texto).any(|c| c[2].chars().any(|x| !x.is_alphabetic())) {
        tipos.push("senha ou segredo");
    }
    tipos
}

/// De onde comparar: o último ponto em comum com o remoto.
fn base(pasta: &Path, remota: &str) -> Option<String> {
    if !existe(pasta, remota) {
        return None;
    }
    git::ler_saida(pasta, &["merge-base", remota, "HEAD"]).ok()
}

/// Tudo que ainda não está no remoto: commits feitos e arquivos sem commit. Sem rede.
pub fn pendentes(repo: &Path, pasta: &Path) -> Resultado<Vec<Arquivo>> {
    let mut lista = BTreeMap::new();
    let remota = remoto_de(repo).map(|r| ref_de(&r)).unwrap_or_default();
    let saida = match base(pasta, &remota) {
        Some(b) => cofre::rodar(pasta, None, &["diff", "--name-status", "--no-renames", "--no-ext-diff", "-z", &b, "HEAD"])?,
        None => cofre::rodar(pasta, None, &["ls-tree", "-r", "--name-only", "-z", "HEAD"])?
            .split_terminator('\0')
            .map(|c| format!("A\0{c}\0"))
            .collect(),
    };
    let mut partes = saida.split_terminator('\0');
    while let (Some(s), Some(c)) = (partes.next(), partes.next()) {
        lista.insert(c.to_string(), s.chars().next().unwrap_or('M'));
    }
    for (situacao, caminho) in cofre::alteracoes(pasta)? {
        lista.insert(caminho, situacao);
    }
    Ok(lista.into_iter().map(|(caminho, situacao)| Arquivo { situacao, caminho }).collect())
}

/// Quantas notas faltam enviar (ignora os arquivos que o app cria sozinho).
pub fn quantas_pendentes(repo: &Path, pasta: &Path) -> u32 {
    pendentes(repo, pasta).map_or(0, |l| l.iter().filter(|a| !DO_APP.contains(&a.caminho.as_str())).count() as u32)
}

/// Objetos que o envio levaria, inclusive versões antigas guardadas no histórico.
fn objetos_a_enviar(pasta: &Path, remota: &str) -> Resultado<Vec<(String, String)>> {
    let excluir = format!("^{remota}");
    let mut args = vec!["rev-list", "--objects", "HEAD"];
    if existe(pasta, remota) {
        args.push(&excluir);
    }
    let saida = cofre::rodar(pasta, None, &args)?;
    Ok(saida.lines().filter_map(|l| l.split_once(' ')).filter(|(_, c)| !c.is_empty()).map(|(h, c)| (h.into(), c.into())).collect())
}

/// Recusa se a branch tiver algo além de notas e procura segredos no que vai.
fn examinar(pasta: &Path, remota: &str) -> Resultado<Vec<Suspeita>> {
    let objetos = objetos_a_enviar(pasta, remota)?;
    if let Some((_, c)) = objetos.iter().find(|(_, c)| !cofre::permitido(c)) {
        return Err(msg(format!("A branch das notas tem \"{c}\", que não é nota. Não vou enviar.")));
    }
    let mut achados: Vec<Suspeita> = Vec::new();
    let mut anotar = |caminho: &str, conteudo: &[u8]| {
        if DO_APP[1..].contains(&caminho) || conteudo.len() > 2_000_000 || conteudo.contains(&0) {
            return;
        }
        for tipo in suspeitas_em(&String::from_utf8_lossy(conteudo)) {
            let s = Suspeita { arquivo: caminho.to_string(), tipo: tipo.to_string() };
            if !achados.contains(&s) {
                achados.push(s);
            }
        }
    };
    for (hash, caminho) in &objetos {
        let saida = cofre::comando(pasta, None).args(["cat-file", "blob", hash]).output()?;
        // Pastas também aparecem na lista; `cat-file blob` recusa e seguimos.
        if saida.status.success() {
            anotar(caminho, &saida.stdout);
        }
    }
    for (_, caminho) in cofre::alteracoes(pasta)? {
        if let Ok(conteudo) = std::fs::read(pasta.join(&caminho)) {
            anotar(&caminho, &conteudo);
        }
    }
    Ok(achados)
}

fn assinatura(pasta: &Path) -> Resultado<String> {
    let mut texto = cofre::rodar(pasta, None, &["rev-parse", "HEAD"])?;
    for (situacao, caminho) in cofre::alteracoes(pasta)? {
        let hash = if situacao == 'D' {
            String::new()
        } else {
            cofre::rodar(pasta, None, &["hash-object", "--no-filters", "--", &caminho])?
        };
        texto += &format!("\n{situacao} {hash} {caminho}");
    }
    Ok(texto)
}

/// Monta o que a pessoa vai confirmar. Não muda nada (chame `buscar` antes).
pub fn planejar(repo: &Path, pasta: &Path, destino: Destino, liberado: bool) -> Resultado<PlanoEnvio> {
    if !cofre::valida(pasta) {
        return Err(msg("A pasta das notas não está na branch das notas. Não vou enviar."));
    }
    let remota = ref_de(&destino.remoto);
    let suspeitas = examinar(pasta, &remota)?;
    let atras = if existe(pasta, &remota) {
        git::ler_saida(pasta, &["rev-list", "--count", &format!("HEAD..{remota}")]).map_err(msg)?.parse().unwrap_or(0)
    } else {
        0
    };
    let arquivos = pendentes(repo, pasta)?;
    let commits_a_enviar = !existe(pasta, &remota) || !ancestral(pasta, "HEAD", &remota);
    let ha_o_que_enviar = commits_a_enviar || !cofre::alteracoes(pasta)?.is_empty();
    Ok(PlanoEnvio { destino, liberado, arquivos, suspeitas, atras, ha_o_que_enviar, assinatura: assinatura(pasta)? })
}

/// Grava o que a pessoa confirmou. Depois vem `enviar`.
pub fn gravar(repo: &Path, pasta: &Path, identidade: &Identidade, confirmado: &PlanoEnvio) -> Resultado<()> {
    let atual = planejar(repo, pasta, confirmado.destino.clone(), confirmado.liberado)?;
    if atual != *confirmado {
        return Err(msg("As notas mudaram desde a confirmação. Confira de novo."));
    }
    if atual.destino.sem_escrita {
        return Err(msg("Você não tem permissão de escrita neste repositório."));
    }
    if atual.destino.visibilidade != Visibilidade::Privado && !atual.liberado {
        return Err(msg("Este repositório pode ser lido por outras pessoas. Libere o envio antes."));
    }
    if atual.atras > 0 {
        return Err(msg("Há novidades no remoto. Receba as notas antes de enviar."));
    }
    cofre::commitar(pasta, identidade, &format!("Notas: {} arquivo(s)", atual.arquivos.len()))?;
    Ok(())
}

pub fn enviar(repo: &Path, pasta: &Path, remoto_nome: &str) -> Resultado<()> {
    if !cofre::valida(pasta) || remoto_nome.starts_with('-') {
        return Err(msg("A pasta das notas não está na branch das notas. Não vou enviar."));
    }
    remoto::executar(
        repo,
        &["push", "--no-verify", "--no-follow-tags", "--no-recurse-submodules", remoto_nome, REFSPEC],
    )?;
    // Clones de uma branch só não atualizam esta referência sozinhos.
    cofre::rodar(repo, None, &["update-ref", &ref_de(remoto_nome), &format!("refs/heads/{BRANCH}")])?;
    Ok(())
}

/// Um arquivo de um dos lados: onde está e o hash do conteúdo.
#[derive(Clone, PartialEq)]
struct Versao {
    caminho: String,
    hash: String,
}

/// Identifica o arquivo dos dois lados. Uma tarefa é a mesma em `tarefas/` e em
/// `concluidas/`. Nada de adivinhar renomeações por semelhança, como o git faz:
/// tarefas são pequenas e parecidas demais.
fn chave(caminho: &str) -> String {
    match caminho.split_once('/') {
        Some(("tarefas" | "concluidas", nome)) => format!("tarefa:{nome}"),
        _ => caminho.to_string(),
    }
}

fn arvore(pasta: &Path, revisao: &str) -> Resultado<BTreeMap<String, Versao>> {
    let saida = cofre::rodar(pasta, None, &["ls-tree", "-r", "-z", revisao])?;
    let mut mapa = BTreeMap::new();
    for linha in saida.split_terminator('\0') {
        let Some((dados, caminho)) = linha.split_once('\t') else { continue };
        let hash = dados.rsplit(' ').next().unwrap_or_default().to_string();
        let mut k = chave(caminho);
        if mapa.contains_key(&k) {
            k = caminho.to_string();
        }
        mapa.insert(k, Versao { caminho: caminho.to_string(), hash });
    }
    Ok(mapa)
}

fn blob(pasta: &Path, hash: &str) -> Resultado<Vec<u8>> {
    let saida = cofre::comando(pasta, None).args(["cat-file", "blob", hash]).output()?;
    if !saida.status.success() {
        return Err(msg("Não consegui ler uma das versões das notas."));
    }
    Ok(saida.stdout)
}

/// Junta duas edições do mesmo texto, linha a linha. `None` se mexeram no mesmo trecho.
fn juntar_texto(pasta: &Path, meu: &str, base: &str, dele: &str) -> Resultado<Option<Vec<u8>>> {
    let temporario = |nome: &str, hash: &str| -> Resultado<std::path::PathBuf> {
        // Dentro do `.git` da pasta: nunca vai para a branch.
        let caminho = pasta.join(git::ler_saida(pasta, &["rev-parse", "--git-path", nome]).map_err(msg)?);
        std::fs::write(&caminho, blob(pasta, hash)?)?;
        Ok(caminho)
    };
    let arquivos = [temporario("juntar-meu", meu)?, temporario("juntar-base", base)?, temporario("juntar-dele", dele)?];
    let saida = cofre::comando(pasta, None).args(["merge-file", "-p"]).args(&arquivos).output();
    for a in &arquivos {
        let _ = std::fs::remove_file(a);
    }
    let saida = saida?;
    if !saida.status.success() {
        return Ok(None);
    }
    // Um cabeçalho que deixou de ser válido também é conflito.
    let valido = std::str::from_utf8(&saida.stdout).is_ok_and(|t| crate::dados::ler_documento(t).is_ok());
    Ok(valido.then_some(saida.stdout))
}

enum Fica {
    /// Como está em um dos lados (ou apagado).
    Versao(Option<Versao>),
    /// Texto juntado, no caminho indicado.
    Juntado(String, Vec<u8>),
    Conflito,
}

fn decidir(pasta: &Path, base: Option<&Versao>, meu: Option<&Versao>, dele: Option<&Versao>) -> Resultado<Fica> {
    if meu == dele || dele == base {
        return Ok(Fica::Versao(meu.cloned()));
    }
    if meu == base {
        return Ok(Fica::Versao(dele.cloned()));
    }
    // Apagado de um lado e mudado do outro: a pessoa decide.
    let (Some(m), Some(d)) = (meu, dele) else { return Ok(Fica::Conflito) };
    // Quem mudou de pasta (concluiu ou reabriu) decide o caminho.
    let caminho = match base {
        Some(b) if b.caminho == m.caminho => &d.caminho,
        _ => &m.caminho,
    }
    .clone();
    let versao = |hash: &str| Fica::Versao(Some(Versao { caminho: caminho.clone(), hash: hash.to_string() }));
    let hash_base = base.map(|b| b.hash.as_str());
    // O `revisoes.md` é uma lista: junta por commit, não por linha.
    if caminho == "revisoes.md" && m.hash != d.hash {
        let texto = |h: &str| blob(pasta, h).map(|b| String::from_utf8_lossy(&b).into_owned());
        let antes = hash_base.map(texto).transpose()?;
        let junto = crate::dados::revisoes::juntar_textos(&texto(&m.hash)?, antes.as_deref(), &texto(&d.hash)?);
        return Ok(junto.map_or(Fica::Conflito, |t| Fica::Juntado(caminho, t.into_bytes())));
    }
    Ok(if m.hash == d.hash || hash_base == Some(d.hash.as_str()) {
        versao(&m.hash)
    } else if hash_base == Some(m.hash.as_str()) {
        versao(&d.hash)
    } else if let Some(b) = hash_base {
        juntar_texto(pasta, &m.hash, b, &d.hash)?.map_or(Fica::Conflito, |t| Fica::Juntado(caminho, t))
    } else {
        Fica::Conflito
    })
}

/// Junta ao que há neste PC o que veio do remoto (chame `buscar` antes). Com
/// conflito sem escolha, devolve as duas versões e não altera nada.
pub fn juntar(
    repo: &Path,
    pasta: &Path,
    identidade: &Identidade,
    escolhas: &HashMap<String, Escolha>,
) -> Resultado<Recebimento> {
    if !cofre::valida(pasta) {
        return Err(msg("A pasta das notas não está na branch das notas."));
    }
    // Uma junção interrompida (queda de energia) é desfeita antes de tudo.
    if existe(pasta, "MERGE_HEAD") {
        cofre::rodar(pasta, None, &["merge", "--abort"])?;
    }
    let remota = ref_de(&remoto_de(repo)?);
    if !existe(pasta, &remota) || ancestral(pasta, &remota, "HEAD") {
        return Ok(Recebimento::default());
    }
    cofre::commitar(pasta, identidade, "Notas: mudanças deste PC")?;
    let novidades = git::ler_saida(pasta, &["rev-list", "--count", &format!("HEAD..{remota}")])
        .map_err(msg)?
        .parse()
        .unwrap_or(0);
    let meus = arvore(pasta, "HEAD")?;
    let deles = arvore(pasta, &remota)?;
    if let Some(v) = deles.values().find(|v| !cofre::permitido(&v.caminho)) {
        return Err(msg(format!("A branch das notas no remoto tem \"{}\", que não é nota. Não vou trazer.", v.caminho)));
    }
    let vindos: Vec<String> =
        deles.iter().filter(|(k, _)| !meus.contains_key(*k)).map(|(_, v)| v.caminho.clone()).collect();

    if ancestral(pasta, "HEAD", &remota) {
        cofre::rodar(pasta, None, &["merge", "-q", "--ff-only", &remota])?;
        return Ok(Recebimento { novidades, conflitos: vec![], vindos });
    }

    // Sem parentesco (dois PCs criaram a pasta separados), a base fica vazia.
    let base = match git::ler_saida(pasta, &["merge-base", "HEAD", &remota]) {
        Ok(b) => arvore(pasta, &b)?,
        Err(_) => BTreeMap::new(),
    };
    let chaves: BTreeSet<&String> = meus.keys().chain(deles.keys()).collect();
    let texto = |v: Option<&Versao>| -> Resultado<Option<String>> {
        v.map(|v| Ok(String::from_utf8_lossy(&blob(pasta, &v.hash)?).into_owned())).transpose()
    };
    // Primeiro decide tudo, sem tocar em nenhum arquivo: (meu, o que fica, cópia extra).
    let mut plano = Vec::new();
    let mut pendentes = Vec::new();
    for k in chaves {
        let (meu, dele) = (meus.get(k), deles.get(k));
        let fica = decidir(pasta, base.get(k), meu, dele)?;
        if !matches!(fica, Fica::Conflito) {
            plano.push((meu, fica, None));
            continue;
        }
        let caminho = meu.or(dele).expect("existe de um lado").caminho.clone();
        let Some(escolha) = escolhas.get(&caminho) else {
            pendentes.push(Conflito { meu: texto(meu)?, deles: texto(dele)?, caminho });
            continue;
        };
        let (fica, extra) = match escolha {
            Escolha::Meu => (meu, None),
            Escolha::Deles => (dele, None),
            Escolha::Ambos => match (meu, dele) {
                (Some(m), Some(d)) => (Some(m), Some(d)),
                (m, d) => (m.or(d), None),
            },
        };
        plano.push((meu, Fica::Versao(fica.cloned()), extra));
    }
    if !pendentes.is_empty() {
        return Ok(Recebimento { novidades, conflitos: pendentes, vindos: vec![] });
    }

    // Registra a junção mantendo os arquivos daqui, e então aplica o que foi decidido.
    let args = ["merge", "-q", "--no-commit", "--no-ff", "-s", "ours", "--allow-unrelated-histories", remota.as_str()];
    cofre::rodar(pasta, Some(identidade), &args)?;
    let aplicar = || -> Resultado<()> {
        for (meu, fica, extra) in &plano {
            let (destino, conteudo) = match fica {
                Fica::Versao(Some(v)) if *meu == Some(v) => (Some(&v.caminho), None),
                Fica::Versao(Some(v)) => (Some(&v.caminho), Some(blob(pasta, &v.hash)?)),
                Fica::Juntado(c, texto) => (Some(c), Some(texto.clone())),
                Fica::Versao(None) | Fica::Conflito => (None, None),
            };
            // Apagado, ou mudou de `tarefas/` para `concluidas/`: sai o antigo.
            if let Some(m) = meu
                && destino != Some(&m.caminho)
                && pasta.join(&m.caminho).exists()
            {
                std::fs::remove_file(pasta.join(&m.caminho))?;
            }
            if let (Some(caminho), Some(conteudo)) = (destino, conteudo) {
                gravar_atomico(&pasta.join(caminho), &conteudo)?;
            }
            if let Some(v) = extra {
                gravar_atomico(&nome_livre(&pasta.join(&v.caminho)), &blob(pasta, &v.hash)?)?;
            }
        }
        cofre::preparar_indice(pasta)?;
        cofre::rodar(pasta, Some(identidade), &["commit", "-q", "--no-verify", "-m", "Notas: versões de dois PCs juntadas"])?;
        Ok(())
    };
    if let Err(e) = aplicar() {
        let _ = cofre::rodar(pasta, None, &["merge", "--abort"]);
        return Err(e);
    }
    Ok(Recebimento { novidades, conflitos: vec![], vindos })
}

fn nome_livre(arquivo: &Path) -> std::path::PathBuf {
    let base = arquivo.file_stem().unwrap_or_default().to_string_lossy().into_owned();
    let extensao = arquivo.extension().unwrap_or_default().to_string_lossy().into_owned();
    (2..).map(|n| arquivo.with_file_name(format!("{base}-{n}.{extensao}"))).find(|p| !p.exists()).expect("há um nome livre")
}
