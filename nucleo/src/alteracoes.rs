//! O que mudou e ainda não virou commit, e o commit do que a pessoa marcar.
//! Só grava quando ela pede, e só acrescenta um commit: nunca descarta mudanças,
//! não reescreve commits e não mexe nos arquivos que ficaram de fora.
use std::collections::HashMap;
use std::io::Read;
use std::path::Path;
use std::time::{Duration, UNIX_EPOCH};

use serde::Serialize;

use crate::erro::msg;
use crate::historico::{self, Bloco, DiffArquivo, Linha};
use crate::{cofre, git, remoto, Resultado};

/// Ganchos de commit podem rodar testes; dá tempo a eles.
const LIMITE_COMMIT: Duration = Duration::from_secs(600);
/// Arquivo novo maior que isto não é lido para a tela.
const LIMITE_BYTES: u64 = 5 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Mudanca {
    pub caminho: String,
    /// Nome anterior, se foi renomeado.
    pub antigo: Option<String>,
    /// Letra do git: A, M, D, R, C, T, ou U quando há conflito.
    pub situacao: String,
    /// Ainda não é acompanhado pelo git.
    pub novo: bool,
    /// Há uma parte preparada (`git add`) diferente do que está no arquivo.
    pub parcial: bool,
    pub submodulo: bool,
    /// Muda quando o arquivo é gravado de novo.
    pub versao: String,
}

#[derive(Debug, Clone, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Alteracoes {
    pub branch: Option<String>,
    /// Por que não dá para fazer commit por aqui agora.
    pub impedimento: Option<String>,
    pub arquivos: Vec<Mudanca>,
}

fn versao(dir: &Path, caminho: &str) -> String {
    let Ok(m) = std::fs::symlink_metadata(dir.join(caminho)) else { return String::new() };
    let quando = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
    format!("{quando}-{}", m.len())
}

fn mudanca(dir: &Path, xy: &str, sub: &str, caminho: &str, antigo: Option<&str>) -> Mudanca {
    let mut letras = xy.chars();
    let (preparada, solta) = (letras.next().unwrap_or('.'), letras.next().unwrap_or('.'));
    let situacao = match (preparada, solta) {
        (_, 'D') | ('D', _) => 'D',
        ('R' | 'C' | 'A', _) => preparada,
        (p, '.') => p,
        (_, s) => s,
    };
    Mudanca {
        caminho: caminho.to_string(),
        antigo: antigo.map(str::to_string),
        situacao: situacao.to_string(),
        novo: false,
        parcial: preparada != '.' && solta != '.',
        submodulo: sub.starts_with('S'),
        versao: versao(dir, caminho),
    }
}

/// Lê a saída de `git status --porcelain=v2 -z`.
fn interpretar(dir: &Path, saida: &str) -> Vec<Mudanca> {
    let mut partes = saida.split('\0').filter(|p| !p.is_empty());
    let mut lista = Vec::new();
    while let Some(parte) = partes.next() {
        let (tipo, resto) = parte.split_at(parte.len().min(2));
        // O caminho é o último campo e pode ter espaços.
        let campos = |n: usize| {
            let c: Vec<&str> = resto.splitn(n, ' ').collect();
            (c.len() == n).then_some(c)
        };
        match tipo {
            "1 " => lista.extend(campos(8).map(|c| mudanca(dir, c[0], c[1], c[7], None))),
            "2 " => {
                let antigo = partes.next();
                lista.extend(campos(9).map(|c| mudanca(dir, c[0], c[1], c[8], antigo)));
            }
            "u " => lista.extend(campos(10).map(|c| Mudanca { situacao: "U".into(), ..mudanca(dir, c[0], c[1], c[9], None) })),
            "? " => lista.push(Mudanca {
                caminho: resto.to_string(),
                antigo: None,
                situacao: "A".into(),
                novo: true,
                parcial: false,
                submodulo: false,
                versao: versao(dir, resto),
            }),
            _ => {}
        }
    }
    // As tarefas e notas têm o próprio envio.
    lista.retain(|m| !m.caminho.starts_with(&format!("{}/", cofre::PASTA)));
    lista.sort_by(|a, b| a.caminho.cmp(&b.caminho));
    lista
}

/// Uma operação pela metade em que um commit parcial estragaria as coisas.
fn operacao(dir: &Path) -> Option<&'static str> {
    let marcas = [
        ("MERGE_HEAD", "um merge"),
        ("CHERRY_PICK_HEAD", "um cherry-pick"),
        ("REVERT_HEAD", "um revert"),
        ("rebase-merge", "um rebase"),
        ("rebase-apply", "um rebase"),
    ];
    let git_dir = git::ler_saida(dir, &["rev-parse", "--absolute-git-dir"]).ok()?;
    marcas.iter().find(|(arquivo, _)| Path::new(&git_dir).join(arquivo).exists()).map(|(_, nome)| *nome)
}

pub fn listar(dir: &Path) -> Resultado<Alteracoes> {
    let saida = git::ler_saida(dir, &["status", "--porcelain=v2", "-z", "--untracked-files=all"]).map_err(msg)?;
    let arquivos = interpretar(dir, &saida);
    let branch = git::ler_saida(dir, &["symbolic-ref", "--quiet", "--short", "HEAD"]).ok();
    let impedimento = if let Some(o) = operacao(dir) {
        Some(format!("Há {o} pela metade. Termine no terminal antes de fazer commit por aqui."))
    } else if arquivos.iter().any(|a| a.situacao == "U") {
        Some("Há arquivos em conflito. Resolva antes de fazer commit.".into())
    } else if branch.is_none() {
        Some("Nenhuma branch ativa (HEAD solto): um commit aqui poderia se perder.".into())
    } else {
        None
    };
    Ok(Alteracoes { branch, impedimento, arquivos })
}

fn achar(dir: &Path, caminho: &str) -> Resultado<Mudanca> {
    listar(dir)?.arquivos.into_iter().find(|m| m.caminho == caminho).ok_or_else(|| msg("Esse arquivo não tem mais alterações."))
}

/// Um arquivo que o git ainda não conhece aparece inteiro como adicionado.
fn como_novo(caminho: &Path) -> Resultado<DiffArquivo> {
    let dados = std::fs::symlink_metadata(caminho)?;
    let bytes = if dados.is_symlink() {
        // Mostra para onde o atalho aponta, sem segui-lo.
        std::fs::read_link(caminho)?.to_string_lossy().into_owned().into_bytes()
    } else if !dados.is_file() || dados.len() > LIMITE_BYTES {
        return Ok(DiffArquivo { binario: true, ..Default::default() });
    } else {
        let mut bytes = Vec::new();
        std::fs::File::open(caminho)?.take(LIMITE_BYTES).read_to_end(&mut bytes)?;
        bytes
    };
    if bytes.iter().take(8000).any(|b| *b == 0) {
        return Ok(DiffArquivo { binario: true, ..Default::default() });
    }
    let texto = String::from_utf8_lossy(&bytes);
    let total_linhas = texto.lines().count();
    let linhas: Vec<Linha> = texto
        .lines()
        .take(historico::LIMITE_ABSOLUTO)
        .enumerate()
        .map(|(i, l)| Linha {
            tipo: '+',
            antes: None,
            depois: Some(i as u32 + 1),
            texto: l.chars().take(historico::LIMITE_COLUNAS_TEXTO).collect(),
        })
        .collect();
    let blocos = if linhas.is_empty() {
        vec![]
    } else {
        vec![Bloco { cabecalho: format!("@@ -0,0 +1,{total_linhas} @@"), linhas }]
    };
    Ok(DiffArquivo { binario: false, blocos, total_linhas, cortado: false })
}

/// Diferença entre o último commit e o arquivo como está agora.
pub fn diff(dir: &Path, caminho: &str, completo: bool) -> Resultado<DiffArquivo> {
    // Só arquivos que o status mostrou: a interface não escolhe o que ler.
    let m = achar(dir, caminho)?;
    let tem_commits = git::ler_saida(dir, &["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]).is_ok();
    let mut diff = if m.novo || !tem_commits {
        como_novo(&dir.join(&m.caminho))?
    } else {
        let mut args = vec![
            "--literal-pathspecs", "diff", "HEAD", "-p", "-M", "-U3", "--no-ext-diff", "--no-textconv", "--no-color",
            "--src-prefix=a/", "--dst-prefix=b/", "--", &m.caminho,
        ];
        if let Some(a) = &m.antigo {
            args.push(a);
        }
        let (binario, blocos, total_linhas) = historico::blocos(&git::ler_saida(dir, &args).map_err(msg)?);
        DiffArquivo { binario, blocos, total_linhas, cortado: false }
    };
    if !completo && diff.total_linhas > historico::LIMITE_LINHAS {
        diff.blocos.clear();
        diff.cortado = true;
    }
    Ok(diff)
}

fn lista_nula<'a>(caminhos: impl Iterator<Item = &'a String>) -> Vec<u8> {
    caminhos.flat_map(|c| c.bytes().chain([0])).collect()
}

const DA_ENTRADA: [&str; 2] = ["--pathspec-from-file=-", "--pathspec-file-nul"];

/// Faz o commit só dos arquivos marcados e devolve o hash. O que já estava
/// preparado em outros arquivos continua preparado.
pub fn commitar(dir: &Path, caminhos: &[String], mensagem: &str) -> Resultado<String> {
    let mensagem = mensagem.trim();
    if mensagem.is_empty() {
        return Err(msg("Escreva a mensagem do commit."));
    }
    if caminhos.is_empty() {
        return Err(msg("Marque pelo menos um arquivo."));
    }
    let atual = listar(dir)?;
    if let Some(motivo) = atual.impedimento {
        return Err(msg(motivo));
    }
    if atual.branch.as_deref() == Some(cofre::BRANCH) {
        return Err(msg("Esta é a branch das notas do ButureGit."));
    }
    let por_caminho: HashMap<&str, &Mudanca> = atual.arquivos.iter().map(|m| (m.caminho.as_str(), m)).collect();
    let marcados = caminhos
        .iter()
        .map(|c| por_caminho.get(c.as_str()).copied().ok_or_else(|| msg(format!("{c} mudou de situação. Confira a lista."))))
        .collect::<Resultado<Vec<_>>>()?;

    // O commit por caminho só enxerga o que o git já conhece.
    let novos: Vec<&String> = marcados.iter().filter(|m| m.novo).map(|m| &m.caminho).collect();
    if !novos.is_empty() {
        let mut args = vec!["--literal-pathspecs", "add"];
        args.extend(DA_ENTRADA);
        remoto::executar_com(dir, &args, Some(lista_nula(novos.iter().copied())), LIMITE_COMMIT)?;
    }
    let todos = marcados.iter().flat_map(|m| std::iter::once(&m.caminho).chain(m.antigo.as_ref()));
    let mut args = vec!["--literal-pathspecs", "commit", "--quiet", "-m", mensagem];
    args.extend(DA_ENTRADA);
    if let Err(e) = remoto::executar_com(dir, &args, Some(lista_nula(todos)), LIMITE_COMMIT) {
        // Um gancho recusou, por exemplo: os arquivos novos voltam a ficar como estavam.
        if !novos.is_empty() {
            let mut args = vec!["--literal-pathspecs", "rm", "--cached", "--quiet", "--force"];
            args.extend(DA_ENTRADA);
            let _ = remoto::executar_com(dir, &args, Some(lista_nula(novos.iter().copied())), LIMITE_COMMIT);
        }
        return Err(e);
    }
    git::ler_saida(dir, &["rev-parse", "HEAD"]).map_err(msg)
}
