use std::collections::HashSet;
use std::path::{Path, PathBuf};

use rayon::prelude::*;

use crate::config::Config;
use crate::git;
use crate::modelos::RepoInfo;

const IGNORADAS: &[&str] = &["node_modules", "target", "AppData", "$RECYCLE.BIN", "Trash", "__pycache__"];

/// Pastas que têm um `.git` dentro, abaixo das pastas configuradas.
pub fn encontrar(config: &Config) -> Vec<PathBuf> {
    let dados = PathBuf::from(&config.pasta_dados);
    let mut achados = Vec::new();
    let mut vistos = HashSet::new();
    let mut fila: Vec<(PathBuf, usize)> = config.pastas.iter().map(|p| (PathBuf::from(p), 0)).collect();
    while let Some((pasta, nivel)) = fila.pop() {
        if !vistos.insert(pasta.clone()) || pasta == dados {
            continue;
        }
        // A ButureGitNotes é uma ligação do próprio app, não um projeto.
        let notas_do_app = pasta.file_name().is_some_and(|n| n == crate::cofre::PASTA) && pasta.join(".git").is_file();
        if notas_do_app {
            continue;
        }
        if pasta.join(".git").exists() {
            achados.push(pasta.clone());
        }
        if nivel >= config.profundidade {
            continue;
        }
        let Ok(entradas) = std::fs::read_dir(&pasta) else { continue };
        for entrada in entradas.flatten() {
            // `file_type` não segue links, o que evita laços.
            if !entrada.file_type().is_ok_and(|t| t.is_dir()) {
                continue;
            }
            let nome = entrada.file_name();
            let nome = nome.to_string_lossy();
            let oculta = nome.starts_with('.');
            if nome == ".git"
                || IGNORADAS.contains(&nome.as_ref())
                || (oculta && (!config.incluir_ocultas || nome == ".cache" || nome.starts_with(".Trash")))
            {
                continue;
            }
            fila.push((entrada.path(), nivel + 1));
        }
    }
    achados.sort();
    achados
}

/// Encontra e lê todos os repositórios em paralelo.
/// Um worktree ligado não vira projeto próprio se o principal também está na lista.
pub fn varrer(config: &Config) -> Vec<RepoInfo> {
    let ocultos: HashSet<&Path> = config.ocultos.iter().map(Path::new).collect();
    let caminhos: Vec<PathBuf> = encontrar(config).into_iter().filter(|c| !ocultos.contains(c.as_path())).collect();
    let repos: Vec<RepoInfo> = caminhos.par_iter().map(|c| git::ler(c)).collect();
    let presentes: HashSet<String> = repos.iter().map(|r| r.caminho.clone()).collect();
    repos.into_iter().filter(|r| !r.principal.as_ref().is_some_and(|p| presentes.contains(p))).collect()
}
