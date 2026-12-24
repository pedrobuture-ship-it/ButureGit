use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchInfo {
    pub nome: String,
    pub ultimo_commit: i64,
    pub upstream: Option<String>,
    pub situacao: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoInfo {
    /// Nome da pasta do projeto dentro de `dados/`.
    pub id: String,
    pub nome: String,
    pub caminho: String,
    pub branch: Option<String>,
    pub commits: u64,
    pub ultimo_commit: Option<i64>,
    pub alteracoes: u32,
    pub sem_push: u32,
    pub atras: u32,
    pub remoto: Option<String>,
    pub pagina: Option<String>,
    pub branches: Vec<BranchInfo>,
    pub worktrees: Vec<String>,
    pub ultimo_fetch: Option<i64>,
    pub primeiro_commit: Option<String>,
    pub erro: Option<String>,
    pub tarefas_abertas: u32,
    pub tarefas_total: u32,
    pub notas: u32,
    /// Arquivos na aba Documentos.
    pub documentos: u32,
    /// Commits novos ainda não marcados como revisados.
    pub a_revisar: u32,
    /// As notas ficam na ButureGitNotes do repositório.
    pub notas_no_repo: bool,
    /// Mudanças das notas que ainda não saíram deste PC.
    pub notas_pendentes: u32,
    pub notas_problema: Option<String>,
    /// O remoto tem notas que ainda não foram trazidas para este PC.
    pub notas_no_remoto: bool,
    /// Ainda há a cópia das notas feita ao ativar.
    pub notas_copia: bool,
    pub favorito: bool,
    /// Caminho do repositório principal, quando este é um worktree ligado.
    #[serde(skip)]
    pub principal: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Tipo {
    Tarefa,
    Nota,
}

impl Tipo {
    pub fn pasta(self) -> &'static str {
        match self {
            Tipo::Tarefa => "tarefas",
            Tipo::Nota => "notas",
        }
    }
}

/// Um commit ligado a uma tarefa.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Vinculo {
    /// Pode ser um hash curto, quando escrito à mão ou por uma IA.
    pub hash: String,
    pub titulo: String,
    /// Data do autor (RFC 3339). Serve para reencontrar o commit depois de um rebase.
    pub data: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub projeto: String,
    pub tipo: Tipo,
    pub arquivo: String,
    pub titulo: String,
    pub prioridade: String,
    pub status: String,
    pub prazo: Option<String>,
    pub branch: Option<String>,
    pub criada: Option<String>,
    pub concluida: Option<String>,
    pub commits: Vec<Vinculo>,
    /// Sessão de IA a que a tarefa foi entregue.
    pub sessao: Option<String>,
    pub corpo: String,
    pub versao: String,
    /// Preenchido quando o arquivo está com formato inválido: o app não o sobrescreve.
    pub aviso: Option<String>,
}

/// Um item que está na lixeira do sistema.
#[derive(Debug, Clone, Serialize)]
pub struct Excluido {
    /// Identifica o item na lixeira, sem expor o caminho.
    pub chave: String,
    /// Segundos desde 1970.
    pub quando: i64,
    pub item: Item,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Edicao {
    pub titulo: String,
    pub prioridade: String,
    pub status: String,
    pub prazo: Option<String>,
    pub branch: Option<String>,
    pub corpo: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Orfao {
    pub id: String,
    pub nome: String,
    pub caminho: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Panorama {
    pub repos: Vec<RepoInfo>,
    pub orfaos: Vec<Orfao>,
    pub varrido_em: i64,
}
