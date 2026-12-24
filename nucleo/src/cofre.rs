//! ButureGitNotes: as notas de um projeto em uma pasta na raiz do repositório,
//! ligada (git worktree) a uma branch só dela. Nada aqui toca na branch atual,
//! no índice ou nos arquivos do projeto.
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Stdio;

use crate::dados::gravar_atomico;
use crate::erro::msg;
use crate::git;
use crate::Resultado;

pub const PASTA: &str = "ButureGitNotes";
pub const BRANCH: &str = "buturegit-notes";
pub const MARCA: &str = "<!-- ButureGitNotes v1 -->";
const REGRA_OCULTAR: &str = "/ButureGitNotes/";
/// Só isto vai para a branch. Código ou workflows colocados na pasta ficam fora.
pub const PERMITIDOS: [&str; 8] =
    ["README.md", "tarefas", "concluidas", "notas", "anexos", "revisoes.md", "vercel.json", "netlify.toml"];

const README: &str = include_str!("cofre_readme.md");
const README_EN: &str = include_str!("cofre_readme_en.md");
// Impedem a Vercel e a Netlify de gerar uma prévia a cada envio das notas. Valem
// só para esta branch, mesmo que um dia o arquivo vá parar em outra.
const VERCEL: &str = "{\n  \"git\": { \"deploymentEnabled\": { \"buturegit-notes\": false } }\n}\n";
const NETLIFY: &str = "[build]\n  ignore = '[ \"$BRANCH\" = \"buturegit-notes\" ]'\n";

#[derive(Debug, Clone)]
pub struct Identidade {
    pub nome: String,
    pub email: String,
}

/// Git na pasta das notas ou no repositório, sem hooks nem assinatura.
pub(crate) fn comando(dir: &Path, identidade: Option<&Identidade>) -> std::process::Command {
    let mut c = git::comando(dir);
    // `core.symlinks=false`: um link vindo do remoto vira texto, em vez de apontar
    // para um arquivo pessoal.
    c.args(["-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", "-c", "core.symlinks=false"]);
    c.env("GIT_NO_LAZY_FETCH", "1");
    if let Some(i) = identidade {
        c.env("GIT_AUTHOR_NAME", &i.nome)
            .env("GIT_AUTHOR_EMAIL", &i.email)
            .env("GIT_COMMITTER_NAME", &i.nome)
            .env("GIT_COMMITTER_EMAIL", &i.email);
    }
    c
}

pub(crate) fn rodar(dir: &Path, identidade: Option<&Identidade>, args: &[&str]) -> Resultado<String> {
    let saida = comando(dir, identidade).args(args).output().map_err(|e| msg(format!("git não executou: {e}")))?;
    if saida.status.success() {
        Ok(String::from_utf8_lossy(&saida.stdout).trim_end().to_string())
    } else {
        Err(msg(String::from_utf8_lossy(&saida.stderr).trim().to_string()))
    }
}

pub fn identidade_do_repo(repo: &Path) -> Option<Identidade> {
    let ler = |chave| git::ler_saida(repo, &["config", "--get", chave]).ok().filter(|v| !v.is_empty());
    Some(Identidade { nome: ler("user.name")?, email: ler("user.email")? })
}

/// Onde o git guarda os dados desta pasta, lido direto do arquivo `.git`.
fn gitdir(pasta: &Path) -> Option<PathBuf> {
    let texto = std::fs::read_to_string(pasta.join(".git")).ok()?;
    let destino = PathBuf::from(texto.trim().strip_prefix("gitdir:")?.trim());
    Some(if destino.is_absolute() { destino } else { pasta.join(destino) })
}

/// A pasta existe e está na branch das notas. Só lê arquivos, sem chamar o git.
pub fn valida(pasta: &Path) -> bool {
    gitdir(pasta)
        .and_then(|d| std::fs::read_to_string(d.join("HEAD")).ok())
        .is_some_and(|h| h.trim() == format!("ref: refs/heads/{BRANCH}"))
}

/// O repositório mudou de lugar: os caminhos da ligação precisam ser refeitos.
pub fn reparar(repo: &Path) {
    let pasta = repo.join(PASTA);
    if pasta.join(".git").is_file() {
        let _ = rodar(repo, None, &["worktree", "repair", &pasta.to_string_lossy()]);
    }
}

fn existe_ref(repo: &Path, referencia: &str) -> bool {
    git::ler_saida(repo, &["rev-parse", "--verify", "--quiet", "--end-of-options", referencia]).is_ok()
}

/// Ref da branch das notas vinda do remoto, se o último fetch trouxe uma.
pub fn ref_remota(repo: &Path) -> Option<String> {
    let (remoto, _) = git::remoto_principal(repo)?;
    let referencia = format!("refs/remotes/{remoto}/{BRANCH}");
    existe_ref(repo, &referencia).then_some(referencia)
}

/// A branch foi criada pelo app (tem o README com a marca).
fn e_nossa(repo: &Path, referencia: &str) -> bool {
    git::ler_saida(repo, &["cat-file", "blob", &format!("{referencia}:README.md")]).is_ok_and(|t| t.starts_with(MARCA))
}

/// Arquivo local do git que esconde a pasta sem mexer no `.gitignore`.
fn arquivo_exclude(repo: &Path) -> Resultado<PathBuf> {
    let comum = git::ler_saida(repo, &["rev-parse", "--path-format=absolute", "--git-common-dir"]).map_err(msg)?;
    Ok(Path::new(&comum).join("info").join("exclude"))
}

fn ocultar(repo: &Path, ocultar: bool) -> Resultado<()> {
    let arquivo = arquivo_exclude(repo)?;
    let atual = std::fs::read_to_string(&arquivo).unwrap_or_default();
    let tem = atual.lines().any(|l| l.trim() == REGRA_OCULTAR);
    let novo = match (ocultar, tem) {
        (true, false) => {
            let separador = if atual.is_empty() || atual.ends_with('\n') { "" } else { "\n" };
            format!("{atual}{separador}{REGRA_OCULTAR}\n")
        }
        (false, true) => atual.lines().filter(|l| l.trim() != REGRA_OCULTAR).map(|l| format!("{l}\n")).collect(),
        _ => return Ok(()),
    };
    gravar_atomico(&arquivo, novo.as_bytes())
}

/// Por que não dá para criar a pasta aqui, se não der.
pub fn impedimento(repo: &Path) -> Option<String> {
    let pasta = repo.join(PASTA);
    if valida(&pasta) {
        return None;
    }
    if pasta.exists() {
        return Some(format!("Já existe uma pasta {PASTA} neste projeto que não é do app."));
    }
    if git::ler_saida(repo, &["ls-files", "--", PASTA]).is_ok_and(|s| !s.is_empty()) {
        return Some(format!("O projeto já versiona arquivos em {PASTA}."));
    }
    if git::ler_saida(repo, &["rev-parse", "--is-bare-repository"]).is_ok_and(|s| s == "true") {
        return Some("Repositório sem pasta de trabalho.".into());
    }
    let local = format!("refs/heads/{BRANCH}");
    for referencia in [Some(local), ref_remota(repo)].into_iter().flatten() {
        if existe_ref(repo, &referencia) && !e_nossa(repo, &referencia) {
            return Some(format!("Já existe uma branch {BRANCH} que não foi criada pelo app."));
        }
    }
    None
}

/// Cria (ou religa) a pasta. Parte da branch que já existe, local ou do remoto;
/// senão, de um commit vazio sem parentesco com o projeto.
pub fn criar_pasta(repo: &Path, identidade: &Identidade) -> Resultado<PathBuf> {
    let pasta = repo.join(PASTA);
    reparar(repo);
    if valida(&pasta) {
        ocultar(repo, true)?;
        return Ok(pasta);
    }
    if let Some(problema) = impedimento(repo) {
        return Err(msg(problema));
    }
    ocultar(repo, true)?;
    let local = format!("refs/heads/{BRANCH}");
    if !existe_ref(repo, &local) {
        let origem = match ref_remota(repo) {
            Some(r) => r,
            None => commit_inicial(repo, identidade)?,
        };
        rodar(repo, None, &["branch", "--no-track", BRANCH, &origem])?;
    }
    esquecer_pasta_apagada(repo)?;
    rodar(repo, None, &["worktree", "add", &pasta.to_string_lossy(), BRANCH])?;
    if !valida(&pasta) {
        return Err(msg("O git criou a pasta, mas ela não ficou na branch das notas."));
    }
    Ok(pasta)
}

/// Commit sem pais, já com o README: é ele que identifica a branch como do app.
/// Só comandos de baixo nível, sem passar pelo índice do projeto.
fn commit_inicial(repo: &Path, identidade: &Identidade) -> Resultado<String> {
    let mut entradas = String::new();
    // O git exige os nomes em ordem.
    for (nome, conteudo) in [("README.md", crate::idioma::escolher(README, README_EN)), ("netlify.toml", NETLIFY), ("vercel.json", VERCEL)] {
        let blob = com_entrada(repo, &["hash-object", "-w", "--stdin"], conteudo)?;
        entradas += &format!("100644 blob {blob}\t{nome}\n");
    }
    let arvore = com_entrada(repo, &["mktree"], &entradas)?;
    rodar(repo, Some(identidade), &["commit-tree", &arvore, "-m", "Início das notas do ButureGit"])
}

fn com_entrada(dir: &Path, args: &[&str], entrada: &str) -> Resultado<String> {
    let mut filho = comando(dir, None)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    // Fecha a entrada ao sair do bloco, para o git saber que acabou.
    filho.stdin.take().expect("stdin pedido").write_all(entrada.as_bytes())?;
    let saida = filho.wait_with_output()?;
    if saida.status.success() {
        Ok(String::from_utf8_lossy(&saida.stdout).trim().to_string())
    } else {
        Err(msg(String::from_utf8_lossy(&saida.stderr).trim().to_string()))
    }
}

/// Uma pasta de notas apagada deixa o registro antigo, e o git recusa recriar.
/// Remove só esse registro, nunca os outros worktrees da pessoa (nada de `prune`).
fn esquecer_pasta_apagada(repo: &Path) -> Resultado<()> {
    let lista = rodar(repo, None, &["worktree", "list", "--porcelain"])?;
    let branch = format!("branch refs/heads/{BRANCH}");
    for bloco in lista.split("\n\n") {
        let Some(caminho) = bloco.lines().find_map(|l| l.strip_prefix("worktree ")) else { continue };
        let caminho_pasta = Path::new(caminho);
        if bloco.lines().any(|l| l == branch) && caminho_pasta.ends_with(PASTA) && !caminho_pasta.exists() {
            rodar(repo, None, &["worktree", "remove", "--force", caminho])?;
        }
    }
    Ok(())
}

/// Deixa o README e as proteções como o app espera. Não mexe em README editado.
pub fn preparar(pasta: &Path) -> Resultado<()> {
    for sub in ["tarefas", "concluidas", "notas", "anexos"] {
        std::fs::create_dir_all(pasta.join(sub))?;
    }
    if !pasta.join("README.md").exists() {
        gravar_atomico(&pasta.join("README.md"), crate::idioma::escolher(README, README_EN).as_bytes())?;
    }
    for (nome, conteudo) in [("vercel.json", VERCEL), ("netlify.toml", NETLIFY)] {
        if !pasta.join(nome).exists() {
            gravar_atomico(&pasta.join(nome), conteudo.as_bytes())?;
        }
    }
    Ok(())
}

/// Arquivos mudados e ainda sem commit: (letra, caminho). Inclui os que alguma
/// regra de "ignorar" esconderia: nota não pode ficar de fora sem aviso.
pub fn alteracoes(pasta: &Path) -> Resultado<Vec<(char, String)>> {
    let args = ["status", "--porcelain", "-z", "--untracked-files=all", "--ignored=matching", "--no-renames"];
    let saida = rodar(pasta, None, &args)?;
    Ok(saida
        .split('\0')
        .filter(|e| e.len() > 3)
        .map(|e| {
            let (marca, caminho) = e.split_at(3);
            let letra = match marca.trim() {
                "??" | "!!" => 'A',
                m => m.chars().next().unwrap_or('M'),
            };
            (letra, caminho.to_string())
        })
        .filter(|(_, c)| permitido(c))
        .collect())
}

/// Está na lista e não é arquivo oculto (`.directory`, temporários).
pub fn permitido(caminho: &str) -> bool {
    let topo = caminho.split('/').next().unwrap_or("");
    PERMITIDOS.contains(&topo) && !caminho.split('/').any(|p| p.starts_with('.'))
}

/// Grava o que mudou na branch das notas. `false` se não havia nada.
pub fn commitar(pasta: &Path, identidade: &Identidade, mensagem: &str) -> Resultado<bool> {
    if !valida(pasta) {
        return Err(msg("A pasta das notas não está na branch das notas. Não vou fazer commit."));
    }
    preparar_indice(pasta)?;
    if rodar(pasta, None, &["diff", "--cached", "--name-only", "--no-ext-diff"])?.is_empty() {
        return Ok(false);
    }
    rodar(pasta, Some(identidade), &["commit", "-q", "--no-verify", "-m", mensagem])?;
    Ok(true)
}

/// Leva para o índice da branch das notas tudo que mudou nas notas, e só nelas.
pub(crate) fn preparar_indice(pasta: &Path) -> Resultado<()> {
    // Só os nomes da lista; os que não existem nem estão no índice ficam de fora.
    let nomes: Vec<&str> = PERMITIDOS
        .iter()
        .copied()
        .filter(|n| pasta.join(n).exists() || !rodar(pasta, None, &["ls-files", "--", n]).unwrap_or_default().is_empty())
        .collect();
    if !nomes.is_empty() {
        // `-f`: regras de "ignorar" do projeto ou da pessoa não valem para as notas.
        let mut args = vec!["add", "-A", "-f", "--"];
        args.extend(nomes);
        args.push(":(exclude,glob)**/.*");
        rodar(pasta, None, &args)?;
    }
    Ok(())
}

/// Remove a pasta, mantendo a branch. Chame só depois de `commitar`.
pub fn remover(repo: &Path) -> Resultado<()> {
    let pasta = repo.join(PASTA);
    if pasta.exists() {
        if !alteracoes(&pasta)?.is_empty() {
            return Err(msg("Ainda há notas sem gravar na pasta. Tente de novo."));
        }
        // `--force` só descarta arquivos ocultos: o resto já está na branch.
        rodar(repo, None, &["worktree", "remove", "--force", &pasta.to_string_lossy()])?;
    }
    ocultar(repo, false)
}
