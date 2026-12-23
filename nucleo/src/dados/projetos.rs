//! Liga cada repositório à sua pasta em `dados/`.
use std::collections::HashSet;
use std::path::Path;

use serde_yaml_ng::{Mapping, Value};

use super::{apelido, cabecalho_projeto, campo, definir, gravar_atomico, montar_documento, pasta_base};
use crate::erro::msg;
use crate::modelos::{Orfao, RepoInfo};
use crate::{plataforma, Resultado};

#[derive(Debug, Clone)]
pub struct Projeto {
    pub id: String,
    pub nome: String,
    pub caminho: String,
    remoto: Option<String>,
    primeiro_commit: Option<String>,
    cabecalho: Mapping,
}

impl Projeto {
    /// Verdadeiro quando o histórico ou o remoto batem.
    fn mesma_identidade(&self, r: &RepoInfo) -> bool {
        match (&self.primeiro_commit, &r.primeiro_commit) {
            // Forks dividem o primeiro commit: o remoto desempata.
            (Some(a), Some(b)) => a == b && (self.remoto.is_none() || r.remoto.is_none() || self.remoto == r.remoto),
            _ => self.remoto.is_some() && self.remoto == r.remoto,
        }
    }

    /// No mesmo caminho só é outro repositório se tudo que dá para comparar mudou.
    fn foi_substituido(&self, r: &RepoInfo) -> bool {
        let historia_mudou = matches!((&self.primeiro_commit, &r.primeiro_commit), (Some(a), Some(b)) if a != b);
        let remoto_mudou = matches!((&self.remoto, &r.remoto), (Some(a), Some(b)) if a != b);
        historia_mudou && remoto_mudou
    }
}

pub fn listar(dados: &Path) -> Vec<Projeto> {
    let Ok(entradas) = std::fs::read_dir(dados) else { return vec![] };
    let mut projetos: Vec<Projeto> = entradas
        .flatten()
        .filter(|e| e.path().is_dir())
        .filter_map(|e| {
            let id = e.file_name().to_string_lossy().into_owned();
            if id.starts_with('.') {
                return None;
            }
            let cabecalho = cabecalho_projeto(&e.path());
            Some(Projeto {
                nome: campo(&cabecalho, "nome").unwrap_or_else(|| id.clone()),
                caminho: campo(&cabecalho, "caminho").unwrap_or_default(),
                remoto: campo(&cabecalho, "remoto"),
                primeiro_commit: campo(&cabecalho, "primeiro_commit"),
                cabecalho,
                id,
            })
        })
        .collect();
    projetos.sort_by(|a, b| a.id.cmp(&b.id));
    projetos
}

fn gravar(dados: &Path, id: &str, mut cabecalho: Mapping, r: &RepoInfo) -> Resultado<()> {
    let texto = |s: &str| Some(Value::String(s.to_string()));
    definir(&mut cabecalho, "nome", texto(&r.nome));
    definir(&mut cabecalho, "caminho", texto(&r.caminho));
    definir(&mut cabecalho, "remoto", r.remoto.as_deref().and_then(texto));
    // Uma falha de leitura do git não pode apagar a identidade já conhecida.
    if let Some(c) = &r.primeiro_commit {
        definir(&mut cabecalho, "primeiro_commit", texto(c));
    }

    let mut corpo = format!("# {}\n\nArquivo gerado pelo ButureGit. Não edite: ele é reescrito.\n\n", r.nome);
    corpo += &format!("- Caminho: `{}`\n", r.caminho);
    corpo += &format!("- Remoto: {}\n", r.remoto.as_deref().unwrap_or("nenhum"));
    corpo += &format!("- Branch atual: {}\n", r.branch.as_deref().unwrap_or("nenhuma (HEAD solto)"));
    corpo += &format!("- Commits: {}\n", r.commits);
    corpo += &format!("- Alterações sem commit: {}\n", r.alteracoes);
    corpo += &format!("- Commits sem push: {}\n", r.sem_push);
    if !r.branches.is_empty() {
        corpo += "\n## Branches\n\n";
        for b in &r.branches {
            corpo += &format!("- {}\n", b.nome);
        }
    }

    let arquivo = pasta_base(dados, id)?.join("projeto.md");
    let novo = montar_documento(&cabecalho, &corpo);
    if std::fs::read_to_string(&arquivo).ok().as_deref() != Some(novo.as_str()) {
        gravar_atomico(&arquivo, novo.as_bytes())?;
    }
    Ok(())
}

fn contem_itens(dados: &Path, id: &str) -> bool {
    super::repo_das_notas(dados, id).is_some() || dados.join(id).join("revisoes.md").exists() || ["tarefas", "notas", "anexos"].iter().any(|sub| {
        std::fs::read_dir(dados.join(id).join(sub)).is_ok_and(|mut d| d.next().is_some())
    })
}

/// Preenche `id` em cada repo, cria/atualiza `projeto.md` e devolve os projetos
/// com conteúdo cuja pasta sumiu.
pub fn sincronizar(dados: &Path, repos: &mut [RepoInfo]) -> Resultado<Vec<Orfao>> {
    std::fs::create_dir_all(dados)?;
    let projetos = listar(dados);
    let mut usados: HashSet<String> = HashSet::new();
    let mut escolha: Vec<Option<usize>> = vec![None; repos.len()];

    // 1) mesmo caminho
    for (i, r) in repos.iter().enumerate() {
        if let Some(p) = projetos
            .iter()
            .position(|p| p.caminho == r.caminho && !usados.contains(&p.id) && !p.foi_substituido(r))
        {
            usados.insert(projetos[p].id.clone());
            escolha[i] = Some(p);
        }
    }
    // 2) pasta movida: o caminho antigo não existe mais e a identidade bate
    for (i, r) in repos.iter().enumerate() {
        if escolha[i].is_some() {
            continue;
        }
        if let Some(p) = projetos.iter().position(|p| {
            !usados.contains(&p.id) && !Path::new(&p.caminho).join(".git").exists() && p.mesma_identidade(r)
        }) {
            usados.insert(projetos[p].id.clone());
            escolha[i] = Some(p);
        }
    }

    let mut ocupados: HashSet<String> = projetos.iter().map(|p| p.id.to_lowercase()).collect();
    for (i, r) in repos.iter_mut().enumerate() {
        let (id, cabecalho) = match escolha[i] {
            Some(p) => (projetos[p].id.clone(), projetos[p].cabecalho.clone()),
            None => {
                let base = apelido(&r.nome);
                let mut id = base.clone();
                let mut n = 2;
                while !ocupados.insert(id.to_lowercase()) || dados.join(&id).exists() {
                    id = format!("{base}-{n}");
                    n += 1;
                }
                (id, Mapping::new())
            }
        };
        r.id = id;
        gravar(dados, &r.id, cabecalho, r)?;
    }

    Ok(projetos
        .into_iter()
        .filter(|p| !usados.contains(&p.id) && !Path::new(&p.caminho).exists() && contem_itens(dados, &p.id))
        .map(|p| Orfao { id: p.id, nome: p.nome, caminho: p.caminho })
        .collect())
}

/// Religa à mão um projeto órfão a um repositório.
pub fn religar(dados: &Path, orfao: &str, repo: &RepoInfo) -> Resultado<()> {
    let pasta = pasta_base(dados, orfao)?;
    let alvo = listar(dados).into_iter().find(|p| p.id == orfao).ok_or_else(|| msg("Projeto não encontrado."))?;
    if !pasta.is_dir() {
        return Err(msg("Projeto não encontrado."));
    }
    if repo.id != orfao {
        if contem_itens(dados, &repo.id) {
            return Err(msg("O repositório escolhido já tem tarefas, notas ou revisões."));
        }
        let vazio = pasta_base(dados, &repo.id)?;
        if vazio.exists() {
            plataforma::enviar_para_lixeira(&vazio)?;
        }
    }
    gravar(dados, orfao, alvo.cabecalho, repo)
}

/// Liga ou desliga uma marca (`true`) no cabeçalho do projeto.
pub fn marcar_campo(dados: &Path, id: &str, chave: &str, valor: bool) -> Resultado<()> {
    let base = pasta_base(dados, id)?;
    let arquivo = base.join("projeto.md");
    let conteudo = std::fs::read_to_string(&arquivo)?;
    let (cabecalho, corpo) = super::ler_documento(&conteudo).map_err(msg)?;
    let mut cabecalho = cabecalho.unwrap_or_default();
    definir(&mut cabecalho, chave, valor.then_some(Value::Bool(true)));
    gravar_atomico(&arquivo, montar_documento(&cabecalho, &corpo).as_bytes())
}
