//! Operações do app. A interface só se refere a projetos pelo `id`,
//! nunca por caminho, e por isso não alcança arquivos fora da lista.
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use chrono::{DateTime, Local, SecondsFormat, TimeZone};
use rayon::prelude::*;
use serde::Serialize;

use crate::config::{self, Config};
use crate::dados::{self, anexos, itens, projetos, revisoes};
use crate::erro::msg;
use crate::modelos::{Edicao, Excluido, Item, Panorama, RepoInfo, Tipo, Vinculo};
use crate::sessoes::{self, Ferramenta, Painel, Sessao, Situacao};
use crate::terminal::{self, Comando, Evento, Terminais};
use crate::{alteracoes, antigravity, conversas, lateral, uso, busca, cofre, envio, git, github, historico, plataforma, ramos, remoto, Resultado};

mod documentos;
pub use documentos::Progresso;

const LEIA_ME: &str = include_str!("leia_me_ia.md");
const LEIA_ME_EN: &str = include_str!("leia_me_ia_en.md");
/// Versões anteriores: se o arquivo ainda é igual a uma delas, ninguém o editou.
const LEIA_ME_ANTIGOS: [&str; 3] =
    [include_str!("leia_me_ia_v1.md"), include_str!("leia_me_ia_v2.md"), include_str!("leia_me_ia_v3.md")];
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

/// Um commit ligado a uma tarefa que não está mais no histórico.
#[derive(Debug, Serialize)]
pub struct Perdido {
    pub arquivo: String,
    pub tarefa: String,
    pub hash: String,
    pub titulo: String,
    /// Commit atual com o mesmo título e a mesma data do autor.
    pub sugestao: Option<String>,
}

/// Estado da ButureGitNotes de um repositório, para a lista.
fn situar_notas(dados: &Path, r: &mut RepoInfo) {
    let repo = Path::new(&r.caminho);
    r.notas_no_repo = dados::repo_das_notas(dados, &r.id).is_some();
    r.notas_copia = dados::pasta_base(dados, &r.id).is_ok_and(|b| b.join(COPIA).is_dir());
    if !r.notas_no_repo {
        r.notas_no_remoto = cofre::ref_remota(repo).is_some();
        return;
    }
    let pasta = repo.join(cofre::PASTA);
    if !cofre::valida(&pasta) {
        cofre::reparar(repo);
    }
    if !cofre::valida(&pasta) {
        r.notas_problema = Some("A pasta ButureGitNotes sumiu ou saiu da branch das notas.".into());
        return;
    }
    // Sem remoto não há o que "enviar".
    r.notas_pendentes = if r.remoto.is_some() { envio::quantas_pendentes(repo, &pasta) } else { 0 };
}

/// Copia os arquivos de um projeto entre `dados/` e a ButureGitNotes. Arquivo
/// diferente com o mesmo nome vira `nome-2`: nada é sobrescrito.
fn copiar_conteudo(origem: &Path, destino: &Path, juntar_concluidas: bool) -> Resultado<()> {
    for sub in ["tarefas", "concluidas", "notas", "anexos"] {
        let para = if juntar_concluidas && sub == "concluidas" { "tarefas" } else { sub };
        let Ok(entradas) = std::fs::read_dir(origem.join(sub)) else { continue };
        for entrada in entradas.flatten().filter(|e| e.path().is_file()) {
            let nome = entrada.file_name().to_string_lossy().into_owned();
            if nome.starts_with('.') {
                continue;
            }
            copiar_sem_sobrescrever(&entrada.path(), &destino.join(para), &nome)?;
        }
    }
    if origem.join("revisoes.md").is_file() {
        copiar_sem_sobrescrever(&origem.join("revisoes.md"), destino, "revisoes.md")?;
    }
    Ok(())
}

fn copiar_sem_sobrescrever(arquivo: &Path, pasta: &Path, nome: &str) -> Resultado<()> {
    let conteudo = std::fs::read(arquivo)?;
    let (base, extensao) = nome.rsplit_once('.').unwrap_or((nome, "md"));
    let mut destino = pasta.join(nome);
    let mut n = 2;
    while destino.exists() {
        if std::fs::read(&destino)? == conteudo {
            return Ok(());
        }
        destino = pasta.join(format!("{base}-{n}.{extensao}"));
        n += 1;
    }
    dados::gravar_atomico(&destino, &conteudo)
}

const COPIA: &str = ".copia-antes-das-notas";

/// Situação da revisão de um projeto.
#[derive(Debug, Serialize)]
pub struct Revisoes {
    /// Commits gravados antes disto não são cobrados.
    pub desde: i64,
    pub lista: Vec<revisoes::Revisao>,
}

fn agora() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0)
}

/// Momento a partir do qual os commits contam como "a revisar": a primeira vez
/// que o app rodou com este recurso. Assim o histórico antigo não vira pendência.
fn revisar_desde(dados: &Path) -> Resultado<i64> {
    let arquivo = dados.join(".revisar-desde");
    if let Some(n) = std::fs::read_to_string(&arquivo).ok().and_then(|t| t.trim().parse().ok()) {
        return Ok(n);
    }
    let n = agora();
    dados::gravar_atomico(&arquivo, format!("{n}\n").as_bytes())?;
    Ok(n)
}

fn quantos_a_revisar(dados: &Path, repo: &RepoInfo, desde: i64) -> u32 {
    let novos = historico::desde(Path::new(&repo.caminho), desde).unwrap_or_default();
    if novos.is_empty() {
        return 0;
    }
    let feitas = revisoes::ler(dados, &repo.id).unwrap_or_default();
    novos.iter().filter(|h| !feitas.iter().any(|r| r.revisado && itens::mesmo_commit(&r.hash, h))).count() as u32
}

/// Cria as instruções para IA, ou as atualiza se a pessoa nunca as editou.
fn atualizar_leia_me(dados: &Path) -> Resultado<()> {
    let arquivo = dados.join("LEIA-ME-IA.md");
    let sem_cr = |t: &str| t.replace("\r\n", "\n");
    let gravar = match std::fs::read_to_string(&arquivo) {
        Ok(atual) => {
            LEIA_ME_ANTIGOS.iter().chain([&LEIA_ME, &LEIA_ME_EN]).any(|v| sem_cr(v) == sem_cr(&atual))
                && sem_cr(&atual) != sem_cr(crate::idioma::escolher(LEIA_ME, LEIA_ME_EN))
        }
        Err(e) => e.kind() == std::io::ErrorKind::NotFound,
    };
    if gravar {
        dados::gravar_atomico(&arquivo, crate::idioma::escolher(LEIA_ME, LEIA_ME_EN).as_bytes())?;
    }
    Ok(())
}

fn trancar<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GrupoLateral {
    pub nome: String,
    pub recolhido: bool,
    pub projetos: Vec<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversaLateral {
    pub sessao: String,
    pub nome: String,
    pub pasta: String,
    pub projeto: Option<String>,
    pub visto: i64,
    pub fixada: bool,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct Lateral {
    pub grupos: Vec<GrupoLateral>,
    pub recentes: Vec<String>,
    pub conversas: Vec<ConversaLateral>,
    /// Nome do ícone de cada projeto que tem um.
    pub icones: BTreeMap<String, String>,
    /// Ordem escolhida pela pessoa, por seção. Quem não está aqui vem depois.
    pub ordens: BTreeMap<String, Vec<String>>,
    pub secoes: Vec<String>,
    pub menu: Vec<String>,
    /// Projetos fixados na tela Sessões.
    pub fixados: Vec<String>,
    /// Última ferramenta de IA iniciada em cada projeto.
    pub ferramentas: BTreeMap<String, Ferramenta>,
    pub aviso: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Usado {
    pub projeto: String,
    pub vezes: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Uso {
    pub mais_usados: Vec<Usado>,
    /// Dias desde que começou a contar.
    pub dias: i64,
}

#[derive(Debug, Serialize)]
pub struct NotaRecente {
    pub projeto: String,
    pub arquivo: String,
    pub titulo: String,
    /// Segundos desde 1970.
    pub quando: i64,
}

pub struct Servico {
    pasta_config: PathBuf,
    config: Mutex<Config>,
    repos: Mutex<Vec<RepoInfo>>,
    /// Serializa gravações e varreduras na pasta de dados.
    escrita: Mutex<()>,
    desfazer: Mutex<Vec<Desfazer>>,
    gh: Mutex<String>,
    terminais: Terminais,
    /// Uma gravação por vez do `lateral.json`.
    lateral: Mutex<()>,
    /// Última detecção: é daqui que saem os comandos, nunca da interface.
    sessoes: Mutex<Vec<Sessao>>,
    /// Sessões do Claude criadas pelo app: id curto e projeto.
    criadas: Mutex<HashMap<String, (String, PathBuf)>>,
    /// Documentos sendo copiados.
    envios: documentos::Envios,
}

impl Default for Servico {
    fn default() -> Self {
        Self::novo(config::pasta_config())
    }
}

impl Servico {
    pub fn novo(pasta_config: PathBuf) -> Self {
        let config = Config::carregar(&pasta_config);
        Servico { pasta_config, config: Mutex::new(config), repos: Mutex::new(vec![]), escrita: Mutex::new(()), desfazer: Mutex::new(vec![]), gh: Mutex::new("gh".into()),
            terminais: Terminais::default(), lateral: Mutex::new(()), sessoes: Mutex::new(vec![]), criadas: Mutex::new(HashMap::new()),
            envios: Default::default() }
    }

    pub fn config(&self) -> Config {
        trancar(&self.config).clone()
    }

    pub fn dados(&self) -> PathBuf {
        PathBuf::from(&trancar(&self.config).pasta_dados)
    }

    /// O idioma da interface ("pt" ou "en"): vale para o que o núcleo escreve para a IA.
    pub fn definir_idioma(&self, lingua: &str) -> Resultado<()> {
        crate::idioma::definir(lingua == "en");
        let _trava = trancar(&self.escrita);
        atualizar_leia_me(&self.dados())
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
        let desde = revisar_desde(&dados)?;
        for r in &mut repos {
            situar_notas(&dados, r);
            itens::organizar(&dados, &r.id);
        }
        repos.par_iter_mut().for_each(|r| r.a_revisar = quantos_a_revisar(&dados, r, desde));
        for r in &mut repos {
            let tarefas = itens::listar(&dados, &r.id, Tipo::Tarefa);
            r.tarefas_total = tarefas.len() as u32;
            r.tarefas_abertas = tarefas.iter().filter(|t| t.status != "feita").count() as u32;
            r.notas = itens::listar(&dados, &r.id, Tipo::Nota).len() as u32;
            r.documentos = crate::dados::documentos::contar(&dados, &r.id);
            r.favorito = config.favoritos.contains(&r.caminho);
        }
        *trancar(&self.repos) = repos.clone();
        Ok(Panorama { repos, orfaos, varrido_em: agora() })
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

    fn identidade(&self, repo: &Path) -> Resultado<cofre::Identidade> {
        if let Some(i) = cofre::identidade_do_repo(repo) {
            return Ok(i);
        }
        let config = self.config();
        if config.git_nome.trim().is_empty() || config.git_email.trim().is_empty() {
            return Err(msg("Este repositório não tem nome e e-mail do git. Preencha-os nas Configurações do app."));
        }
        Ok(cofre::Identidade { nome: config.git_nome, email: config.git_email })
    }

    /// Cria a ButureGitNotes (ou traz a que veio do remoto) e leva as notas do
    /// app para dentro dela. O original fica guardado.
    pub fn ativar_notas(&self, projeto: &str) -> Resultado<()> {
        let repo = self.caminho_repo(projeto)?;
        let identidade = self.identidade(&repo)?;
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        if dados::repo_das_notas(&dados, projeto).is_some() && cofre::valida(&repo.join(cofre::PASTA)) {
            return Ok(());
        }
        let base = dados::pasta_base(&dados, projeto)?;
        // Se outro PC já enviou notas, partimos delas. Sem rede, seguimos assim mesmo.
        let _ = envio::buscar(&repo);
        let pasta = cofre::criar_pasta(&repo, &identidade)?;
        cofre::preparar(&pasta)?;
        copiar_conteudo(&base, &pasta, false)?;
        projetos::definir_campo(&dados, projeto, "notas_no_repo", Some(true.into()))?;
        // Só depois de tudo copiado e marcado o original sai do caminho.
        let copia = base.join(COPIA).join(Local::now().format("%Y%m%d-%H%M%S").to_string());
        for nome in ["tarefas", "concluidas", "notas", "anexos", "revisoes.md"] {
            if base.join(nome).exists() {
                std::fs::create_dir_all(&copia)?;
                std::fs::rename(base.join(nome), copia.join(nome))?;
            }
        }
        itens::organizar(&dados, projeto);
        Ok(())
    }

    /// Traz tudo de volta para `dados/`, grava o que faltava na branch das notas
    /// e remove a pasta. A branch continua existindo.
    pub fn desativar_notas(&self, projeto: &str) -> Resultado<()> {
        let repo = self.caminho_repo(projeto)?;
        let identidade = self.identidade(&repo)?;
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        let pasta = repo.join(cofre::PASTA);
        let base = dados::pasta_base(&dados, projeto)?;
        if cofre::valida(&pasta) {
            // Arquivos fora da lista não vão para a branch e sumiriam com a pasta.
            for entrada in std::fs::read_dir(&pasta)?.flatten() {
                let nome = entrada.file_name().to_string_lossy().into_owned();
                if !nome.starts_with('.') && !cofre::permitido(&nome) {
                    return Err(msg(format!("Há \"{nome}\" dentro da ButureGitNotes, que o app não sabe guardar. Tire-o de lá antes.")));
                }
            }
            copiar_conteudo(&pasta, &base, true)?;
            cofre::commitar(&pasta, &identidade, "Notas antes de desativar")?;
            cofre::remover(&repo)?;
        }
        projetos::definir_campo(&dados, projeto, "notas_no_repo", None)
    }

    /// Troca o `gh` usado para descobrir se um repositório é público (testes).
    pub fn usar_gh(&self, comando: &str) {
        *trancar(&self.gh) = comando.to_string();
    }

    fn pasta_das_notas(&self, projeto: &str) -> Resultado<(PathBuf, PathBuf)> {
        let repo = self.caminho_repo(projeto)?;
        let pasta = repo.join(cofre::PASTA);
        if dados::repo_das_notas(&self.dados(), projeto).is_none() || !cofre::valida(&pasta) {
            return Err(msg("A ButureGitNotes deste projeto não está ativa."));
        }
        Ok((repo, pasta))
    }

    /// Para onde as notas iriam e quem consegue ler lá.
    pub fn destino_das_notas(&self, projeto: &str) -> Resultado<envio::Destino> {
        let gh = trancar(&self.gh).clone();
        envio::destino(&self.caminho_repo(projeto)?, &gh)
    }

    fn liberado(&self, projeto: &str, destino: &envio::Destino) -> Resultado<bool> {
        let cabecalho = dados::cabecalho_projeto(&dados::pasta_base(&self.dados(), projeto)?);
        // A liberação vale para um endereço: se o remoto mudar, pergunta de novo.
        Ok(dados::campo(&cabecalho, "envio_liberado").as_deref() == Some(destino.url.as_str()))
    }

    pub fn liberar_envio(&self, projeto: &str, liberar: bool) -> Resultado<()> {
        let url = self.destino_das_notas(projeto)?.url;
        let _trava = trancar(&self.escrita);
        projetos::definir_campo(&self.dados(), projeto, "envio_liberado", liberar.then(|| url.into()))
    }

    pub fn planejar_envio(&self, projeto: &str) -> Resultado<envio::PlanoEnvio> {
        let (repo, pasta) = self.pasta_das_notas(projeto)?;
        let destino = self.destino_das_notas(projeto)?;
        // A rede fica fora da trava, para não segurar a gravação das tarefas.
        envio::buscar(&repo)?;
        let liberado = self.liberado(projeto, &destino)?;
        let _trava = trancar(&self.escrita);
        envio::planejar(&repo, &pasta, destino, liberado)
    }

    pub fn enviar_notas(&self, projeto: &str, confirmado: &envio::PlanoEnvio) -> Resultado<()> {
        let (repo, pasta) = self.pasta_das_notas(projeto)?;
        let identidade = self.identidade(&repo)?;
        // Nada do que a interface mandou vale sozinho: conferimos de novo.
        let destino = self.destino_das_notas(projeto)?;
        let liberado = self.liberado(projeto, &destino)?;
        if destino != confirmado.destino || liberado != confirmado.liberado {
            return Err(msg("O destino mudou desde a confirmação. Confira de novo."));
        }
        {
            let _trava = trancar(&self.escrita);
            envio::gravar(&repo, &pasta, &identidade, confirmado)?;
        }
        envio::enviar(&repo, &pasta, &destino.remoto)
    }

    pub fn receber_notas(
        &self,
        projeto: &str,
        escolhas: &HashMap<String, envio::Escolha>,
    ) -> Resultado<envio::Recebimento> {
        let (repo, pasta) = self.pasta_das_notas(projeto)?;
        let identidade = self.identidade(&repo)?;
        envio::buscar(&repo)?;
        let _trava = trancar(&self.escrita);
        let feito = envio::juntar(&repo, &pasta, &identidade, escolhas)?;
        if feito.conflitos.is_empty() && !feito.vindos.is_empty() {
            itens::renumerar(&pasta, &feito.vindos)?;
        }
        if feito.conflitos.is_empty() {
            itens::organizar(&self.dados(), projeto);
        }
        Ok(feito)
    }

    // ---- central de IA ----

    pub fn painel_sessoes(&self) -> Painel {
        let repos: Vec<(String, String)> =
            trancar(&self.repos).iter().map(|r| (r.id.clone(), r.caminho.clone())).collect();
        let mut painel = sessoes::detectar(&self.config().programas, &repos);
        ler_antigravity(&mut painel, &conversas::Origens::de(&plataforma::pasta_pessoal()).antigravity);
        let abertos = self.terminais.lista();
        let mexendo = self.terminais.trabalhando();
        for s in &mut painel.sessoes {
            let criada = s.id_anexo.as_ref().map(|i| format!("claude-id:{i}"));
            s.terminal = abertos
                .iter()
                .find(|t| {
                    t.chave.as_ref().is_some_and(|c| *c == s.chave || Some(c) == criada.as_ref())
                        || t.pid.zip(s.pid).is_some_and(|(t, s)| sessoes::descende(s, t, &painel.pais))
                })
                .map(|t| t.id);
            if s.terminal.is_some() {
                s.instrucao = None;
            }
            // O Claude conta o que está fazendo; das outras, vale a tela do terminal daqui estar se mexendo.
            if s.ferramenta != Ferramenta::Claude && s.situacao == Situacao::Aberta && s.terminal.is_some_and(|id| mexendo.contains(&id)) {
                s.situacao = Situacao::Trabalhando;
            }
        }
        sessoes::juntar_copias(&mut painel.sessoes);
        *trancar(&self.sessoes) = painel.sessoes.clone();
        self.lembrar_conversas(&painel.sessoes);
        painel
    }

    /// Guarda identificador, nome, pasta e data das conversas, para retomar depois.
    fn lembrar_conversas(&self, sessoes: &[Sessao]) {
        let agora = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis() as i64);
        let vistas: Vec<lateral::Conversa> = sessoes
            .iter()
            .filter(|s| s.viva)
            .filter_map(|s| {
                Some(lateral::Conversa {
                    sessao: s.sessao_id.clone()?,
                    nome: s.nome.clone().unwrap_or_default(),
                    pasta: s.pasta.clone(),
                    visto: agora,
                })
            })
            .collect();
        if vistas.is_empty() {
            return;
        }
        let _trava = trancar(&self.lateral);
        // Arquivo ilegível fica como está.
        let Ok(mut arquivo) = lateral::Arquivo::carregar(&self.pasta_config) else { return };
        if arquivo.lembrar(vistas) {
            let _ = arquivo.salvar(&self.pasta_config);
        }
    }

    pub fn lateral(&self) -> Lateral {
        let arquivo = lateral::Arquivo::carregar(&self.pasta_config);
        let aviso = arquivo.as_ref().err().map(ToString::to_string);
        let arquivo = arquivo.unwrap_or_default();
        let repos: Vec<(String, String)> =
            trancar(&self.repos).iter().map(|r| (r.id.clone(), r.caminho.clone())).collect();
        let id = |caminho: &String| repos.iter().find(|(_, c)| c == caminho).map(|(i, _)| i.clone());
        Lateral {
            aviso,
            grupos: arquivo
                .grupos
                .iter()
                .map(|g| GrupoLateral { nome: g.nome.clone(), recolhido: g.recolhido, projetos: g.projetos.iter().filter_map(id).collect() })
                .collect(),
            recentes: arquivo.recentes.iter().filter_map(id).collect(),
            icones: arquivo.icones.iter().filter_map(|(c, i)| Some((id(c)?, i.clone()))).collect(),
            ordens: arquivo.ordens.iter().map(|(s, l)| (s.clone(), l.iter().filter_map(id).collect())).collect(),
            secoes: lateral::completar(&arquivo.secoes, &lateral::SECOES),
            menu: lateral::completar(&arquivo.menu, &lateral::MENU),
            fixados: arquivo.fixados.iter().filter_map(id).collect(),
            ferramentas: arquivo.ferramentas.iter().filter_map(|(c, f)| Some((id(c)?, lateral::Arquivo::ferramenta_de(f)?))).collect(),
            conversas: arquivo
                .conversas
                .into_iter()
                .filter(|c| Path::new(&c.pasta).is_dir())
                .map(|c| ConversaLateral {
                    projeto: sessoes::projeto_de(&c.pasta, &repos).map(str::to_string),
                    fixada: arquivo.conversas_fixadas.contains(&c.sessao),
                    sessao: c.sessao,
                    nome: c.nome,
                    pasta: c.pasta,
                    visto: c.visto,
                })
                .collect(),
        }
    }

    pub fn mudar_lateral(&self, acao: lateral::Acao) -> Resultado<Lateral> {
        if let lateral::Acao::Visitar { projeto } = &acao {
            self.contar_uso(projeto);
        }
        {
            let _trava = trancar(&self.lateral);
            let mut arquivo = lateral::Arquivo::carregar(&self.pasta_config)?;
            arquivo.aplicar(acao, |id| self.repo(id).map(|r| r.caminho))?;
            arquivo.salvar(&self.pasta_config)?;
        }
        Ok(self.lateral())
    }

    /// Continua uma conversa do Claude que já não está aberta em lugar nenhum.
    pub fn retomar_conversa(
        &self,
        sessao: &str,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<terminal::Info> {
        // Só conversas que o próprio app viu; o identificador nunca vira outra coisa.
        let guardada = lateral::Arquivo::carregar(&self.pasta_config)?
            .conversas
            .into_iter()
            .find(|c| c.sessao == sessao && sessoes::id_valido(&c.sessao))
            .ok_or_else(|| msg("Não conheço essa conversa."))?;
        let painel = self.painel_sessoes();
        // Sem a lista não dá para saber se está aberta em outro lugar.
        if let Some(aviso) = painel.aviso {
            return Err(msg(format!("Não deu para conferir se a conversa está fechada: {aviso}")));
        }
        let chave = format!("claude:{sessao}");
        if painel.sessoes.iter().any(|s| s.viva && s.sessao_id.as_deref() == Some(sessao))
            || self.terminais.lista().iter().any(|t| t.chave.as_deref() == Some(chave.as_str()))
        {
            return Err(msg("Essa conversa ainda está aberta. Feche-a lá antes."));
        }
        let pasta = PathBuf::from(&guardada.pasta);
        if !pasta.is_dir() {
            return Err(msg("A pasta dessa conversa não existe mais."));
        }
        let repos: Vec<(String, String)> =
            trancar(&self.repos).iter().map(|r| (r.id.clone(), r.caminho.clone())).collect();
        let info = terminal::Info {
            chave: Some(chave),
            projeto: sessoes::projeto_de(&guardada.pasta, &repos).map(str::to_string),
            titulo: if guardada.nome.is_empty() { "Claude Code".into() } else { guardada.nome },
            encerra_ao_fechar: true,
            ..Default::default()
        };
        let comando = self.comando_da(Ferramenta::Claude, sessoes::args_conversa(Ferramenta::Claude, sessao), pasta)?;
        let info = self.abrir_terminal(&comando, info, colunas, linhas, receber)?;
        if let Some(projeto) = &info.projeto {
            self.lembrar_ferramenta(projeto, Ferramenta::Claude);
        }
        Ok(info)
    }

    // ---- conversas antigas ----

    pub fn conversas(&self, projeto: &str) -> Resultado<Vec<conversas::Antiga>> {
        let repo = self.repo(projeto)?;
        let casa = plataforma::pasta_pessoal();
        let pastas: Vec<PathBuf> = std::iter::once(&repo.caminho).chain(&repo.worktrees).map(PathBuf::from).collect();
        let outras: Vec<PathBuf> = trancar(&self.repos)
            .iter()
            .filter(|r| r.id != repo.id && !repo.worktrees.contains(&r.caminho))
            .map(|r| PathBuf::from(&r.caminho))
            .collect();
        Ok(conversas::listar(&conversas::Origens::de(&casa), &pastas, &outras))
    }

    /// Continua uma conversa da lista do projeto.
    pub fn retomar_antiga(
        &self,
        projeto: &str,
        ferramenta: Ferramenta,
        id: &str,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<terminal::Info> {
        // A interface só escolhe entre o que foi achado no disco.
        let conversa = self
            .conversas(projeto)?
            .into_iter()
            .find(|c| c.ferramenta == ferramenta && c.id == id)
            .ok_or_else(|| msg("Essa conversa não existe mais."))?;
        let painel = self.painel_sessoes();
        let chave = format!("{}:{id}", ferramenta.chave());
        let aberta_aqui = self.terminais.lista().iter().any(|t| t.chave.as_deref() == Some(chave.as_str()));
        let aberta_fora = if ferramenta == Ferramenta::Claude {
            // Sem a lista não dá para saber se está aberta em outro lugar.
            if let Some(aviso) = painel.aviso {
                return Err(msg(format!("Não deu para conferir se a conversa está fechada: {aviso}")));
            }
            painel.sessoes.iter().any(|s| s.viva && s.sessao_id.as_deref() == Some(id))
        } else {
            // As outras não dizem qual conversa está aberta.
            painel.sessoes.iter().any(|s| s.viva && s.ferramenta == ferramenta && s.projeto.as_deref() == Some(projeto))
        };
        if aberta_aqui || aberta_fora {
            return Err(msg(format!("{} ainda está aberto com essa conversa ou neste projeto. Feche antes.", ferramenta.nome())));
        }
        let pasta = PathBuf::from(&conversa.pasta);
        if !pasta.is_dir() {
            return Err(msg("A pasta dessa conversa não existe mais."));
        }
        let info = terminal::Info {
            chave: Some(chave),
            projeto: Some(projeto.to_string()),
            titulo: conversa.titulo,
            encerra_ao_fechar: true,
            ..Default::default()
        };
        let comando = self.comando_da(ferramenta, sessoes::args_conversa(ferramenta, id), pasta)?;
        let info = self.abrir_terminal(&comando, info, colunas, linhas, receber)?;
        self.lembrar_ferramenta(projeto, ferramenta);
        Ok(info)
    }

    // ---- alterações ----

    pub fn alteracoes(&self, projeto: &str) -> Resultado<alteracoes::Alteracoes> {
        alteracoes::listar(&self.caminho_repo(projeto)?)
    }

    pub fn diff_alteracao(&self, projeto: &str, caminho: &str, completo: bool) -> Resultado<historico::DiffArquivo> {
        alteracoes::diff(&self.caminho_repo(projeto)?, caminho, completo)
    }

    /// Só roda quando a pessoa clica em Commit.
    pub fn commitar(&self, projeto: &str, caminhos: &[String], mensagem: &str) -> Resultado<String> {
        let repo = self.caminho_repo(projeto)?;
        let _trava = trancar(&self.escrita);
        alteracoes::commitar(&repo, caminhos, mensagem)
    }

    pub fn terminais(&self) -> Vec<terminal::Info> {
        self.terminais.lista()
    }

    fn comando_da(&self, f: Ferramenta, args: Vec<String>, pasta: PathBuf) -> Resultado<Comando> {
        let programa = f.programa(&self.config().programas).to_string();
        let caminho = plataforma::achar_programa(&programa)
            .ok_or_else(|| msg(format!("{} não foi encontrado (\"{programa}\").", f.nome())))?;
        Ok(Comando { programa: caminho.to_string_lossy().into_owned(), args, pasta })
    }

    /// Conecta um terminal do app a uma sessão detectada.
    pub fn abrir_sessao(
        &self,
        chave: &str,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<terminal::Info> {
        if let Some(t) = self.terminais.lista().into_iter().find(|t| t.chave.as_deref() == Some(chave)) {
            return Err(msg(format!("\"{}\" já está aberta em um terminal.", t.titulo)));
        }
        let (id, projeto, pasta, titulo) = if let Some(id) = chave.strip_prefix("claude-id:") {
            let (projeto, pasta) = trancar(&self.criadas).get(id).cloned().ok_or_else(|| msg("Sessão desconhecida."))?;
            (id.to_string(), Some(projeto), pasta, "Claude Code".to_string())
        } else {
            let lista = trancar(&self.sessoes);
            let s = lista.iter().find(|s| s.chave == chave).ok_or_else(|| msg("Essa sessão não está mais na lista."))?;
            let id = s.id_anexo.clone().ok_or_else(|| msg(s.instrucao.clone().unwrap_or_default()))?;
            let titulo = s.nome.clone().unwrap_or_else(|| s.ferramenta_nome.to_string());
            (id, s.projeto.clone(), PathBuf::from(&s.pasta), titulo)
        };
        // A sessão criada aqui também é listada por outra chave: compara o identificador.
        let criada = format!("claude-id:{id}");
        if let Some(t) = self.terminais.lista().into_iter().find(|t| t.chave.as_deref() == Some(criada.as_str())) {
            return Err(msg(format!("\"{}\" já está aberta em um terminal.", t.titulo)));
        }
        let comando = self.comando_da(Ferramenta::Claude, vec!["attach".into(), id], pasta)?;
        let info = terminal::Info { chave: Some(chave.to_string()), projeto, titulo, ..Default::default() };
        self.abrir_terminal(&comando, info, colunas, linhas, receber)
    }

    /// Abre o terminal e conta o uso do projeto.
    fn abrir_terminal(
        &self,
        comando: &Comando,
        info: terminal::Info,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<terminal::Info> {
        let info = self.terminais.abrir(comando, info, colunas, linhas, receber)?;
        if let Some(projeto) = &info.projeto {
            self.contar_uso(projeto);
        }
        Ok(info)
    }

    /// Guarda qual ferramenta a pessoa usou por último no projeto. Falhar aqui não atrapalha a sessão.
    fn lembrar_ferramenta(&self, projeto: &str, ferramenta: Ferramenta) {
        let Ok(repo) = self.repo(projeto) else { return };
        let _trava = trancar(&self.lateral);
        let Ok(mut arquivo) = lateral::Arquivo::carregar(&self.pasta_config) else { return };
        if arquivo.lembrar_ferramenta(&repo.caminho, ferramenta) {
            let _ = arquivo.salvar(&self.pasta_config);
        }
    }

    /// Falhar em contar nunca atrapalha o que a pessoa pediu; um arquivo ilegível fica como está.
    fn contar_uso(&self, projeto: &str) {
        let Ok(repo) = self.repo(projeto) else { return };
        let _trava = trancar(&self.lateral);
        let Ok(mut arquivo) = uso::Arquivo::carregar(&self.pasta_config) else { return };
        arquivo.registrar(uso::hoje(), &repo.caminho);
        let _ = arquivo.salvar(&self.pasta_config);
    }

    /// Os projetos mais usados e há quantos dias a contagem existe.
    pub fn uso(&self) -> Resultado<Uso> {
        let arquivo = uso::Arquivo::carregar(&self.pasta_config)?;
        let repos = trancar(&self.repos).clone();
        let dia = uso::hoje();
        Ok(Uso {
            mais_usados: arquivo
                .mais_usados(dia)
                .into_iter()
                .filter_map(|(c, vezes)| Some(Usado { projeto: repos.iter().find(|r| r.caminho == c)?.id.clone(), vezes }))
                .take(5)
                .collect(),
            dias: arquivo.desde.map_or(0, |d| dia - d),
        })
    }

    pub fn apagar_uso(&self) -> Resultado<()> {
        let _trava = trancar(&self.lateral);
        let mut arquivo = uso::Arquivo::carregar(&self.pasta_config)?;
        arquivo.apagar();
        arquivo.salvar(&self.pasta_config)
    }

    /// As cinco notas mexidas por último, entre os projetos que estão na lista.
    pub fn notas_recentes(&self) -> Vec<NotaRecente> {
        let dados = self.dados();
        let repos = trancar(&self.repos).clone();
        let mut notas: Vec<NotaRecente> = repos
            .iter()
            .flat_map(|r| itens::listar(&dados, &r.id, Tipo::Nota))
            .map(|n| NotaRecente {
                quando: itens::modificado(&dados, &n.projeto, Tipo::Nota, &n.arquivo),
                projeto: n.projeto,
                arquivo: n.arquivo,
                titulo: n.titulo,
            })
            .collect();
        notas.sort_by(|a, b| b.quando.cmp(&a.quando).then_with(|| a.titulo.cmp(&b.titulo)));
        notas.truncate(5);
        notas
    }

    /// Terminal comum na pasta do projeto, com o shell da pessoa.
    pub fn abrir_shell(
        &self,
        projeto: &str,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<terminal::Info> {
        let repo = self.repo(projeto)?;
        let escolhido = self.config().programas.shell.trim().to_string();
        let programa = if escolhido.is_empty() { plataforma::shell_padrao() } else { escolhido };
        let caminho = plataforma::achar_programa(&programa).ok_or_else(|| msg(format!("O shell \"{programa}\" não foi encontrado.")))?;
        let comando = Comando { programa: caminho.to_string_lossy().into_owned(), args: vec![], pasta: PathBuf::from(&repo.caminho) };
        let info = terminal::Info {
            projeto: Some(projeto.to_string()),
            titulo: format!("Terminal · {}", repo.nome),
            encerra_ao_fechar: true,
            shell: true,
            ..Default::default()
        };
        self.abrir_terminal(&comando, info, colunas, linhas, receber)
    }

    /// Terminais em que fechar encerraria alguma coisa.
    pub fn terminais_ocupados(&self) -> Vec<u32> {
        let pais = sessoes::processos().iter().filter_map(|p| Some((p.pid, p.pai?))).collect();
        self.terminais.ocupados(&pais)
    }

    /// Começa uma conversa nova no projeto, opcionalmente já com uma tarefa.
    /// Com `fundo`, o Claude nasce em segundo plano: quando `Saiu` trouxer o
    /// identificador (`sessoes::id_criado`), conecte com `abrir_sessao("claude-id:…")`.
    #[allow(clippy::too_many_arguments)]
    pub fn nova_sessao(
        &self,
        projeto: &str,
        ferramenta: Ferramenta,
        tarefa: Option<&str>,
        worktree: bool,
        fundo: bool,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<terminal::Info> {
        let repo = self.repo(projeto)?;
        let pedido = tarefa.map(|arquivo| self.pedido_para_ia(projeto, Some((Tipo::Tarefa, arquivo)))).transpose()?;
        let args = sessoes::args_nova(ferramenta, pedido.as_deref(), worktree, fundo);
        let pasta = PathBuf::from(&repo.caminho);
        let comando = self.comando_da(ferramenta, args, pasta)?;
        let info = terminal::Info {
            projeto: Some(projeto.to_string()),
            titulo: format!("{} · {}", ferramenta.nome(), repo.nome),
            encerra_ao_fechar: !(fundo && ferramenta == Ferramenta::Claude),
            ..Default::default()
        };
        let info = self.abrir_terminal(&comando, info, colunas, linhas, receber)?;
        self.lembrar_ferramenta(projeto, ferramenta);
        Ok(info)
    }

    /// Registra a sessão que o `claude --bg` acabou de criar, para poder conectar.
    pub fn registrar_criada(&self, projeto: &str, saida: &str) -> Option<String> {
        let id = sessoes::id_criado(saida)?;
        let pasta = PathBuf::from(self.repo(projeto).ok()?.caminho);
        trancar(&self.criadas).insert(id.clone(), (projeto.to_string(), pasta));
        Some(format!("claude-id:{id}"))
    }

    /// Continua a última conversa de uma ferramenta na pasta do projeto.
    pub fn retomar_sessao(
        &self,
        projeto: &str,
        ferramenta: Ferramenta,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<terminal::Info> {
        let repo = self.repo(projeto)?;
        // A mesma conversa nunca é aberta duas vezes.
        let viva = self
            .painel_sessoes()
            .sessoes
            .iter()
            .any(|s| s.viva && s.ferramenta == ferramenta && s.projeto.as_deref() == Some(projeto));
        if viva {
            return Err(msg(format!("Há uma sessão do {} aberta neste projeto. Feche-a antes de retomar.", ferramenta.nome())));
        }
        let comando = self.comando_da(ferramenta, sessoes::args_retomar(ferramenta), PathBuf::from(&repo.caminho))?;
        let info = terminal::Info {
            projeto: Some(projeto.to_string()),
            titulo: format!("{} · {}", ferramenta.nome(), repo.nome),
            encerra_ao_fechar: true,
            ..Default::default()
        };
        let info = self.abrir_terminal(&comando, info, colunas, linhas, receber)?;
        self.lembrar_ferramenta(projeto, ferramenta);
        Ok(info)
    }

    pub fn escrever_terminal(&self, id: u32, dados: &[u8]) -> Resultado<()> {
        self.terminais.escrever(id, dados)
    }

    pub fn redimensionar_terminal(&self, id: u32, colunas: u16, linhas: u16) -> Resultado<()> {
        self.terminais.redimensionar(id, colunas, linhas)
    }

    pub fn fechar_terminal(&self, id: u32) {
        self.terminais.fechar(id);
    }

    /// A tarefa foi entregue a uma sessão: fica "fazendo" e ligada a ela.
    pub fn entregar_tarefa(&self, projeto: &str, arquivo: &str, sessao: &str) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        let item = itens::entregar(&dados, projeto, arquivo, sessao)?;
        itens::organizar(&dados, projeto);
        Ok(item)
    }

    /// Manda para a lixeira a cópia feita ao ativar as notas.
    pub fn descartar_copia(&self, projeto: &str) -> Resultado<()> {
        let _trava = trancar(&self.escrita);
        let copia = dados::pasta_base(&self.dados(), projeto)?.join(COPIA);
        plataforma::enviar_para_lixeira(&copia)
    }

    /// Pastas que o app precisa vigiar.
    pub fn pastas_vigiadas(&self) -> Vec<PathBuf> {
        let mut pastas = vec![self.dados()];
        pastas.extend(
            trancar(&self.repos)
                .iter()
                .filter(|r| r.notas_no_repo)
                .map(|r| Path::new(&r.caminho).join(cofre::PASTA))
                .filter(|p| p.is_dir()),
        );
        pastas
    }

    pub fn criar(&self, projeto: &str, tipo: Tipo, edicao: &Edicao) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        let item = itens::criar(&dados, projeto, tipo, edicao)?;
        itens::organizar(&dados, projeto);
        Ok(item)
    }

    pub fn salvar(&self, projeto: &str, tipo: Tipo, arquivo: &str, edicao: &Edicao, versao: &str) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        let item = itens::salvar(&dados, projeto, tipo, arquivo, edicao, versao)?;
        itens::organizar(&dados, projeto);
        Ok(item)
    }

    pub fn excluir(&self, projeto: &str, tipo: Tipo, arquivo: &str) -> Resultado<()> {
        let _trava = trancar(&self.escrita);
        itens::excluir(&self.dados(), projeto, tipo, arquivo)
    }

    pub fn lixeira(&self, projeto: &str, tipo: Tipo) -> Resultado<Vec<Excluido>> {
        itens::lixeira(&self.dados(), projeto, tipo)
    }

    pub fn recuperar(&self, projeto: &str, tipo: Tipo, chave: &str) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        let item = itens::recuperar(&dados, projeto, tipo, chave)?;
        itens::organizar(&dados, projeto);
        Ok(item)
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
        let no_repo = dados::repo_das_notas(&dados, projeto).is_some();
        let instrucoes = if no_repo { pasta.join("README.md") } else { dados.join("LEIA-ME-IA.md") };
        let en = crate::idioma::ingles();
        let mut texto = if en {
            format!("First read the instructions in {}\n", instrucoes.display())
        } else {
            format!("Leia primeiro as instruções em {}\n", instrucoes.display())
        };
        match item {
            Some((tipo, arquivo)) => {
                let caminho = itens::caminho(&dados, projeto, tipo, arquivo)?;
                if tipo == Tipo::Tarefa {
                    texto += &if en {
                        format!("Then read the task in {}\nThe repository is in {repo}\nDo what the task asks. When you finish, set `status` to `feita` in the task file and, if you make commits, write the hashes in `commits`.\n", caminho.display())
                    } else {
                        format!("Depois leia a tarefa em {}\nO repositório fica em {repo}\nFaça o que a tarefa pede. Quando terminar, mude `status` para `feita` no arquivo da tarefa e, se fizer commits, anote os hashes em `commits`.\n", caminho.display())
                    };
                } else if en {
                    texto += &format!("Then read the note in {}\nThe repository is in {repo}\n", caminho.display());
                } else {
                    texto += &format!("Depois leia a nota em {}\nO repositório fica em {repo}\n", caminho.display());
                }
            }
            None => {
                texto += &if en {
                    format!("Then read the project folder {} (tarefas/ and notas/).\nThe repository is in {repo}\n", pasta.display())
                } else {
                    format!("Depois leia a pasta do projeto {} (tarefas/ e notas/).\nO repositório fica em {repo}\n", pasta.display())
                };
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
        let arquivo = std::fs::File::create_new(&destino)?;
        if let Err(e) = self.escrever_backup(&dados, arquivo) {
            // Disco cheio, por exemplo: meio backup pareceria um backup.
            let _ = std::fs::remove_file(&destino);
            return Err(e);
        }
        Ok(destino.to_string_lossy().into_owned())
    }

    fn escrever_backup(&self, dados: &Path, destino: std::fs::File) -> Resultado<()> {
        let erro_zip = |e: zip::result::ZipError| msg(format!("Falha ao criar o zip: {e}"));
        let mut zip = zip::ZipWriter::new(destino);
        let opcoes = zip::write::SimpleFileOptions::default();
        let mut grandes = Vec::new();
        let trava = trancar(&self.escrita);
        let mut fila = vec![(dados.to_path_buf(), "dados".to_string())];
        for p in projetos::listar(dados) {
            if dados::repo_das_notas(dados, &p.id).is_some()
                && let Ok(pasta) = dados::pasta_projeto(dados, &p.id)
            {
                fila.push((pasta, format!("dados/{}", p.id)));
            }
        }
        while let Some((pasta, prefixo)) = fila.pop() {
            for entrada in std::fs::read_dir(pasta)? {
                let entrada = entrada?;
                let tipo = entrada.file_type()?;
                let nome = entrada.file_name().to_string_lossy().into_owned();
                // Miniaturas e quadros se refazem; cópias em andamento ainda não são de ninguém.
                if matches!(nome.as_str(), ".git" | ".miniaturas" | ".quadros") || nome.starts_with(".parcial-") {
                    continue;
                }
                let relativo = format!("{prefixo}/{nome}");
                if tipo.is_dir() {
                    fila.push((entrada.path(), relativo));
                } else if tipo.is_file() && entrada.path().parent().is_some_and(|p| p.ends_with(crate::dados::documentos::PASTA)) {
                    grandes.push((entrada.path(), relativo));
                } else if tipo.is_file() {
                    zip.start_file(relativo, opcoes).map_err(erro_zip)?;
                    std::io::copy(&mut std::fs::File::open(entrada.path())?, &mut zip)?;
                }
            }
        }
        drop(trava);
        // Documentos podem ter muitos GB: sem travar o app, e sem comprimir, que vídeo e foto já são comprimidos.
        let opcoes = opcoes.compression_method(zip::CompressionMethod::Stored).large_file(true);
        for (caminho, relativo) in grandes {
            // Pode ter sido excluído ou renomeado enquanto os outros eram copiados.
            let Ok(mut fonte) = std::fs::File::open(caminho) else { continue };
            zip.start_file(relativo, opcoes).map_err(erro_zip)?;
            std::io::copy(&mut fonte, &mut zip)?;
        }
        zip.finish().map_err(erro_zip)?;
        Ok(())
    }

    pub fn historico(&self, projeto: &str, branch: Option<&str>, limite: u32) -> Resultado<historico::Historico> {
        let repo = self.repo(projeto)?;
        historico::historico(Path::new(&repo.caminho), branch, limite, repo.remoto.is_some())
    }

    pub fn historico_arquivo(&self, projeto: &str, caminho: &str) -> Resultado<Vec<historico::Passagem>> {
        historico::de_arquivo(&self.caminho_repo(projeto)?, caminho)
    }

    /// Abre um arquivo do repositório no editor, ou a pasta onde ele está. Nunca executa o arquivo.
    pub fn abrir_arquivo(&self, projeto: &str, caminho: &str, onde: &str) -> Resultado<()> {
        let alvo = historico::arquivo_do_repo(&self.caminho_repo(projeto)?, caminho)?;
        let programas = self.config().programas;
        match onde {
            "editor" if alvo.is_file() => plataforma::abrir_programa(&programas.editor, &alvo),
            "pasta" => plataforma::abrir_programa(&programas.arquivos, alvo.parent().unwrap_or(&alvo)),
            _ => Err(msg("Destino desconhecido.")),
        }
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

    /// Vínculos que um rebase ou amend deixou para trás. Só sugere, nunca troca.
    pub fn vinculos_perdidos(&self, projeto: &str) -> Resultado<Vec<Perdido>> {
        let repo = self.caminho_repo(projeto)?;
        let tarefas = itens::listar(&self.dados(), projeto, Tipo::Tarefa);
        if tarefas.iter().all(|t| t.commits.is_empty()) {
            return Ok(vec![]);
        }
        let todos = historico::todos(&repo)?;
        let mut perdidos = Vec::new();
        for t in tarefas {
            for v in t.commits.iter().filter(|v| !todos.iter().any(|(h, _, _)| itens::mesmo_commit(h, &v.hash))) {
                let data = v.data.as_deref().and_then(|d| DateTime::parse_from_rfc3339(d).ok()).map(|d| d.timestamp());
                let sugestao = todos
                    .iter()
                    .find(|(_, quando, titulo)| Some(*quando) == data && *titulo == v.titulo)
                    .map(|(h, _, _)| h.clone());
                perdidos.push(Perdido {
                    arquivo: t.arquivo.clone(),
                    tarefa: t.titulo.clone(),
                    hash: v.hash.clone(),
                    titulo: v.titulo.clone(),
                    sugestao,
                });
            }
        }
        Ok(perdidos)
    }

    pub fn religar_commit(&self, projeto: &str, arquivo: &str, versao: &str, antigo: &str, novo: &str) -> Resultado<Ligacao> {
        let (hash, data, titulo) = historico::resumo(&self.caminho_repo(projeto)?, novo)?;
        let novo = Vinculo { hash, titulo, data: data_do_commit(data) };
        let _trava = trancar(&self.escrita);
        let (item, anterior) = itens::religar(&self.dados(), projeto, arquivo, versao, antigo, &novo)?;
        Ok(self.lembrar(item, anterior))
    }

    /// O conteúdo anterior fica aqui: a interface só recebe um número.
    fn lembrar(&self, item: Item, anterior: String) -> Ligacao {
        itens::organizar(&self.dados(), &item.projeto);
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

    pub fn revisoes(&self, projeto: &str) -> Resultado<Revisoes> {
        let dados = self.dados();
        let lista = revisoes::ler(&dados, projeto)?;
        let _trava = trancar(&self.escrita);
        Ok(Revisoes { desde: revisar_desde(&dados)?, lista })
    }

    /// Marca (ou desmarca) commits como revisados. Sem `comentario`, mantém o que havia.
    pub fn revisar(&self, projeto: &str, hashes: &[String], revisado: bool, comentario: Option<&str>) -> Resultado<()> {
        let repo = self.caminho_repo(projeto)?;
        let commits = hashes.iter().map(|h| historico::resumo(&repo, h)).collect::<Resultado<Vec<_>>>()?;
        let _trava = trancar(&self.escrita);
        let dados = self.dados();
        for (hash, _, titulo) in commits {
            let antes = revisoes::ler(&dados, projeto)?.into_iter().find(|r| itens::mesmo_commit(&r.hash, &hash));
            let comentario = match comentario {
                Some(c) => c.to_string(),
                None => antes.as_ref().map(|r| r.comentario.clone()).unwrap_or_default(),
            };
            let data = match &antes {
                Some(r) if r.revisado && revisado => r.data.clone(),
                _ => revisado.then(itens::hoje),
            };
            revisoes::gravar(&dados, projeto, &revisoes::Revisao { hash, titulo, data, revisado, comentario })?;
        }
        Ok(())
    }

    pub fn desfazer(&self, numero: u64) -> Resultado<Item> {
        let _trava = trancar(&self.escrita);
        let mut lista = trancar(&self.desfazer);
        let i = lista.iter().position(|d| d.numero == numero).ok_or_else(|| msg("Isso já foi desfeito."))?;
        let d = &lista[i];
        let item = itens::restaurar(&self.dados(), &d.projeto, &d.arquivo, &d.versao_depois, &d.anterior)?;
        itens::organizar(&self.dados(), &d.projeto);
        // Mantém o último número, para não repetir.
        lista[i].versao_depois = String::new();
        Ok(item)
    }

    pub fn fetch(&self, projeto: &str) -> Resultado<String> {
        remoto::fetch(&self.caminho_repo(projeto)?)
    }

    /// Fetch em todos os repos com remoto. Devolve os que falharam.
    pub fn fetch_todos(&self) -> Vec<String> {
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

    // ---- branches, merge e rebase ----

    pub fn ramos(&self, projeto: &str) -> Resultado<ramos::Ramos> {
        ramos::listar(&self.caminho_repo(projeto)?)
    }

    pub fn previa_merge(&self, projeto: &str, branch: &str) -> Resultado<ramos::Previa> {
        ramos::previa_merge(&self.caminho_repo(projeto)?, branch)
    }

    pub fn previa_rebase(&self, projeto: &str, base: Option<&str>) -> Resultado<ramos::Previa> {
        ramos::previa_rebase(&self.caminho_repo(projeto)?, base)
    }

    /// Só roda quando a pessoa clica.
    pub fn operar_ramos(&self, projeto: &str, acao: &ramos::Acao) -> Resultado<String> {
        let repo = self.caminho_repo(projeto)?;
        let _trava = trancar(&self.escrita);
        ramos::operar(&repo, acao)
    }

    /// O texto que a pessoa manda para a IA resolver os conflitos.
    pub fn pedido_conflitos(&self, projeto: &str) -> Resultado<String> {
        let op = ramos::operacao(&self.caminho_repo(projeto)?).filter(|o| !o.conflitos.is_empty()).ok_or_else(|| msg("Não há conflitos para resolver."))?;
        let arquivos = op.conflitos.iter().map(|c| format!("- {c}")).collect::<Vec<_>>().join("\n");
        Ok(format!(
            "Resolva os conflitos do {} entre \"{}\" e \"{}\" nestes arquivos, mantendo a intenção dos dois lados:\n{arquivos}\nSó edite os arquivos: não faça commit, nem continue ou cancele a operação.",
            op.tipo, op.nossa, op.deles
        ))
    }

    pub fn github(&self, projeto: &str) -> Resultado<github::GitHub> {
        let caminho = self.caminho_repo(projeto)?;
        let pagina = git::remoto_principal(&caminho).and_then(|(_, u)| git::pagina_web(&u)).unwrap_or_default();
        let repo = github::repositorio(&pagina).ok_or_else(|| msg("O remoto deste projeto não é do GitHub."))?;
        github::listar("gh", repo)
    }
}

/// O Antigravity não conta o que está fazendo: olha as conversas que cada processo dele tem abertas.
fn ler_antigravity(painel: &mut Painel, origem: &Path) {
    let filhos: Vec<u32> = painel.pais.keys().copied().collect();
    for s in painel.sessoes.iter_mut().filter(|s| s.ferramenta == Ferramenta::Antigravity) {
        let Some(pid) = s.pid else { continue };
        // O programa pode ser só um lançador: vale também o que os filhos dele abriram.
        let arquivos: Vec<PathBuf> = filhos
            .iter()
            .copied()
            .chain([pid])
            .filter(|p| sessoes::descende(*p, pid, &painel.pais))
            .flat_map(plataforma::arquivos_abertos)
            .collect();
        let lidas: Vec<_> = antigravity::abertas(origem, &arquivos).iter().filter_map(|id| antigravity::ler(origem, id)).collect();
        // Com mais de uma, vale a que mais precisa da pessoa.
        if let Some((situacao, nome)) = lidas.into_iter().min_by_key(|l| l.0) {
            s.situacao = situacao;
            s.nome = nome;
        }
    }
}
