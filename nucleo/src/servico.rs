//! Operações do app. A interface só se refere a projetos pelo `id`,
//! nunca por caminho, e por isso não alcança arquivos fora da lista.
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::{Local, SecondsFormat, TimeZone};
use serde::Serialize;

use crate::config::{self, Config};
use crate::dados::{self, anexos, itens, projetos};
use crate::erro::msg;
use crate::modelos::{Edicao, Item, Panorama, RepoInfo, Tipo, Vinculo};
use crate::{busca, git, github, historico, plataforma, remoto, Resultado};

const LEIA_ME: &str = include_str!("leia_me_ia.md");
/// Versões anteriores: se o arquivo ainda é igual a uma delas, ninguém o editou.
const LEIA_ME_ANTIGOS: [&str; 1] = [include_str!("leia_me_ia_v1.md")];
/// Quantas ligações de commits dá para desfazer.
const DESFAZER_MAXIMO: usize = 30;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjetoResumo {
    pub id: String,
    pub nome: String,
    pub caminho: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tudo {
    pub projetos: Vec<ProjetoResumo>,
    pub tarefas: Vec<Item>,
}

/// Uma ligação feita, com o número que serve para desfazê-la.
#[derive(Debug, Serialize)]
pub struct Ligacao {
    pub item: Item,
    pub desfazer: u64,
}

struct Desfazer {
    numero: u64,
    projeto: String,
    arquivo: String,
    versao_depois: String,
    anterior: String,
}

fn data_do_commit(segundos: i64) -> Option<String> {
    Local.timestamp_opt(segundos, 0).single().map(|d| d.to_rfc3339_opts(SecondsFormat::Secs, false))
}

/// Cria as instruções para IA, ou as atualiza se a pessoa nunca as editou.
fn atualizar_leia_me(dados: &Path) -> Resultado<()> {
    let arquivo = dados.join("LEIA-ME-IA.md");
    let sem_cr = |t: &str| t.replace("\r\n", "\n");
    let gravar = match std::fs::read_to_string(&arquivo) {
        Ok(atual) => LEIA_ME_ANTIGOS.iter().any(|v| sem_cr(v) == sem_cr(&atual)),
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    };
    if gravar {
        dados::gravar_atomico(&arquivo, LEIA_ME.as_bytes())?;
    }
    Ok(())
}

fn trancar<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub struct Servico {
    pasta_config: PathBuf,
    config: Mutex<Config>,
    repos: Mutex<Vec<RepoInfo>>,
    /// Serializa gravações e varreduras na pasta de dados.
    escrita: Mutex<()>,
    desfazer: Mutex<Vec<Desfazer>>,
}

impl Default for Servico {
    fn default() -> Self {
        Self::novo(config::pasta_config())
    }
}

impl Servico {
    pub fn novo(pasta_config: PathBuf) -> Self {
        let config = Config::carregar(&pasta_config);
        Servico { pasta_config, config: Mutex::new(config), repos: Mutex::new(vec![]), escrita: Mutex::new(()), desfazer: Mutex::new(vec![]) }
    }

    pub fn config(&self) -> Config {
        trancar(&self.config).clone()
    }

    pub fn dados(&self) -> PathBuf {
        PathBuf::from(&trancar(&self.config).pasta_dados)
    }

    pub fn salvar_config(&self, nova: Config) -> Resultado<()> {
        if !Path::new(&nova.pasta_dados).is_absolute() {
            return Err(msg("A pasta de dados precisa ser um caminho completo."));
        }
        if nova.pastas.iter().any(|p| !Path::new(p).is_absolute()) {
            return Err(msg("Use caminhos completos nas pastas pesquisadas."));
        }
        std::fs::create_dir_all(&nova.pasta_dados)?;
        nova.salvar(&self.pasta_config)?;
        *trancar(&self.config) = nova;
        Ok(())
    }

    pub fn panorama(&self) -> Resultado<Panorama> {
        let config = self.config();
        let dados = PathBuf::from(&config.pasta_dados);
        let mut repos = busca::varrer(&config);
        let _trava = trancar(&self.escrita);
        let orfaos = projetos::sincronizar(&dados, &mut repos)?;
        atualizar_leia_me(&dados)?;
        for r in &mut repos {
            let tarefas = itens::listar(&dados, &r.id, Tipo::Tarefa);
            r.tarefas_total = tarefas.len() as u32;
            r.tarefas_abertas = tarefas.iter().filter(|t| t.status != "feita").count() as u32;
            r.notas = itens::listar(&dados, &r.id, Tipo::Nota).len() as u32;
            r.favorito = config.favoritos.contains(&r.caminho);
        }
        *trancar(&self.repos) = repos.clone();
        let varrido_em = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0);
        Ok(Panorama { repos, orfaos, varrido_em })
    }

    fn repo(&self, id: &str) -> Resultado<RepoInfo> {
        trancar(&self.repos)
            .iter()
            .find(|r| r.id == id)
            .cloned()
            .ok_or_else(|| msg("Repositório não encontrado. Atualize a lista."))
    }

    fn caminho_repo(&self, id: &str) -> Resultado<PathBuf> {
        Ok(PathBuf::from(self.repo(id)?.caminho))
    }

    pub fn itens(&self, projeto: &str, tipo: Tipo) -> Resultado<Vec<Item>> {
        dados::nome_seguro(projeto)?;
        Ok(itens::listar(&self.dados(), projeto, tipo))
    }

    /// Tarefas de todos os projetos, inclusive os cuja pasta sumiu.
    pub fn todas_tarefas(&self) -> Tudo {
        let dados = self.dados();
        let mut lista = Vec::new();
        let mut tarefas = Vec::new();
        for p in projetos::listar(&dados) {
            tarefas.extend(itens::listar(&dados, &p.id, Tipo::Tarefa));
            lista.push(ProjetoResumo { id: p.id, nome: p.nome, caminho: p.caminho });
        }
        Tudo { projetos: lista, tarefas }
    }

    pub fn criar(&self, projeto: &str, tipo: Tipo, edicao: &Edicao) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        itens::criar(&self.dados(), projeto, tipo, edicao)
    }

    pub fn salvar(&self, projeto: &str, tipo: Tipo, arquivo: &str, edicao: &Edicao, versao: &str) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        itens::salvar(&self.dados(), projeto, tipo, arquivo, edicao, versao)
    }

    pub fn excluir(&self, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<()> {
        let _trava = trancar(&self.escrita);
        itens::excluir(&self.dados(), projeto, tipo, arquivo)
    }

    pub fn anexar(&self, projeto: &str, nome: &str, bytes: &[u8]) -> Resultado<String> {
        let _trava = trancar(&self.escrita);
        anexos::anexar(&self.dados(), projeto, nome, bytes)
    }

    pub fn ler_anexo(&self, projeto: &str, link: &str) -> Resultado<String> {
        anexos::ler(&self.dados(), projeto, link)
    }

    /// Texto pronto para colar em um assistente de IA.
    pub fn pedido_para_ia(&self, projeto: &str, item: Option<(Tipo, &str)>) -> Resultado<String> {
        let dados = self.dados();
        let pasta = dados::pasta_projeto(&dados, projeto)?;
        let repo = projetos::listar(&dados)
            .into_iter()
            .find(|p| p.id == projeto)
            .map(|p| p.caminho)
            .unwrap_or_default();
        let instrucoes = dados.join("LEIA-ME-IA.md");
        let mut texto = format!("Leia primeiro as instruções em {}\n", instrucoes.display());
        match item {
            Some((tipo, arquivo)) => {
                let caminho = itens::caminho(&dados, projeto, tipo, arquivo)?;
                if tipo == Tipo::Tarefa {
                    texto += &format!(
                        "Depois leia a tarefa em {}\nO repositório fica em {repo}\nFaça o que a tarefa pede. Quando terminar, mude `status` para `feita` no arquivo da tarefa e, se fizer commits, anote os hashes em `commits`.\n",
                        caminho.display()
                    );
                } else {
                    texto += &format!("Depois leia a nota em {}\nO repositório fica em {repo}\n", caminho.display());
                }
            }
            None => {
                texto += &format!(
                    "Depois leia a pasta do projeto {} (projeto.md, tarefas/ e notas/).\nO repositório fica em {repo}\n",
                    pasta.display()
                );
            }
        }
        Ok(texto)
    }

    pub fn abrir(&self, projeto: &str, destino: &str) -> Resultado<()> {
        let repo = self.repo(projeto)?;
        let programas = self.config().programas;
        let modelo = match destino {
            "editor" => programas.editor,
            "terminal" => programas.terminal,
            "arquivos" => programas.arquivos,
            "lazygit" => programas.lazygit,
            "remoto" => {
                let pagina = repo.pagina.ok_or_else(|| msg("Este remoto não tem página web."))?;
                return plataforma::abrir_url(&pagina);
            }
            _ => return Err(msg("Destino desconhecido.")),
        };
        plataforma::abrir_programa(&modelo, Path::new(&repo.caminho))
    }

    /// Abre o arquivo de uma tarefa ou nota no editor.
    pub fn abrir_item(&self, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<()> {
        let caminho = itens::caminho(&self.dados(), projeto, tipo, arquivo)?;
        plataforma::abrir_programa(&self.config().programas.editor, &caminho)
    }

    pub fn abrir_pasta_dados(&self) -> Resultado<()> {
        plataforma::abrir_programa(&self.config().programas.arquivos, &self.dados())
    }

    pub fn abrir_url(&self, url: &str) -> Resultado<()> {
        let web = url.starts_with("https://") || url.starts_with("http://");
        if !web || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
            return Err(msg("Só abro links http ou https."));
        }
        plataforma::abrir_url(url)
    }

    pub fn marcar(&self, projeto: &str, marca: &str, valor: bool) -> Resultado<()> {
        let caminho = self.repo(projeto)?.caminho;
        let mut config = self.config();
        let lista = match marca {
            "favorito" => &mut config.favoritos,
            "oculto" => &mut config.ocultos,
            _ => return Err(msg("Marca desconhecida.")),
        };
        lista.retain(|c| c != &caminho);
        if valor {
            lista.push(caminho);
        }
        self.salvar_config(config)
    }

    pub fn religar(&self, orfao: &str, projeto: &str) -> Resultado<()> {
        let repo = self.repo(projeto)?;
        let _trava = trancar(&self.escrita);
        projetos::religar(&self.dados(), orfao, &repo)
    }

    pub fn buscar_itens(&self, consulta: &str) -> Vec<Item> {
        let consulta = consulta.trim().to_lowercase();
        if consulta.is_empty() {
            return vec![];
        }
        let dados = self.dados();
        projetos::listar(&dados)
            .iter()
            .flat_map(|p| {
                [Tipo::Tarefa, Tipo::Nota].into_iter().flat_map(|t| itens::listar(&dados, &p.id, t))
            })
            .filter(|i| i.titulo.to_lowercase().contains(&consulta) || i.corpo.to_lowercase().contains(&consulta))
            .take(200)
            .collect()
    }

    /// Copia toda a pasta de dados para um .zip.
    pub fn exportar(&self, destino: Option<PathBuf>) -> Resultado<String> {
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        let destino = destino.unwrap_or_else(|| {
            plataforma::pasta_documentos().join(format!("ButureGit-backup-{}.zip", Local::now().format("%Y-%m-%d-%H%M%S")))
        });
        if destino.starts_with(&dados) {
            return Err(msg("O backup não pode ficar dentro da pasta de dados."));
        }
        if let Some(pasta) = destino.parent() {
            std::fs::create_dir_all(pasta)?;
        }
        let erro_zip = |e: zip::result::ZipError| msg(format!("Falha ao criar o zip: {e}"));
        let mut zip = zip::ZipWriter::new(std::fs::File::create_new(&destino)?);
        let opcoes = zip::write::SimpleFileOptions::default();
        let mut fila = vec![dados.clone()];
        while let Some(pasta) = fila.pop() {
            for entrada in std::fs::read_dir(pasta)? {
                let entrada = entrada?;
                let tipo = entrada.file_type()?;
                if tipo.is_dir() {
                    fila.push(entrada.path());
                } else if tipo.is_file() {
                    let relativo = entrada.path().strip_prefix(&dados).expect("está dentro").to_string_lossy().replace('\\', "/");
                    zip.start_file(format!("dados/{relativo}"), opcoes).map_err(erro_zip)?;
                    zip.write_all(&std::fs::read(entrada.path())?)?;
                }
            }
        }
        zip.finish().map_err(erro_zip)?;
        Ok(destino.to_string_lossy().into_owned())
    }

    pub fn historico(&self, projeto: &str, branch: Option<&str>, limite: u32) -> Resultado<historico::Historico> {
        let repo = self.repo(projeto)?;
        historico::historico(Path::new(&repo.caminho), branch, limite, repo.remoto.is_some())
    }

    pub fn commit(&self, projeto: &str, hash: &str) -> Resultado<historico::Detalhe> {
        historico::detalhe(&self.caminho_repo(projeto)?, hash)
    }

    pub fn diff(
        &self,
        projeto: &str,
        hash: &str,
        caminho: &str,
        antigo: Option<&str>,
        completo: bool,
    ) -> Resultado<historico::DiffArquivo> {
        historico::diff(&self.caminho_repo(projeto)?, hash, caminho, antigo, completo)
    }

    /// Liga commits a uma tarefa. Título e data vêm do git, não da interface.
    pub fn ligar_commits(
        &self,
        projeto: &str,
        arquivo: &str,
        versao: &str,
        hashes: &[String],
        concluir: bool,
    ) -> Resultado<Ligacao> {
        let repo = self.caminho_repo(projeto)?;
        let vinculos = hashes
            .iter()
            .map(|h| {
                let (hash, data, titulo) = historico::resumo(&repo, h)?;
                Ok(Vinculo { hash, titulo, data: data_do_commit(data) })
            })
            .collect::<Resultado<Vec<_>>>()?;
        if vinculos.is_empty() {
            return Err(msg("Nenhum commit escolhido."));
        }
        let _trava = trancar(&self.escrita);
        let (item, anterior) = itens::ligar(&self.dados(), projeto, arquivo, versao, &vinculos, concluir)?;
        Ok(self.lembrar(item, anterior))
    }

    pub fn desligar_commit(&self, projeto: &str, arquivo: &str, versao: &str, hash: &str) -> Resultado<Ligacao> {
        let _trava = trancar(&self.escrita);
        let (item, anterior) = itens::desligar(&self.dados(), projeto, arquivo, versao, hash)?;
        Ok(self.lembrar(item, anterior))
    }

    /// O conteúdo anterior fica aqui: a interface só recebe um número.
    fn lembrar(&self, item: Item, anterior: String) -> Ligacao {
        let mut lista = trancar(&self.desfazer);
        let numero = lista.last().map_or(1, |d| d.numero + 1);
        lista.push(Desfazer {
            numero,
            projeto: item.projeto.clone(),
            arquivo: item.arquivo.clone(),
            versao_depois: item.versao.clone(),
            anterior,
        });
        if lista.len() > DESFAZER_MAXIMO {
            lista.remove(0);
        }
        Ligacao { item, desfazer: numero }
    }

    pub fn desfazer(&self, numero: u64) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        let mut lista = trancar(&self.desfazer);
        let i = lista.iter().position(|d| d.numero == numero).ok_or_else(|| msg("Isso já foi desfeito."))?;
        let d = &lista[i];
        let item = itens::restaurar(&self.dados(), &d.projeto, &d.arquivo, &d.versao_depois, &d.anterior)?;
        // Mantém o último número, para não repetir.
        lista[i].versao_depois = String::new();
        Ok(item)
    }

    pub fn fetch(&self, projeto: &str) -> Resultado<String> {
        remoto::fetch(&self.caminho_repo(projeto)?)
    }

    /// Fetch em todos os repos com remoto. Devolve os que falharam.
    pub fn fetch_todos(&self) -> Vec<String> {
        use rayon::prelude::*;
        let alvos: Vec<RepoInfo> = trancar(&self.repos).iter().filter(|r| r.remoto.is_some()).cloned().collect();
        alvos
            .par_iter()
            .filter_map(|r| remoto::fetch(Path::new(&r.caminho)).err().map(|e| format!("{}: {e}", r.nome)))
            .collect()
    }

    pub fn pull(&self, projeto: &str) -> Resultado<String> {
        remoto::pull(&self.caminho_repo(projeto)?)
    }

    pub fn planejar_push(&self, projeto: &str) -> Resultado<remoto::PlanoPush> {
        remoto::planejar_push(&self.caminho_repo(projeto)?)
    }

    pub fn push(&self, projeto: &str, plano: &remoto::PlanoPush) -> Resultado<String> {
        remoto::push(&self.caminho_repo(projeto)?, plano)
    }

    pub fn github(&self, projeto: &str) -> Resultado<github::GitHub> {
        let caminho = self.caminho_repo(projeto)?;
        let pagina = git::remoto_principal(&caminho).and_then(|(_, u)| git::pagina_web(&u)).unwrap_or_default();
        let repo = github::repositorio(&pagina).ok_or_else(|| msg("O remoto deste projeto não é do GitHub."))?;
        github::listar("gh", repo)
    }
}
