//! Branches, merge, rebase, stash e tags. Tudo só roda quando a pessoa clica.
//!
//! Nada aqui usa `--force`, `reset --hard`, `checkout --force`, `branch -D` ou `clean`. Antes de merge, rebase,
//! cherry-pick e revert o ponto anterior fica em `refs/buturegit/antes/<branch>` (só local), e desfazer volta a
//! ele com `reset --keep`, que recusa se for apagar algo não commitado. A branch das notas nunca entra.
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::erro::msg;
use crate::{cofre, git, historico, remoto, Resultado};

/// Ganchos podem rodar testes.
const LIMITE: Duration = Duration::from_secs(600);
const LIMITE_LISTA: usize = 200;

// ---- execução ----

/// Comando que grava. Os editores ficam calados e a configuração da pessoa não muda o que foi pedido.
fn rodar_com(dir: &Path, args: &[&str], editor_de_passos: Option<&str>) -> Resultado<String> {
    let mut comando = git::comando(dir);
    comando
        .args(["-c", "merge.ff=true", "-c", "rebase.autostash=false", "-c", "rebase.autosquash=false", "-c", "rebase.updateRefs=false"])
        .args(args)
        .env("GIT_EDITOR", "true");
    if let Some(editor) = editor_de_passos {
        comando.env("GIT_SEQUENCE_EDITOR", editor);
    }
    remoto::esperar(comando, None, LIMITE)
}

fn rodar(dir: &Path, args: &[&str]) -> Resultado<String> {
    rodar_com(dir, args, None)
}

fn ler(dir: &Path, args: &[&str]) -> Resultado<String> {
    git::ler_saida(dir, args).map_err(msg)
}

fn git_dir(dir: &Path) -> Resultado<PathBuf> {
    Ok(PathBuf::from(ler(dir, &["rev-parse", "--absolute-git-dir"])?))
}

fn atual(dir: &Path) -> Option<String> {
    git::ler_saida(dir, &["symbolic-ref", "--quiet", "--short", "HEAD"]).ok()
}

fn hash_de(dir: &Path, referencia: &str) -> Option<String> {
    git::ler_saida(dir, &["rev-parse", "--verify", "--quiet", &format!("{referencia}^{{commit}}")]).ok()
}

fn e_das_notas(nome: &str) -> bool {
    nome == cofre::BRANCH || nome.ends_with(&format!("/{}", cofre::BRANCH))
}

/// Na branch das notas nada aqui roda.
fn exigir_atual(dir: &Path) -> Resultado<String> {
    let nome = atual(dir).ok_or_else(|| msg("Nenhuma branch ativa."))?;
    if e_das_notas(&nome) {
        return Err(msg("Esta é a branch das notas do ButureGit."));
    }
    Ok(nome)
}

fn existe(dir: &Path, referencia: &str) -> bool {
    git::ler_saida(dir, &["show-ref", "--verify", "--quiet", referencia]).is_ok()
}

fn local(dir: &Path, nome: &str) -> Resultado<()> {
    if e_das_notas(nome) {
        return Err(msg("A branch das notas do ButureGit não entra nessas operações."));
    }
    if !existe(dir, &format!("refs/heads/{nome}")) {
        return Err(msg(format!("A branch {nome} não existe mais. Atualize a lista.")));
    }
    Ok(())
}

/// Uma branch local ou do remoto, para juntar ou servir de base. Devolve o nome completo.
fn origem(dir: &Path, nome: &str) -> Resultado<String> {
    if e_das_notas(nome) {
        return Err(msg("A branch das notas do ButureGit não entra nessas operações."));
    }
    ["refs/heads/", "refs/remotes/"]
        .iter()
        .map(|p| format!("{p}{nome}"))
        .find(|r| existe(dir, r))
        .ok_or_else(|| msg(format!("A branch {nome} não existe mais. Atualize a lista.")))
}

fn nome_novo(dir: &Path, nome: &str, pasta: &str) -> Resultado<()> {
    let referencia = format!("refs/{pasta}/{nome}");
    if nome.starts_with('-') || e_das_notas(nome) || git::ler_saida(dir, &["check-ref-format", &referencia]).is_err() {
        return Err(msg(format!("\"{nome}\" não serve como nome. Evite espaços e os sinais ~ ^ : ? * [.")));
    }
    if existe(dir, &referencia) {
        return Err(msg(format!("Já existe {nome}.")));
    }
    Ok(())
}

// ---- leitura ----

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Ramo {
    pub nome: String,
    pub ultimo_commit: i64,
    pub upstream: Option<String>,
    pub situacao: String,
    /// Commits em relação à branch principal.
    pub a_frente: u32,
    pub atras: u32,
    /// Tudo dela já está na branch atual.
    pub juntada: bool,
    /// Aberta em outra pasta (worktree): não dá para trocar para ela aqui.
    pub outra_pasta: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RamoRemoto {
    pub nome: String,
    pub ultimo_commit: i64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Guardado {
    pub hash: String,
    pub quando: i64,
    pub titulo: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Etiqueta {
    pub nome: String,
    pub hash: String,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Operacao {
    /// merge, rebase, cherry-pick, revert ou stash.
    pub tipo: String,
    pub conflitos: Vec<String>,
    /// De quem é a versão "nossa" e a "deles" do git, com nomes que a pessoa reconhece.
    pub nossa: String,
    pub deles: String,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Ramos {
    pub atual: Option<String>,
    pub principal: Option<String>,
    pub locais: Vec<Ramo>,
    pub remotas: Vec<RamoRemoto>,
    pub guardados: Vec<Guardado>,
    pub etiquetas: Vec<Etiqueta>,
    pub operacao: Option<Operacao>,
    /// A última operação desta branch ainda pode ser desfeita.
    pub desfazer: Option<String>,
}

fn principal(dir: &Path) -> Option<String> {
    let do_remoto = git::ler_saida(dir, &["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]).ok();
    do_remoto
        .and_then(|r| r.strip_prefix("origin/").map(str::to_string))
        .into_iter()
        .chain(["main".to_string(), "master".to_string()])
        .find(|n| existe(dir, &format!("refs/heads/{n}")))
}

fn nao_juntados(dir: &Path) -> Vec<String> {
    git::ler_saida(dir, &["diff", "--name-only", "--diff-filter=U", "-z"])
        .map(|s| s.split('\0').filter(|p| !p.is_empty()).map(str::to_string).collect())
        .unwrap_or_default()
}

fn primeira_linha(caminho: &Path) -> Option<String> {
    std::fs::read_to_string(caminho).ok().and_then(|t| t.lines().next().map(str::to_string))
}

fn nome_do_commit(dir: &Path, referencia: &str) -> String {
    git::ler_saida(dir, &["log", "-1", "--no-show-signature", "--format=%h %s", referencia]).unwrap_or_default()
}

fn nome_de_ponta(dir: &Path, hash: &str) -> String {
    git::ler_saida(dir, &["for-each-ref", "--points-at", hash, "--format=%(refname:short)", "refs/heads", "refs/remotes"])
        .ok()
        .and_then(|s| s.lines().find(|n| !e_das_notas(n)).map(str::to_string))
        .unwrap_or_else(|| nome_do_commit(dir, hash))
}

pub fn operacao(dir: &Path) -> Option<Operacao> {
    let base = git_dir(dir).ok()?;
    let conflitos = nao_juntados(dir);
    let aqui = atual(dir).unwrap_or_default();
    let montar = |tipo: &str, nossa: String, deles: String| Some(Operacao { tipo: tipo.into(), conflitos: conflitos.clone(), nossa, deles });
    if let Some(rebase) = ["rebase-merge", "rebase-apply"].iter().map(|p| base.join(p)).find(|p| p.is_dir()) {
        // No rebase o git inverte: "ours" é o destino e "theirs" é o commit da pessoa.
        let destino = primeira_linha(&rebase.join("onto")).map(|h| nome_de_ponta(dir, &h)).unwrap_or_default();
        let meu = primeira_linha(&rebase.join("head-name")).map(|n| n.trim_start_matches("refs/heads/").to_string()).unwrap_or_default();
        return montar("rebase", destino, meu);
    }
    for (arquivo, tipo) in [("MERGE_HEAD", "merge"), ("CHERRY_PICK_HEAD", "cherry-pick"), ("REVERT_HEAD", "revert")] {
        if let Some(hash) = primeira_linha(&base.join(arquivo)) {
            let deles = if tipo == "merge" { nome_de_ponta(dir, &hash) } else { nome_do_commit(dir, &hash) };
            return montar(tipo, aqui, deles);
        }
    }
    // Restaurar o que estava guardado pode conflitar sem deixar operação aberta.
    if !conflitos.is_empty() {
        return montar("stash", aqui, "stash".into());
    }
    None
}

pub fn guardados(dir: &Path) -> Vec<Guardado> {
    let Ok(lista) = git::ler_saida(dir, &["stash", "list", "--no-show-signature", "--format=%H%x09%ct%x09%gs"]) else { return vec![] };
    lista
        .lines()
        .filter_map(|l| {
            let mut p = l.splitn(3, '\t');
            Some(Guardado { hash: p.next()?.to_string(), quando: p.next()?.parse().ok()?, titulo: p.next()?.to_string() })
        })
        .collect()
}

pub fn listar(dir: &Path) -> Resultado<Ramos> {
    let atual = atual(dir);
    let principal = principal(dir);
    let formato = "--format=%(refname:short)%09%(committerdate:unix)%09%(upstream:short)%09%(upstream:track,nobracket)%09%(worktreepath)";
    let aqui = ler(dir, &["rev-parse", "--show-toplevel"]).unwrap_or_default();
    let juntadas: Vec<String> = git::ler_saida(dir, &["for-each-ref", "--merged=HEAD", "--format=%(refname:short)", "refs/heads"])
        .map(|s| s.lines().map(str::to_string).collect())
        .unwrap_or_default();
    let mut locais = Vec::new();
    for linha in ler(dir, &["for-each-ref", "--sort=-committerdate", formato, "refs/heads"])?.lines() {
        let mut p = linha.split('\t');
        let nome = p.next().unwrap_or("").to_string();
        if nome.is_empty() || e_das_notas(&nome) {
            continue;
        }
        let ultimo_commit = p.next().and_then(|v| v.parse().ok()).unwrap_or(0);
        let upstream = p.next().filter(|v| !v.is_empty()).map(str::to_string);
        let situacao = p.next().unwrap_or("").to_string();
        let pasta = p.next().unwrap_or("");
        let mut distancia = (0, 0);
        if let Some(base) = principal.as_deref().filter(|b| *b != nome) {
            let faixa = format!("refs/heads/{base}...refs/heads/{nome}");
            if let Ok(saida) = git::ler_saida(dir, &["rev-list", "--left-right", "--count", &faixa]) {
                let mut n = saida.split_whitespace().map(|v| v.parse().unwrap_or(0));
                distancia = (n.next().unwrap_or(0), n.next().unwrap_or(0));
            }
        }
        locais.push(Ramo {
            juntada: juntadas.contains(&nome),
            outra_pasta: (!pasta.is_empty() && Path::new(pasta) != Path::new(&aqui)).then(|| pasta.to_string()),
            nome,
            ultimo_commit,
            upstream,
            situacao,
            atras: distancia.0,
            a_frente: distancia.1,
        });
    }
    let remotos: Vec<String> = git::ler_saida(dir, &["remote"]).map(|s| s.lines().map(str::to_string).collect()).unwrap_or_default();
    let remotas = git::ler_saida(dir, &["for-each-ref", "--sort=-committerdate", "--format=%(refname:short)%09%(committerdate:unix)%09%(symref)", "refs/remotes"])
        .unwrap_or_default()
        .lines()
        .filter_map(|l| {
            let mut p = l.split('\t');
            let (nome, quando, simbolica) = (p.next()?, p.next()?, p.next().unwrap_or(""));
            let curto = remotos.iter().find_map(|r| nome.strip_prefix(&format!("{r}/")))?;
            // Só as que ainda não têm uma local com o mesmo nome.
            let nova = simbolica.is_empty() && !e_das_notas(nome) && !locais.iter().any(|b| b.nome == curto);
            nova.then(|| RamoRemoto { nome: nome.to_string(), ultimo_commit: quando.parse().unwrap_or(0) })
        })
        .take(LIMITE_LISTA)
        .collect();
    let etiquetas = git::ler_saida(dir, &["for-each-ref", "--sort=-creatordate", "--format=%(refname:short)%09%(objectname:short)%09%(*objectname:short)", "refs/tags"])
        .unwrap_or_default()
        .lines()
        .filter_map(|l| {
            let mut p = l.split('\t');
            let (nome, objeto, apontado) = (p.next()?, p.next()?, p.next().unwrap_or(""));
            Some(Etiqueta { nome: nome.to_string(), hash: if apontado.is_empty() { objeto } else { apontado }.to_string() })
        })
        .take(LIMITE_LISTA)
        .collect();
    let desfazer = atual.as_deref().and_then(|n| desfazivel(dir, n));
    Ok(Ramos { principal, locais, remotas, guardados: guardados(dir), etiquetas, operacao: operacao(dir), desfazer, atual })
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Passavel {
    pub hash: String,
    pub titulo: String,
    pub autor: String,
    /// Já está em algum remoto.
    pub enviado: bool,
    pub juncao: bool,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Previa {
    /// Commits que entram (merge) ou que mudam de lugar (rebase e organizar), do mais novo ao mais antigo.
    pub commits: Vec<Passavel>,
    pub arquivos: Vec<String>,
    /// `None` quando o git instalado não sabe prever.
    pub conflitos: Option<Vec<String>>,
}

fn commits_da_faixa(dir: &Path, faixa: &[&str]) -> Resultado<Vec<Passavel>> {
    let mut fora = vec!["rev-list"];
    fora.extend(faixa);
    fora.extend(["--not", "--remotes"]);
    let locais: Vec<String> = ler(dir, &fora)?.lines().map(str::to_string).collect();
    let mut args = vec!["log", "--no-show-signature", "--topo-order", "--max-count=200", "--format=%H%x09%P%x09%an%x09%s"];
    args.extend(faixa);
    args.push("--");
    Ok(ler(dir, &args)?
        .lines()
        .filter_map(|l| {
            let mut p = l.splitn(4, '\t');
            let (hash, pais, autor) = (p.next()?, p.next()?, p.next()?);
            Some(Passavel {
                hash: hash.to_string(),
                titulo: p.next().unwrap_or("").to_string(),
                autor: autor.to_string(),
                enviado: !locais.iter().any(|h| h == hash),
                juncao: pais.contains(' '),
            })
        })
        .collect())
}

/// O que um merge de `nome` traria, sem tocar em nada.
pub fn previa_merge(dir: &Path, nome: &str) -> Resultado<Previa> {
    let alvo = origem(dir, nome)?;
    let commits = commits_da_faixa(dir, &[&format!("HEAD..{alvo}")])?;
    let arquivos = ler(dir, &["diff", "--no-ext-diff", "--no-textconv", "--name-only", &format!("HEAD...{alvo}")])
        .map(|s| s.lines().take(LIMITE_LISTA).map(str::to_string).collect())
        .unwrap_or_default();
    // Só escreve objetos soltos: não mexe em refs, índice nem arquivos.
    let saida = git::comando(dir).args(["merge-tree", "--write-tree", "--name-only", "--no-messages", "HEAD", &alvo]).output()?;
    let conflitos = match saida.status.code() {
        Some(0) => Some(vec![]),
        Some(1) => Some(String::from_utf8_lossy(&saida.stdout).lines().skip(1).filter(|l| !l.is_empty()).map(str::to_string).collect()),
        _ => None,
    };
    Ok(Previa { commits, arquivos, conflitos })
}

/// Commits da branch atual que um rebase sobre `base` levaria. Sem `base`, os que ainda não foram enviados.
pub fn previa_rebase(dir: &Path, base: Option<&str>) -> Resultado<Previa> {
    exigir_atual(dir)?;
    let commits = match base {
        Some(b) => commits_da_faixa(dir, &[&format!("{}..HEAD", origem(dir, b)?)])?,
        None => commits_da_faixa(dir, &["HEAD", "--not", "--remotes"])?,
    };
    Ok(Previa { commits, arquivos: vec![], conflitos: None })
}

// ---- proteções ----

fn alterados(dir: &Path) -> Resultado<Vec<String>> {
    let saida = ler(dir, &["status", "--porcelain", "--untracked-files=no", "-z"])?;
    let mut partes = saida.split('\0').filter(|p| !p.is_empty());
    let mut lista = Vec::new();
    while let Some(p) = partes.next() {
        let (estado, caminho) = p.split_at(p.len().min(3));
        // Renomeado vem com o nome antigo no campo seguinte.
        if estado.starts_with('R') || estado.starts_with('C') {
            partes.next();
        }
        lista.push(caminho.to_string());
    }
    Ok(lista)
}

fn sem_operacao(dir: &Path) -> Resultado<()> {
    if operacao(dir).is_some() {
        return Err(msg("Termine ou cancele a operação em andamento antes."));
    }
    Ok(())
}

fn limpo(dir: &Path) -> Resultado<()> {
    sem_operacao(dir)?;
    if !alterados(dir)?.is_empty() {
        return Err(msg("Há alterações sem commit. Faça o commit ou use \"Guardar alterações\" antes."));
    }
    Ok(())
}

fn antes_de(branch: &str) -> String {
    format!("refs/buturegit/antes/{branch}")
}

fn depois_de(branch: &str) -> String {
    format!("refs/buturegit/depois/{branch}")
}

fn guardar_ponto(dir: &Path, branch: &str) -> Resultado<()> {
    let _ = rodar(dir, &["update-ref", "-d", &depois_de(branch)]);
    rodar(dir, &["update-ref", &antes_de(branch), "HEAD"])?;
    Ok(())
}

/// Depois que a operação termina, anota onde a branch ficou.
fn fechar_ponto(dir: &Path) -> Resultado<()> {
    if operacao(dir).is_some() {
        return Ok(());
    }
    if let Some(branch) = atual(dir)
        && existe(dir, &antes_de(&branch))
        && !existe(dir, &depois_de(&branch))
        && hash_de(dir, "HEAD") != hash_de(dir, &antes_de(&branch))
    {
        rodar(dir, &["update-ref", &depois_de(&branch), "HEAD"])?;
    }
    Ok(())
}

/// Para onde o desfazer voltaria, se a branch não mudou desde a operação.
fn desfazivel(dir: &Path, branch: &str) -> Option<String> {
    let depois = hash_de(dir, &depois_de(branch))?;
    if hash_de(dir, &format!("refs/heads/{branch}"))? != depois || operacao(dir).is_some() {
        return None;
    }
    let antes = hash_de(dir, &antes_de(branch))?;
    Some(nome_do_commit(dir, &antes))
}

// ---- ações ----

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Lado {
    Nossa,
    Deles,
    Marcar,
}

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum AcaoPasso {
    Manter,
    Juntar,
    Tirar,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Passo {
    pub hash: String,
    pub acao: AcaoPasso,
    /// Nova mensagem do commit (ou do grupo que termina nele).
    pub mensagem: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "tipo", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Acao {
    Trocar { branch: String, guardar: bool },
    Criar { nome: String, de: Option<String>, trocar: bool },
    Trazer { remota: String },
    Renomear { branch: String, nome: String },
    Excluir { branch: String },
    Juntar { branch: String, unico: bool },
    Rebase { base: String, a_partir: Option<String> },
    Organizar { passos: Vec<Passo> },
    Copiar { hashes: Vec<String> },
    Reverter { hash: String },
    Continuar,
    Cancelar,
    Resolver { caminho: String, lado: Lado },
    Desfazer,
    Guardar { mensagem: String },
    Restaurar { hash: String },
    Etiquetar { hash: String, nome: String },
    ExcluirEtiqueta { nome: String },
    EnviarEtiqueta { nome: String },
}

pub fn operar(dir: &Path, acao: &Acao) -> Resultado<String> {
    let feito = |_: String| "Pronto.".to_string();
    match acao {
        Acao::Trocar { branch, guardar } => trocar(dir, branch, *guardar),
        Acao::Criar { nome, de, trocar } => criar(dir, nome, de.as_deref(), *trocar),
        Acao::Trazer { remota } => {
            sem_operacao(dir)?;
            let alvo = origem(dir, remota)?;
            if !alvo.starts_with("refs/remotes/") {
                return Err(msg("Essa branch já está neste computador."));
            }
            rodar(dir, &["switch", "--track", remota]).map(feito)
        }
        Acao::Renomear { branch, nome } => {
            local(dir, branch)?;
            nome_novo(dir, nome, "heads")?;
            rodar(dir, &["branch", "-m", branch, nome]).map(feito)
        }
        Acao::Excluir { branch } => {
            local(dir, branch)?;
            // `-d` recusa se houver commit que não está em outro lugar.
            rodar(dir, &["branch", "-d", branch]).map(feito).map_err(|e| {
                if e.to_string().contains("not fully merged") {
                    msg(format!("{branch} tem commits que não estão em outra branch. Junte antes de excluir."))
                } else {
                    e
                }
            })
        }
        Acao::Juntar { branch, unico } => juntar(dir, branch, *unico),
        Acao::Rebase { base, a_partir } => rebase(dir, base, a_partir.as_deref()),
        Acao::Organizar { passos } => organizar(dir, passos),
        Acao::Copiar { hashes } => copiar(dir, hashes),
        Acao::Reverter { hash } => reverter(dir, hash),
        Acao::Continuar => continuar(dir),
        Acao::Cancelar => cancelar(dir),
        Acao::Resolver { caminho, lado } => resolver(dir, caminho, *lado),
        Acao::Desfazer => desfazer(dir),
        Acao::Guardar { mensagem } => guardar(dir, mensagem),
        Acao::Restaurar { hash } => restaurar(dir, hash),
        Acao::Etiquetar { hash, nome } => {
            nome_novo(dir, nome, "tags")?;
            let hash = historico::resolver(dir, hash)?;
            rodar(dir, &["tag", nome, &hash]).map(feito)
        }
        Acao::ExcluirEtiqueta { nome } => {
            if !existe(dir, &format!("refs/tags/{nome}")) {
                return Err(msg("Essa tag não existe mais."));
            }
            rodar(dir, &["tag", "-d", nome]).map(feito)
        }
        Acao::EnviarEtiqueta { nome } => {
            if nome.starts_with('-') || !existe(dir, &format!("refs/tags/{nome}")) {
                return Err(msg("Essa tag não existe mais."));
            }
            let (remoto, _) = git::remoto_principal(dir).ok_or_else(|| msg("Este repositório não tem remoto."))?;
            rodar(dir, &["push", &remoto, &format!("refs/tags/{nome}:refs/tags/{nome}")]).map(feito)
        }
    }
}

fn empilhar(dir: &Path, mensagem: &str) -> Resultado<bool> {
    let antes = guardados(dir).len();
    rodar(dir, &["stash", "push", "--include-untracked", "-m", mensagem])?;
    Ok(guardados(dir).len() > antes)
}

fn guardar(dir: &Path, mensagem: &str) -> Resultado<String> {
    let branch = exigir_atual(dir)?;
    sem_operacao(dir)?;
    let mensagem = mensagem.trim();
    let mensagem = if mensagem.is_empty() { format!("ButureGit: {branch}") } else { mensagem.to_string() };
    if !empilhar(dir, &mensagem)? {
        return Err(msg("Não há alterações para guardar."));
    }
    Ok("Pronto.".into())
}

fn restaurar(dir: &Path, hash: &str) -> Resultado<String> {
    exigir_atual(dir)?;
    sem_operacao(dir)?;
    let posicao = guardados(dir).iter().position(|g| g.hash == hash).ok_or_else(|| msg("Isso já foi restaurado. Atualize a lista."))?;
    // `pop` só apaga o guardado se aplicar sem conflito.
    match rodar(dir, &["stash", "pop", &format!("stash@{{{posicao}}}")]) {
        Ok(_) => Ok("Pronto.".into()),
        Err(_) if !nao_juntados(dir).is_empty() => Ok("Voltou com conflitos. Resolva os arquivos; o guardado continua na lista.".into()),
        Err(e) => Err(e),
    }
}

fn trocar(dir: &Path, branch: &str, guardar: bool) -> Resultado<String> {
    local(dir, branch)?;
    sem_operacao(dir)?;
    let de = atual(dir).unwrap_or_default();
    let guardou = guardar && empilhar(dir, &format!("ButureGit: ao sair de {de}"))?;
    match rodar(dir, &["switch", "--no-guess", branch]) {
        Ok(_) if guardou => Ok(format!("Agora em {branch}. As alterações de {de} ficaram guardadas.")),
        Ok(_) => Ok(format!("Agora em {branch}.")),
        Err(e) => {
            // Não trocou: devolve o que foi guardado.
            if guardou {
                let _ = rodar(dir, &["stash", "pop", "--index"]);
            }
            let texto = e.to_string();
            if texto.contains("would be overwritten") {
                return Err(msg("O git não trocou porque há alterações que seriam sobrescritas. Faça o commit ou guarde-as ao trocar."));
            }
            Err(e)
        }
    }
}

fn criar(dir: &Path, nome: &str, de: Option<&str>, trocar: bool) -> Resultado<String> {
    sem_operacao(dir)?;
    nome_novo(dir, nome, "heads")?;
    let base = match de {
        None => "HEAD".to_string(),
        Some(d) => match origem(dir, d) {
            Ok(r) => r,
            Err(e) => historico::resolver(dir, d).map_err(|_| e)?,
        },
    };
    if trocar {
        rodar(dir, &["switch", "--no-track", "-c", nome, &base])?;
        Ok(format!("Agora em {nome}."))
    } else {
        rodar(dir, &["branch", "--no-track", nome, &base])?;
        Ok("Pronto.".into())
    }
}

/// Conflito não é falha: a operação fica aberta, e a tela mostra o que resolver.
fn ou_conflito(dir: &Path, resultado: Resultado<String>) -> Resultado<String> {
    match resultado {
        Ok(_) => {
            fechar_ponto(dir)?;
            Ok("Pronto.".into())
        }
        Err(_) if operacao(dir).is_some() => Ok("Parou em um conflito. Resolva os arquivos e continue.".into()),
        Err(e) => Err(e),
    }
}

fn juntar(dir: &Path, nome: &str, unico: bool) -> Resultado<String> {
    let aqui = exigir_atual(dir)?;
    limpo(dir)?;
    let alvo = origem(dir, nome)?;
    if unico {
        // O squash não deixa uma operação para continuar; só entra se for limpo.
        if previa_merge(dir, nome)?.conflitos.is_some_and(|c| !c.is_empty()) {
            return Err(msg("Há conflitos previstos. Use o merge normal para resolvê-los."));
        }
        guardar_ponto(dir, &aqui)?;
        if let Err(e) = rodar(dir, &["merge", "--squash", &alvo]) {
            let _ = rodar(dir, &["reset", "--merge"]);
            return Err(e);
        }
        if alterados(dir)?.is_empty() {
            return Ok("Não havia nada novo para juntar.".into());
        }
        let commit = rodar(dir, &["commit", "--quiet", "-m", &format!("Junta {nome}")]);
        if commit.is_err() {
            let _ = rodar(dir, &["reset", "--merge"]);
        }
        return ou_conflito(dir, commit);
    }
    guardar_ponto(dir, &aqui)?;
    let resultado = rodar(dir, &["merge", "--no-edit", &alvo]);
    ou_conflito(dir, resultado)
}

/// Reescrever o que já foi enviado exigiria `push --force`.
fn so_locais(commits: &[Passavel]) -> Resultado<()> {
    if commits.iter().any(|c| c.enviado) {
        return Err(msg("Há commits já enviados ao remoto nesse trecho, e reescrevê-los exigiria um push forçado. Use merge."));
    }
    Ok(())
}

fn rebase(dir: &Path, base: &str, a_partir: Option<&str>) -> Resultado<String> {
    let aqui = exigir_atual(dir)?;
    limpo(dir)?;
    let alvo = origem(dir, base)?;
    let mut levados = commits_da_faixa(dir, &[&format!("{alvo}..HEAD")])?;
    let corte = match a_partir {
        Some(h) => {
            let h = historico::resolver(dir, h)?;
            let posicao = levados.iter().position(|c| c.hash == h).ok_or_else(|| msg("Esse commit não está entre os que mudariam de lugar."))?;
            levados.truncate(posicao + 1);
            Some(format!("{h}^"))
        }
        None => None,
    };
    so_locais(&levados)?;
    guardar_ponto(dir, &aqui)?;
    let resultado = match &corte {
        Some(c) => rodar(dir, &["rebase", "--onto", &alvo, c]),
        None => rodar(dir, &["rebase", &alvo]),
    };
    ou_conflito(dir, resultado)
}

/// Para o `sh` que o git usa (também no Windows).
fn entre_aspas(caminho: &Path) -> String {
    format!("'{}'", caminho.to_string_lossy().replace('\\', "/").replace('\'', "'\\''"))
}

/// Reordena, junta, renomeia ou tira commits ainda não enviados. `passos` vai do mais antigo ao mais novo.
fn organizar(dir: &Path, passos: &[Passo]) -> Resultado<String> {
    let aqui = exigir_atual(dir)?;
    limpo(dir)?;
    let todos = commits_da_faixa(dir, &["HEAD", "--not", "--remotes"])?;
    let pedidos = passos.iter().map(|p| historico::resolver(dir, &p.hash)).collect::<Resultado<Vec<_>>>()?;
    // O trecho tem de ser exatamente o topo da branch: nada some sem estar na lista.
    let trecho = todos.iter().take(pedidos.len()).collect::<Vec<_>>();
    if pedidos.is_empty() || trecho.len() != pedidos.len() || !trecho.iter().all(|c| pedidos.iter().filter(|h| **h == c.hash).count() == 1) {
        return Err(msg("Os commits mudaram desde que a lista foi aberta. Abra de novo."));
    }
    if trecho.iter().any(|c| c.juncao) {
        return Err(msg("Há um merge nesse trecho; organize só os commits depois dele."));
    }
    if passos.iter().all(|p| p.acao == AcaoPasso::Tirar) {
        return Err(msg("Sobrou nenhum commit. Deixe pelo menos um."));
    }
    if passos.iter().find(|p| p.acao != AcaoPasso::Tirar).is_some_and(|p| p.acao == AcaoPasso::Juntar) {
        return Err(msg("O primeiro commit não tem anterior com quem juntar."));
    }
    let mais_antigo = &trecho.last().expect("trecho não vazio").hash;
    let base = hash_de(dir, &format!("{mais_antigo}^"));

    let pasta = git_dir(dir)?.join("buturegit");
    std::fs::create_dir_all(&pasta)?;
    let mut lista = String::new();
    for (i, (passo, hash)) in passos.iter().zip(&pedidos).enumerate() {
        match passo.acao {
            AcaoPasso::Manter => lista += &format!("pick {hash}\n"),
            AcaoPasso::Juntar => lista += &format!("fixup {hash}\n"),
            AcaoPasso::Tirar => lista += &format!("drop {hash}\n"),
        }
        if let Some(texto) = passo.mensagem.as_deref().map(str::trim).filter(|t| !t.is_empty() && passo.acao != AcaoPasso::Tirar) {
            let arquivo = pasta.join(format!("mensagem-{i}.txt"));
            std::fs::write(&arquivo, format!("{texto}\n"))?;
            lista += &format!("exec git commit --amend --allow-empty --cleanup=verbatim --quiet -F {}\n", entre_aspas(&arquivo));
        }
    }
    let todo = pasta.join("passos.txt");
    std::fs::write(&todo, lista)?;
    let editor = format!("cp {}", entre_aspas(&todo));
    guardar_ponto(dir, &aqui)?;
    let resultado = match &base {
        Some(b) => rodar_com(dir, &["rebase", "-i", b], Some(&editor)),
        None => rodar_com(dir, &["rebase", "-i", "--root"], Some(&editor)),
    };
    ou_conflito(dir, resultado)
}

fn copiar(dir: &Path, hashes: &[String]) -> Resultado<String> {
    let aqui = exigir_atual(dir)?;
    limpo(dir)?;
    let mut alvos = hashes.iter().map(|h| historico::resolver(dir, h)).collect::<Resultado<Vec<_>>>()?;
    if alvos.is_empty() {
        return Err(msg("Nenhum commit escolhido."));
    }
    for h in &alvos {
        if hash_de(dir, &format!("{h}^2")).is_some() {
            return Err(msg("Um merge não pode ser copiado. Escolha os commits dele."));
        }
    }
    // Do mais antigo para o mais novo, pela ordem do histórico (datas podem empatar).
    let mut args = vec!["rev-list", "--topo-order", "--reverse"];
    args.extend(alvos.iter().map(String::as_str));
    args.push("^HEAD");
    let ordem: Vec<String> = ler(dir, &args)?.lines().filter(|h| alvos.iter().any(|e| e == h)).map(str::to_string).collect();
    if ordem.len() != alvos.len() {
        return Err(msg("Algum desses commits já está na branch atual."));
    }
    alvos = ordem;
    guardar_ponto(dir, &aqui)?;
    let mut args = vec!["cherry-pick"];
    args.extend(alvos.iter().map(String::as_str));
    let resultado = rodar(dir, &args);
    ou_conflito(dir, resultado)
}

/// Cria um commit que desfaz outro: não reescreve nada, então serve para o que já foi enviado.
fn reverter(dir: &Path, hash: &str) -> Resultado<String> {
    let aqui = exigir_atual(dir)?;
    limpo(dir)?;
    let hash = historico::resolver(dir, hash)?;
    guardar_ponto(dir, &aqui)?;
    let resultado = if hash_de(dir, &format!("{hash}^2")).is_some() {
        rodar(dir, &["revert", "--no-edit", "-m", "1", &hash])
    } else {
        rodar(dir, &["revert", "--no-edit", &hash])
    };
    ou_conflito(dir, resultado)
}

fn comando_da(op: &Operacao) -> &str {
    match op.tipo.as_str() {
        "rebase" => "rebase",
        "cherry-pick" => "cherry-pick",
        "revert" => "revert",
        _ => "merge",
    }
}

fn continuar(dir: &Path) -> Resultado<String> {
    let op = operacao(dir).ok_or_else(|| msg("Não há operação em andamento."))?;
    if !op.conflitos.is_empty() {
        return Err(msg("Ainda há arquivos em conflito."));
    }
    if op.tipo == "stash" {
        return Ok("Pronto.".into());
    }
    let resultado = if op.tipo == "merge" { rodar(dir, &["commit", "--quiet", "--no-edit"]) } else { rodar(dir, &[comando_da(&op), "--continue"]) };
    ou_conflito(dir, resultado)
}

fn cancelar(dir: &Path) -> Resultado<String> {
    let op = operacao(dir).ok_or_else(|| msg("Não há operação em andamento."))?;
    if op.tipo == "stash" {
        rodar(dir, &["reset", "--merge"])?;
        return Ok("Cancelado. O guardado continua na lista.".into());
    }
    rodar(dir, &[comando_da(&op), "--abort"])?;
    Ok("Cancelado: tudo voltou como antes.".into())
}

fn tem_marcas(texto: &[u8]) -> bool {
    texto.split(|b| *b == b'\n').any(|l| l.starts_with(b"<<<<<<< ") || l.starts_with(b">>>>>>> "))
}

fn resolver(dir: &Path, caminho: &str, lado: Lado) -> Resultado<String> {
    if !nao_juntados(dir).iter().any(|c| c == caminho) {
        return Err(msg("Esse arquivo não está em conflito. Atualize a lista."));
    }
    let com = |args: &[&str]| {
        let mut tudo = vec!["--literal-pathspecs"];
        tudo.extend(args);
        tudo.extend(["--", caminho]);
        rodar(dir, &tudo)
    };
    if lado == Lado::Marcar {
        if std::fs::read(dir.join(caminho)).is_ok_and(|t| tem_marcas(&t)) {
            return Err(msg("O arquivo ainda tem as marcas de conflito (<<<<<<< e >>>>>>>)."));
        }
        com(&["add", "--all"])?;
        return Ok("Pronto.".into());
    }
    // 2 é a versão "nossa" no índice e 3 a "deles"; se faltar, aquele lado apagou o arquivo.
    let numero = if lado == Lado::Nossa { " 2\t" } else { " 3\t" };
    let entradas = ler(dir, &["--literal-pathspecs", "ls-files", "-u", "--", caminho])?;
    if entradas.lines().any(|l| l.contains(numero)) {
        com(&["checkout", if lado == Lado::Nossa { "--ours" } else { "--theirs" }])?;
        com(&["add"])?;
    } else {
        com(&["rm", "--quiet", "--force"])?;
    }
    Ok("Pronto.".into())
}

fn desfazer(dir: &Path) -> Resultado<String> {
    let aqui = exigir_atual(dir)?;
    sem_operacao(dir)?;
    if desfazivel(dir, &aqui).is_none() {
        return Err(msg("Não dá mais para desfazer: a branch mudou depois da operação."));
    }
    // `--keep` recusa se for apagar alguma alteração não commitada.
    rodar(dir, &["reset", "--keep", &antes_de(&aqui)])?;
    rodar(dir, &["update-ref", "-d", &depois_de(&aqui)])?;
    Ok("Desfeito.".into())
}
