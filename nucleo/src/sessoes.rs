//! Quais IAs estão abertas, em que projeto, e que comando abre cada uma.
//! Só lê pasta, situação e nome. As conversas antigas ficam em `conversas.rs`.
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;

use serde::{Deserialize, Serialize};

use crate::config::Programas;
use crate::erro::msg;
use crate::{plataforma, Resultado};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Ferramenta {
    Claude,
    Antigravity,
    Codex,
    Gemini,
    Opencode,
}

pub const FERRAMENTAS: [Ferramenta; 5] =
    [Ferramenta::Claude, Ferramenta::Antigravity, Ferramenta::Codex, Ferramenta::Gemini, Ferramenta::Opencode];

impl Ferramenta {
    pub fn nome(self) -> &'static str {
        match self {
            Ferramenta::Claude => "Claude Code",
            Ferramenta::Antigravity => "Antigravity CLI",
            Ferramenta::Codex => "Codex",
            Ferramenta::Gemini => "Gemini CLI",
            Ferramenta::Opencode => "OpenCode",
        }
    }

    pub(crate) fn chave(self) -> &'static str {
        match self {
            Ferramenta::Claude => "claude",
            Ferramenta::Antigravity => "agy",
            Ferramenta::Codex => "codex",
            Ferramenta::Gemini => "gemini",
            Ferramenta::Opencode => "opencode",
        }
    }

    pub fn programa(self, p: &Programas) -> &str {
        match self {
            Ferramenta::Claude => &p.claude,
            Ferramenta::Antigravity => &p.agy,
            Ferramenta::Codex => &p.codex,
            Ferramenta::Gemini => &p.gemini,
            Ferramenta::Opencode => &p.opencode,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "camelCase")]
pub enum Situacao {
    // Nesta ordem: quem espera a pessoa vem primeiro.
    Esperando,
    Falhou,
    Trabalhando,
    Ociosa,
    Aberta,
    Terminou,
    Parada,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Sessao {
    pub chave: String,
    pub ferramenta: Ferramenta,
    pub ferramenta_nome: &'static str,
    pub nome: Option<String>,
    pub pasta: String,
    pub projeto: Option<String>,
    pub situacao: Situacao,
    pub esperando: Option<String>,
    /// Milissegundos desde 1970.
    pub inicio: Option<i64>,
    pub viva: bool,
    pub conectavel: bool,
    /// Como trazê-la para o app, quando não dá para conectar direto.
    pub instrucao: Option<String>,
    /// Identificador para o `claude attach`. Fica só deste lado.
    #[serde(skip)]
    pub id_anexo: Option<String>,
    #[serde(skip)]
    pub pid: Option<u32>,
    /// Terminal do app que já a mostra.
    pub terminal: Option<u32>,
    /// Identificador da conversa, para retomá-la depois (só o Claude).
    pub sessao_id: Option<String>,
    /// Em quantos lugares a mesma conversa está aberta.
    pub copias: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct Instalada {
    pub ferramenta: Ferramenta,
    pub nome: &'static str,
    pub instalada: bool,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Painel {
    pub sessoes: Vec<Sessao>,
    /// Aplicativos de IA abertos, sem como saber o projeto.
    pub apps: Vec<String>,
    pub ferramentas: Vec<Instalada>,
    pub aviso: Option<String>,
    /// Pai de cada processo, para achar o terminal em que uma sessão roda.
    #[serde(skip)]
    pub pais: HashMap<u32, u32>,
}

/// `pid` é `ancestral` ou descende dele.
pub fn descende(pid: u32, ancestral: u32, pais: &HashMap<u32, u32>) -> bool {
    let mut atual = Some(pid);
    // O limite evita girar para sempre se um pid for reaproveitado no meio da leitura.
    for _ in 0..64 {
        match atual {
            Some(p) if p == ancestral => return true,
            Some(p) => atual = pais.get(&p).copied(),
            None => return false,
        }
    }
    false
}

#[derive(Debug, Clone, Default)]
pub struct Processo {
    pub pid: u32,
    pub pai: Option<u32>,
    pub nome: String,
    pub args: Vec<String>,
    pub pasta: Option<PathBuf>,
}

pub fn id_valido(id: &str) -> bool {
    !id.is_empty() && !id.starts_with('-') && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// Lê a saída de `claude agents --json --all`.
pub fn do_claude(json: &str) -> Resultado<Vec<Sessao>> {
    let lista: Vec<serde_json::Value> = serde_json::from_str(json).map_err(|_| msg("Resposta inesperada do Claude Code."))?;
    Ok(lista
        .iter()
        .filter_map(|s| {
            let texto = |c: &str| s[c].as_str().filter(|v| !v.is_empty());
            let pasta = texto("cwd")?.to_string();
            let sessao = texto("sessionId").or_else(|| texto("id"))?;
            let pid = s["pid"].as_u64().and_then(|p| u32::try_from(p).ok());
            let esperando = texto("waitingFor").map(str::to_string);
            let situacao = match (texto("state"), texto("status")) {
                _ if esperando.is_some() => Situacao::Esperando,
                (Some("blocked"), _) | (_, Some("waiting")) => Situacao::Esperando,
                (Some("failed"), _) => Situacao::Falhou,
                (Some("working"), _) | (_, Some("busy")) => Situacao::Trabalhando,
                (Some("done"), _) => Situacao::Terminou,
                (Some("stopped"), _) => Situacao::Parada,
                (_, Some("idle")) => Situacao::Ociosa,
                _ => Situacao::Aberta,
            };
            let segundo_plano = texto("kind") == Some("background");
            let id_anexo = texto("id").filter(|i| segundo_plano && id_valido(i)).map(str::to_string);
            Some(Sessao {
                sessao_id: texto("sessionId").filter(|i| id_valido(i)).map(str::to_string),
                copias: 1,
                chave: format!("claude:{sessao}"),
                ferramenta: Ferramenta::Claude,
                ferramenta_nome: Ferramenta::Claude.nome(),
                // Sem nome ainda, o Claude repete o identificador.
                nome: texto("name").filter(|n| Some(*n) != texto("id")).map(str::to_string),
                pasta,
                projeto: None,
                situacao,
                esperando,
                inicio: s["startedAt"].as_i64(),
                viva: pid.is_some() || matches!(situacao, Situacao::Trabalhando | Situacao::Esperando),
                conectavel: id_anexo.is_some(),
                instrucao: id_anexo
                    .is_none()
                    .then(|| "Aberta em outro terminal. Para continuar aqui, saia dela com /exit e use Nova sessão > Retomar a última. Ou digite /bg nela, que gasta um pouco mais.".to_string()),
                id_anexo,
                pid,
                terminal: None,
            })
        })
        .collect())
}

/// Nome do programa, olhando através de `node script.js`.
fn qual(p: &Processo) -> Option<Ferramenta> {
    let limpo = |s: &str| {
        let base = s.rsplit(['/', '\\']).next().unwrap_or(s);
        base.strip_suffix(".exe").or_else(|| base.strip_suffix(".js")).or_else(|| base.strip_suffix(".mjs")).unwrap_or(base).to_string()
    };
    let mut nome = limpo(&p.nome);
    let mut resto = p.args.iter().skip(1);
    if matches!(nome.as_str(), "node" | "bun" | "deno" | "MainThread") {
        nome = limpo(resto.find(|a| !a.starts_with('-'))?);
    }
    let ferramenta = match nome.as_str() {
        "agy" => Ferramenta::Antigravity,
        "codex" => Ferramenta::Codex,
        "gemini" => Ferramenta::Gemini,
        "opencode" => Ferramenta::Opencode,
        // O Claude é lido pelo comando oficial, não pelos processos.
        _ => return None,
    };
    // Servidores de apoio não são uma conversa.
    let servidor = p.args.iter().skip(1).any(|a| matches!(a.as_str(), "serve" | "server" | "app-server" | "daemon" | "mcp" | "acp"));
    (!servidor).then_some(ferramenta)
}

pub fn de_processos(processos: &[Processo]) -> Vec<Sessao> {
    processos
        .iter()
        .filter_map(|p| {
            let ferramenta = qual(p)?;
            // Um programa que se relança conta uma vez só.
            if processos.iter().any(|o| Some(o.pid) == p.pai && qual(o) == Some(ferramenta)) {
                return None;
            }
            let pasta = p.pasta.as_ref()?.to_string_lossy().into_owned();
            Some(Sessao {
                sessao_id: None,
                copias: 1,
                chave: format!("{}:{}", ferramenta.chave(), p.pid),
                ferramenta,
                ferramenta_nome: ferramenta.nome(),
                nome: None,
                pasta,
                projeto: None,
                situacao: Situacao::Aberta,
                esperando: None,
                inicio: None,
                viva: true,
                conectavel: false,
                instrucao: Some("Aberta em outro terminal. Para continuar aqui, feche-a lá e use Retomar.".into()),
                id_anexo: None,
                pid: Some(p.pid),
                terminal: None,
            })
        })
        .collect()
}

pub fn apps(processos: &[Processo]) -> Vec<String> {
    let conhecidos = [
        ("claude-desktop", "Claude Desktop"),
        ("antigravity", "Antigravity"),
        ("zed", "Zed"),
        ("zed-editor", "Zed"),
        ("cursor", "Cursor"),
    ];
    let mut achados: Vec<String> = conhecidos
        .iter()
        .filter(|(n, _)| {
            processos.iter().any(|p| {
                let base = p.nome.strip_suffix(".exe").unwrap_or(&p.nome);
                base.eq_ignore_ascii_case(n) || p.args.first().is_some_and(|a| a.contains(&format!("/{n}/")))
            })
        })
        .map(|(_, rotulo)| rotulo.to_string())
        .collect();
    achados.sort();
    achados.dedup();
    achados
}

/// Processos da própria pessoa, com a pasta em que cada um está.
pub fn processos() -> Vec<Processo> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
    let Ok(mut sistema) = System::new() else { return vec![] };
    let oque = ProcessRefreshKind::nothing()
        .with_cmd(UpdateKind::Always)
        .with_cwd(UpdateKind::Always)
        .with_exe(UpdateKind::Always)
        .with_user(UpdateKind::Always)
        .without_tasks();
    sistema.refresh_processes_specifics(ProcessesToUpdate::All, true, oque);
    let eu = sysinfo::get_current_pid().ok().and_then(|p| sistema.process(p)).and_then(|p| p.user_id().cloned());
    sistema
        .processes()
        .values()
        .filter(|p| p.user_id() == eu.as_ref())
        .map(|p| Processo {
            pid: p.pid().as_u32(),
            pai: p.parent().map(|x| x.as_u32()),
            nome: p
                .exe()
                .and_then(|e| e.file_name())
                .map_or_else(|| p.name().to_string_lossy().into_owned(), |n| n.to_string_lossy().into_owned()),
            args: p.cmd().iter().map(|a| a.to_string_lossy().into_owned()).collect(),
            pasta: p.cwd().map(Path::to_path_buf),
        })
        .collect()
}

fn consultar_claude(programa: &str) -> Resultado<Vec<Sessao>> {
    let mut comando = plataforma::comando_de(programa)?;
    comando.args(["agents", "--json", "--all"]).stdin(Stdio::null());
    plataforma::preparar_comando(&mut comando);
    let saida = comando.output().map_err(|e| msg(format!("Não consegui consultar o Claude Code: {e}")))?;
    if !saida.status.success() {
        return Err(msg("Esta versão do Claude Code não lista as sessões. Atualize-a."));
    }
    do_claude(&String::from_utf8_lossy(&saida.stdout))
}

/// A que projeto pertence uma pasta: o repositório mais específico que a contém.
pub fn projeto_de<'a>(pasta: &str, repos: &'a [(String, String)]) -> Option<&'a str> {
    let pasta = Path::new(pasta);
    repos
        .iter()
        .filter(|(_, caminho)| pasta.starts_with(caminho))
        .max_by_key(|(_, caminho)| caminho.len())
        .map(|(id, _)| id.as_str())
}

/// `repos` é a lista de (id, caminho).
pub fn detectar(programas: &Programas, repos: &[(String, String)]) -> Painel {
    let ferramentas: Vec<Instalada> = FERRAMENTAS
        .iter()
        .map(|f| Instalada { ferramenta: *f, nome: f.nome(), instalada: plataforma::achar_programa(f.programa(programas)).is_some() })
        .collect();
    let lista = processos();
    let mut sessoes = de_processos(&lista);
    let mut aviso = None;
    if ferramentas[0].instalada {
        match consultar_claude(&programas.claude) {
            Ok(s) => sessoes.extend(s),
            Err(e) => aviso = Some(e.to_string()),
        }
    }
    for s in &mut sessoes {
        s.projeto = projeto_de(&s.pasta, repos).map(str::to_string);
    }
    // Encerradas antigas não interessam: ficam as 10 mais recentes.
    sessoes.sort_by_key(|s| (!s.viva, s.situacao, std::cmp::Reverse(s.inicio), s.chave.clone()));
    let mut mortas = 0;
    sessoes.retain(|s| {
        mortas += usize::from(!s.viva);
        s.viva || mortas <= 10
    });
    let pais = lista.iter().filter_map(|p| Some((p.pid, p.pai?))).collect();
    Painel { sessoes, apps: apps(&lista), ferramentas, aviso, pais }
}

/// Argumentos para começar uma conversa nova, com um pedido opcional.
/// `fundo` só existe no Claude: a sessão sobrevive ao app, mas gasta um pouco mais.
pub fn args_nova(f: Ferramenta, pedido: Option<&str>, worktree: bool, fundo: bool) -> Vec<String> {
    let mut args: Vec<String> = Vec::new();
    let mut juntar = |a: &[&str]| args.extend(a.iter().map(|s| s.to_string()));
    match f {
        Ferramenta::Claude => {
            if fundo {
                juntar(&["--bg"]);
            }
            juntar(&pedido.into_iter().collect::<Vec<_>>());
            if worktree {
                juntar(&["--worktree"]);
            }
        }
        Ferramenta::Antigravity => juntar(&pedido.map_or(vec![], |p| vec!["--prompt-interactive", p])),
        Ferramenta::Codex => juntar(&pedido.into_iter().collect::<Vec<_>>()),
        Ferramenta::Gemini => juntar(&pedido.map_or(vec![], |p| vec!["--prompt-interactive", p])),
        Ferramenta::Opencode => juntar(&pedido.map_or(vec![], |p| vec!["--prompt", p])),
    }
    args
}

/// Argumentos para continuar a última conversa daquela pasta.
pub fn args_retomar(f: Ferramenta) -> Vec<String> {
    let args: &[&str] = match f {
        Ferramenta::Claude => &["--continue"],
        Ferramenta::Antigravity => &["--continue"],
        Ferramenta::Codex => &["resume", "--last"],
        Ferramenta::Gemini => &["--resume", "latest"],
        Ferramenta::Opencode => &["--continue"],
    };
    args.iter().map(|s| s.to_string()).collect()
}

/// Continua uma conversa específica.
pub fn args_conversa(f: Ferramenta, sessao: &str) -> Vec<String> {
    let opcao = match f {
        Ferramenta::Claude | Ferramenta::Gemini => "--resume",
        Ferramenta::Antigravity => "--conversation",
        Ferramenta::Codex => "resume",
        Ferramenta::Opencode => "--session",
    };
    vec![opcao.into(), sessao.into()]
}

/// A mesma conversa em dois processos vira um item só, preferindo o que está no app.
pub fn juntar_copias(sessoes: &mut Vec<Sessao>) {
    let mut saida: Vec<Sessao> = Vec::new();
    for s in sessoes.drain(..) {
        match saida.iter_mut().find(|o| o.chave == s.chave) {
            Some(o) => {
                let copias = o.copias + s.copias;
                if o.terminal.is_none() && s.terminal.is_some() {
                    *o = s;
                }
                o.copias = copias;
            }
            None => saida.push(s),
        }
    }
    *sessoes = saida;
}

/// O identificador que o `claude --bg` mostra ao criar a sessão.
pub fn id_criado(saida: &str) -> Option<String> {
    // Tira cores e movimentos de cursor antes de procurar.
    let mut limpo = String::new();
    let mut escape = false;
    for c in saida.chars() {
        if escape {
            escape = !c.is_ascii_alphabetic();
        } else if c == '\u{1b}' {
            escape = true;
        } else {
            limpo.push(c);
        }
    }
    let depois = limpo.rsplit_once("backgrounded · ")?.1;
    let id: String = depois.chars().take_while(|c| c.is_ascii_alphanumeric()).collect();
    (id_valido(&id) && id.len() >= 4).then_some(id)
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn interpreta_o_claude() {
        let json = r#"[
          {"pid":1,"cwd":"/r/a","kind":"interactive","startedAt":5,"sessionId":"s1","status":"busy"},
          {"id":"7c5dcf5d","cwd":"/r/a/sub","kind":"background","sessionId":"s2","name":"teste","state":"blocked"},
          {"id":"--x","cwd":"/r/b","kind":"background","sessionId":"s3","state":"done"},
          {"cwd":"/r/b"}
        ]"#;
        let s = do_claude(json).unwrap();
        assert_eq!(s.len(), 3);
        assert_eq!((s[0].situacao, s[0].viva, s[0].conectavel), (Situacao::Trabalhando, true, false));
        assert!(s[0].instrucao.as_ref().unwrap().contains("/bg"));
        assert_eq!((s[1].situacao, s[1].conectavel), (Situacao::Esperando, true));
        assert!(!s[2].conectavel, "identificador que pareceria uma opção é recusado");
    }

    #[test]
    fn acha_processos_e_o_projeto_mais_especifico() {
        let p = |pid, pai, nome: &str, args: &[&str], pasta: &str| Processo {
            pid,
            pai,
            nome: nome.into(),
            args: args.iter().map(|s| s.to_string()).collect(),
            pasta: Some(pasta.into()),
        };
        let lista = [
            p(10, None, "agy", &["agy"], "/r/a"),
            p(11, Some(10), "agy", &["agy"], "/r/a"),
            p(12, None, "node", &["node", "--no-warnings", "/usr/bin/gemini"], "/r/a/dentro"),
            p(13, None, "codex", &["codex", "app-server"], "/r/a"),
            p(14, None, "node", &["node", "server.js"], "/r/a"),
            p(15, None, "claude", &["claude"], "/r/a"),
        ];
        let s = de_processos(&lista);
        assert_eq!(s.iter().map(|s| s.chave.as_str()).collect::<Vec<_>>(), ["agy:10", "gemini:12"]);
        let repos = [("a".to_string(), "/r/a".to_string()), ("d".to_string(), "/r/a/dentro".to_string())];
        assert_eq!(projeto_de("/r/a/dentro", &repos), Some("d"));
        assert_eq!(projeto_de("/r/a/x", &repos), Some("a"));
        assert_eq!(projeto_de("/r/abc", &repos), None);
    }

    #[test]
    fn le_o_id_criado() {
        let saida = "Starting background service…\n\u{1b}[32mbackgrounded\u{1b}[0m · 7c5dcf5d · nome\n  claude agents\n";
        assert_eq!(id_criado(saida).as_deref(), Some("7c5dcf5d"));
        assert_eq!(id_criado("Workspace not trusted"), None);
    }
}
