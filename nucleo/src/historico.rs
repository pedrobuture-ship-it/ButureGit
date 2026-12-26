//! Histórico de commits, só leitura. Todos os comandos daqui usam opções que
//! impedem um repositório desconhecido de executar programas (diff externo,
//! textconv, verificação de assinatura ou download sob demanda).
use std::collections::HashSet;
use std::path::{Component, Path, PathBuf};

use serde::Serialize;

use crate::erro::msg;
use crate::git;
use crate::Resultado;

/// Refs que aparecem em "todas as branches". Stash, git notes e a branch das
/// notas do ButureGit ficam de fora (o `--exclude` vale para a opção seguinte).
const TODAS: [&str; 5] = ["--exclude=buturegit-notes", "--branches", "--tags", "--exclude=*/buturegit-notes", "--remotes"];
/// Arquivos com mais linhas que isto só são mostrados quando pedidos.
pub const LIMITE_LINHAS: usize = 1500;
pub(crate) const LIMITE_ABSOLUTO: usize = 30_000;
pub(crate) const LIMITE_COLUNAS_TEXTO: usize = 2000;

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Referencia {
    pub nome: String,
    /// `atual`, `branch`, `remota`, `tag` ou `head`.
    pub tipo: &'static str,
}

/// Um traço do gráfico dentro da linha de um commit.
#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
pub struct Traco {
    pub de: u16,
    pub para: u16,
    /// `cima` (até o ponto), `baixo` (a partir do ponto) ou `toda` (atravessa a linha).
    pub parte: &'static str,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub pais: Vec<String>,
    pub autor: String,
    /// Data do autor: não muda em um rebase.
    pub data: i64,
    /// Data em que o commit foi gravado.
    pub registrado: i64,
    pub titulo: String,
    pub refs: Vec<Referencia>,
    pub sem_push: bool,
    pub coluna: u16,
    pub tracos: Vec<Traco>,
}

#[derive(Debug, Clone, Default, Serialize)]
pub struct Historico {
    pub commits: Vec<Commit>,
    pub total: u64,
    /// Quantas colunas o gráfico ocupa.
    pub colunas: u16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Arquivo {
    pub caminho: String,
    pub antigo: Option<String>,
    /// Letra do git: A, M, D, R, C ou T.
    pub situacao: String,
    /// `None` quando o arquivo é binário.
    pub mais: Option<u64>,
    pub menos: Option<u64>,
    pub submodulo: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detalhe {
    pub hash: String,
    pub pais: Vec<String>,
    pub autor: String,
    pub data: i64,
    pub registrado: i64,
    pub titulo: String,
    pub mensagem: String,
    pub arquivos: Vec<Arquivo>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Linha {
    /// `" "`, `"+"` ou `"-"`.
    pub tipo: char,
    pub antes: Option<u32>,
    pub depois: Option<u32>,
    pub texto: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct Bloco {
    pub cabecalho: String,
    pub linhas: Vec<Linha>,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiffArquivo {
    pub binario: bool,
    pub blocos: Vec<Bloco>,
    pub total_linhas: usize,
    /// Grande demais: o conteúdo não veio.
    pub cortado: bool,
}

fn ler(dir: &Path, args: &[&str]) -> Resultado<String> {
    let saida = git::comando(dir)
        .env("GIT_OPTIONAL_LOCKS", "0")
        // Um clone parcial não pode baixar objetos (e rodar ssh) só por olhar.
        .env("GIT_NO_LAZY_FETCH", "1")
        .args(args)
        .output()
        .map_err(|e| msg(format!("git não executou: {e}")))?;
    if saida.status.success() {
        Ok(String::from_utf8_lossy(&saida.stdout).into_owned())
    } else {
        Err(msg(String::from_utf8_lossy(&saida.stderr).trim().to_string()))
    }
}

pub fn hexadecimal(texto: &str) -> bool {
    (4..=64).contains(&texto.len()) && texto.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Aceita só hash (curto ou inteiro) e devolve o hash completo do commit.
pub fn resolver(dir: &Path, hash: &str) -> Resultado<String> {
    if !hexadecimal(hash) {
        return Err(msg("Identificador de commit inválido."));
    }
    let alvo = format!("{hash}^{{commit}}");
    ler(dir, &["rev-parse", "--verify", "--quiet", "--end-of-options", &alvo])
        .map(|s| s.trim().to_string())
        .map_err(|_| msg("Commit não encontrado neste repositório."))
}

fn tem_head(dir: &Path) -> bool {
    ler(dir, &["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]).is_ok()
}

/// Argumentos que escolhem de onde o histórico parte; `None` se não há commits.
fn pontas(dir: &Path, branch: Option<&str>) -> Resultado<Option<Vec<String>>> {
    if let Some(b) = branch {
        let referencia = format!("refs/heads/{b}");
        ler(dir, &["rev-parse", "--verify", "--quiet", "--end-of-options", &referencia])
            .map_err(|_| msg(format!("A branch {b} não existe mais.")))?;
        return Ok(Some(vec![referencia]));
    }
    let head = tem_head(dir);
    let refs = ler(dir, &["for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes", "refs/tags"])?;
    if !head && refs.lines().all(|r| r.ends_with(crate::cofre::BRANCH)) {
        return Ok(None);
    }
    let mut args: Vec<String> = TODAS.iter().map(|s| s.to_string()).collect();
    if head {
        args.push("HEAD".into());
    }
    Ok(Some(args))
}

fn referencias(texto: &str) -> Vec<Referencia> {
    let mut saida = Vec::new();
    for parte in texto.split(", ").filter(|p| !p.is_empty()) {
        let (atual, parte) = match parte.strip_prefix("HEAD -> ") {
            Some(resto) => (true, resto),
            None => (false, parte),
        };
        let parte = parte.strip_prefix("tag: ").unwrap_or(parte);
        let (tipo, nome) = if parte == "HEAD" {
            ("head", "HEAD")
        } else if let Some(n) = parte.strip_prefix("refs/heads/") {
            (if atual { "atual" } else { "branch" }, n)
        } else if let Some(n) = parte.strip_prefix("refs/remotes/") {
            if n.ends_with("/HEAD") {
                continue;
            }
            ("remota", n)
        } else if let Some(n) = parte.strip_prefix("refs/tags/") {
            ("tag", n)
        } else {
            continue;
        };
        saida.push(Referencia { nome: nome.to_string(), tipo });
    }
    saida
}

/// Distribui os commits (em ordem topológica) nas colunas do gráfico.
/// Devolve a largura usada.
pub fn desenhar(commits: &mut [Commit]) -> u16 {
    // Cada coluna guarda o commit que ela está esperando.
    let mut colunas: Vec<Option<String>> = Vec::new();
    let mut largura = 0;
    fn livre(colunas: &mut Vec<Option<String>>) -> usize {
        match colunas.iter().position(Option::is_none) {
            Some(i) => i,
            None => {
                colunas.push(None);
                colunas.len() - 1
            }
        }
    }
    for commit in commits.iter_mut() {
        let esperando: Vec<usize> = (0..colunas.len())
            .filter(|&i| colunas[i].as_deref() == Some(commit.hash.as_str()))
            .collect();
        let coluna = match esperando.first() {
            Some(&i) => i,
            None => livre(&mut colunas),
        };
        // Garante que a coluna do ponto existe antes de ligar os pais.
        if coluna >= colunas.len() {
            colunas.resize(coluna + 1, None);
        }
        let mut tracos = Vec::new();
        for (i, alvo) in colunas.iter().enumerate() {
            match alvo {
                Some(h) if *h == commit.hash => tracos.push(Traco { de: i as u16, para: coluna as u16, parte: "cima" }),
                Some(_) => tracos.push(Traco { de: i as u16, para: i as u16, parte: "toda" }),
                None => {}
            }
        }
        for &i in &esperando {
            colunas[i] = None;
        }
        largura = largura.max(coluna + 1);
        for (n, pai) in commit.pais.iter().enumerate() {
            let destino = match colunas.iter().position(|c| c.as_deref() == Some(pai.as_str())) {
                // A linha principal fica reta: a coluna da direita é que entra nesta.
                Some(j) if n == 0 && j > coluna => {
                    if let Some(t) = tracos.iter_mut().find(|t| t.parte == "toda" && t.de == j as u16) {
                        t.para = coluna as u16;
                    }
                    colunas[j] = None;
                    colunas[coluna] = Some(pai.clone());
                    coluna
                }
                Some(j) => j,
                None => {
                    // O primeiro pai continua na mesma coluna.
                    let j = if n == 0 { coluna } else { livre(&mut colunas) };
                    colunas[j] = Some(pai.clone());
                    j
                }
            };
            largura = largura.max(destino + 1);
            tracos.push(Traco { de: coluna as u16, para: destino as u16, parte: "baixo" });
        }
        while colunas.last().is_some_and(Option::is_none) {
            colunas.pop();
        }
        commit.coluna = coluna as u16;
        commit.tracos = tracos;
    }
    largura as u16
}

pub fn historico(dir: &Path, branch: Option<&str>, limite: u32, tem_remoto: bool) -> Resultado<Historico> {
    let Some(pontas) = pontas(dir, branch)? else { return Ok(Historico::default()) };
    let limite = limite.max(1).to_string();
    let mut args = vec![
        "log",
        "--topo-order",
        "--no-show-signature",
        "--no-notes",
        "--decorate=full",
        "--format=%H%x1f%P%x1f%an%x1f%at%x1f%ct%x1f%D%x1f%s",
        "-n",
        &limite,
    ];
    args.extend(pontas.iter().map(String::as_str));
    args.push("--");
    let saida = ler(dir, &args)?;

    let sem_push: HashSet<String> = if tem_remoto {
        let mut args = vec!["rev-list", "--exclude=buturegit-notes", "--branches"];
        if tem_head(dir) {
            args.push("HEAD");
        }
        args.extend(["--not", "--remotes"]);
        ler(dir, &args).unwrap_or_default().lines().map(str::to_string).collect()
    } else {
        HashSet::new()
    };

    let mut commits: Vec<Commit> = saida
        .lines()
        .filter_map(|linha| {
            let mut p = linha.splitn(7, '\u{1f}');
            let hash = p.next().filter(|h| hexadecimal(h))?.to_string();
            Some(Commit {
                pais: p.next()?.split_whitespace().map(str::to_string).collect(),
                autor: p.next()?.to_string(),
                data: p.next()?.parse().unwrap_or(0),
                registrado: p.next()?.parse().unwrap_or(0),
                refs: referencias(p.next()?),
                titulo: p.next()?.to_string(),
                sem_push: sem_push.contains(&hash),
                coluna: 0,
                tracos: vec![],
                hash,
            })
        })
        .collect();
    let colunas = desenhar(&mut commits);

    let mut args = vec!["rev-list", "--count"];
    args.extend(pontas.iter().map(String::as_str));
    args.push("--");
    let total = ler(dir, &args)?.trim().parse().unwrap_or(commits.len() as u64);
    Ok(Historico { commits, total, colunas })
}

/// O caminho completo de um arquivo do repositório. Recusa o que sai da pasta, inclusive por link simbólico.
pub fn arquivo_do_repo(raiz: &Path, caminho: &str) -> Resultado<PathBuf> {
    let relativo = Path::new(caminho);
    if caminho.is_empty() || !relativo.components().all(|c| matches!(c, Component::Normal(_))) {
        return Err(msg("Esse caminho sai da pasta do projeto."));
    }
    let inteiro = raiz.join(relativo);
    let real = inteiro.canonicalize().map_err(|_| msg("Esse arquivo não existe mais na pasta."))?;
    if !real.starts_with(raiz.canonicalize().map_err(|e| msg(e.to_string()))?) {
        return Err(msg("Esse caminho sai da pasta do projeto."));
    }
    Ok(inteiro)
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct Passagem {
    pub hash: String,
    pub data: i64,
    pub autor: String,
    pub titulo: String,
}

/// Os commits da branch atual que mexeram em um arquivo, do mais novo ao mais antigo (até 200).
pub fn de_arquivo(dir: &Path, caminho: &str) -> Resultado<Vec<Passagem>> {
    if !tem_head(dir) {
        return Ok(vec![]);
    }
    let saida = ler(
        dir,
        &[
            "--literal-pathspecs", "log", "--follow", "-200", "--no-show-signature", "--no-notes", "--no-ext-diff",
            "--no-textconv", "--format=%H%x1f%at%x1f%an%x1f%s", "HEAD", "--", caminho,
        ],
    )?;
    Ok(saida
        .lines()
        .filter_map(|l| {
            let mut p = l.splitn(4, '\u{1f}');
            Some(Passagem { hash: p.next()?.into(), data: p.next()?.parse().ok()?, autor: p.next()?.into(), titulo: p.next()?.into() })
        })
        .collect())
}

/// Commits alcançáveis: (hash, data do autor, título).
pub fn todos(dir: &Path) -> Resultado<Vec<(String, i64, String)>> {
    let Some(pontas) = pontas(dir, None)? else { return Ok(vec![]) };
    let mut args = vec!["log", "--no-show-signature", "--no-notes", "--format=%H%x1f%at%x1f%s"];
    args.extend(pontas.iter().map(String::as_str));
    args.push("--");
    Ok(ler(dir, &args)?
        .lines()
        .filter_map(|l| {
            let mut p = l.splitn(3, '\u{1f}');
            Some((p.next()?.to_string(), p.next()?.parse().ok()?, p.next()?.to_string()))
        })
        .collect())
}

/// Hashes gravados a partir de `desde` (segundos).
pub fn desde(dir: &Path, desde: i64) -> Resultado<Vec<String>> {
    let Some(pontas) = pontas(dir, None)? else { return Ok(vec![]) };
    let corte = format!("--since-as-filter=@{desde}");
    let mut args = vec!["rev-list", corte.as_str()];
    args.extend(pontas.iter().map(String::as_str));
    args.push("--");
    Ok(ler(dir, &args)?.lines().map(str::to_string).collect())
}

/// Um commit só: (hash completo, data do autor, título).
pub fn resumo(dir: &Path, hash: &str) -> Resultado<(String, i64, String)> {
    let hash = resolver(dir, hash)?;
    let saida = ler(dir, &["log", "-1", "--no-show-signature", "--no-notes", "--format=%at%x1f%s", &hash, "--"])?;
    let (data, titulo) = saida.trim_end().split_once('\u{1f}').ok_or_else(|| msg("Commit ilegível."))?;
    Ok((hash, data.parse().unwrap_or(0), titulo.to_string()))
}

/// Em um merge compara com o primeiro pai; no commit inicial, com o vazio.
fn comparar<'a>(args: &mut Vec<&'a str>, pais: &'a [String], hash: &'a str) {
    if let Some(pai) = pais.first() {
        args.push(pai);
    }
    args.push(hash);
}

fn pais_de(dir: &Path, hash: &str) -> Resultado<Vec<String>> {
    Ok(ler(dir, &["log", "-1", "--no-show-signature", "--format=%P", hash, "--"])?
        .split_whitespace()
        .map(str::to_string)
        .collect())
}

fn arquivos(saida: &str) -> Vec<Arquivo> {
    let mut lista: Vec<Arquivo> = Vec::new();
    let mut partes = saida.split('\0').filter(|p| !p.is_empty());
    let mut numeros = 0;
    while let Some(parte) = partes.next() {
        if let Some(cabecalho) = parte.strip_prefix(':') {
            // ":modo_antigo modo_novo sha sha S" seguido do(s) caminho(s).
            let campos: Vec<&str> = cabecalho.split(' ').collect();
            let situacao = campos.get(4).and_then(|s| s.chars().next()).unwrap_or('M');
            let primeiro = partes.next().unwrap_or("").to_string();
            let (antigo, caminho) = if situacao == 'R' || situacao == 'C' {
                (Some(primeiro), partes.next().unwrap_or("").to_string())
            } else {
                (None, primeiro)
            };
            let submodulo = campos.first() == Some(&"160000") || campos.get(1) == Some(&"160000");
            lista.push(Arquivo { caminho, antigo, situacao: situacao.to_string(), mais: None, menos: None, submodulo });
        } else {
            // "mais\tmenos\tcaminho"; nos renomeados o caminho vem depois, em duas partes.
            let mut campos = parte.splitn(3, '\t');
            let mais = campos.next().and_then(|v| v.parse().ok());
            let menos = campos.next().and_then(|v| v.parse().ok());
            if campos.next() == Some("") {
                partes.next();
                partes.next();
            }
            if let Some(a) = lista.get_mut(numeros) {
                a.mais = mais;
                a.menos = menos;
            }
            numeros += 1;
        }
    }
    lista
}

pub fn detalhe(dir: &Path, hash: &str) -> Resultado<Detalhe> {
    let hash = resolver(dir, hash)?;
    let saida = ler(
        dir,
        &["log", "-1", "--no-show-signature", "--no-notes", "--format=%P%x1f%an%x1f%at%x1f%ct%x1f%s%x1f%B", &hash, "--"],
    )?;
    let mut p = saida.splitn(6, '\u{1f}');
    let mut proximo = || p.next().ok_or_else(|| msg("Commit ilegível."));
    let pais: Vec<String> = proximo()?.split_whitespace().map(str::to_string).collect();
    let autor = proximo()?.to_string();
    let data = proximo()?.parse().unwrap_or(0);
    let registrado = proximo()?.parse().unwrap_or(0);
    let titulo = proximo()?.to_string();
    let mensagem = proximo()?.trim_end().to_string();

    let mut args = vec!["diff-tree", "-r", "-M", "--root", "--no-commit-id", "-z", "--raw", "--numstat"];
    comparar(&mut args, &pais, &hash);
    args.push("--");
    let arquivos = arquivos(&ler(dir, &args)?);
    Ok(Detalhe { hash, pais, autor, data, registrado, titulo, mensagem, arquivos })
}

fn inicio(faixa: &str) -> u32 {
    faixa.trim_start_matches(['-', '+']).split(',').next().and_then(|n| n.parse().ok()).unwrap_or(0)
}

pub(crate) fn blocos(saida: &str) -> (bool, Vec<Bloco>, usize) {
    let mut blocos: Vec<Bloco> = Vec::new();
    let (mut antes, mut depois, mut total) = (0, 0, 0);
    let mut binario = false;
    for linha in saida.lines() {
        if linha.starts_with("@@ ") {
            let mut p = linha.split(' ').skip(1);
            antes = inicio(p.next().unwrap_or(""));
            depois = inicio(p.next().unwrap_or(""));
            blocos.push(Bloco { cabecalho: linha.to_string(), linhas: vec![] });
            continue;
        }
        let Some(bloco) = blocos.last_mut() else {
            binario |= linha.starts_with("Binary files ") || linha.starts_with("GIT binary patch");
            continue;
        };
        let Some(tipo) = linha.chars().next().filter(|c| matches!(c, ' ' | '+' | '-')) else {
            continue; // "\ No newline at end of file"
        };
        let mut texto: String = linha[1..].chars().take(LIMITE_COLUNAS_TEXTO).collect();
        if texto.len() < linha.len() - 1 {
            texto.push('…');
        }
        let numero_antes = (tipo != '+').then(|| {
            antes += 1;
            antes - 1
        });
        let numero_depois = (tipo != '-').then(|| {
            depois += 1;
            depois - 1
        });
        total += 1;
        if total <= LIMITE_ABSOLUTO {
            bloco.linhas.push(Linha { tipo, antes: numero_antes, depois: numero_depois, texto });
        }
    }
    (binario, blocos, total)
}

/// Diff de um arquivo dentro de um commit.
pub fn diff(dir: &Path, hash: &str, caminho: &str, antigo: Option<&str>, completo: bool) -> Resultado<DiffArquivo> {
    let hash = resolver(dir, hash)?;
    let pais = pais_de(dir, &hash)?;
    // Caminhos literais: um nome como ":(glob)*" não vira padrão de busca.
    let mut args = vec![
        "--literal-pathspecs",
        "diff-tree",
        "-r",
        "-M",
        "--root",
        "--no-commit-id",
        "-p",
        "-U3",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--src-prefix=a/",
        "--dst-prefix=b/",
    ];
    comparar(&mut args, &pais, &hash);
    args.push("--");
    args.push(caminho);
    if let Some(a) = antigo {
        args.push(a);
    }
    let (binario, blocos, total_linhas) = blocos(&ler(dir, &args)?);
    let cortado = !completo && total_linhas > LIMITE_LINHAS;
    Ok(DiffArquivo { binario, blocos: if cortado { vec![] } else { blocos }, total_linhas, cortado })
}
