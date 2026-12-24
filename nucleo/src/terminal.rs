//! Terminais dentro do app (pseudo-terminal). Não sabe nada sobre a interface:
//! entrega os bytes a quem abriu.
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;

use crate::erro::msg;
use crate::Resultado;

/// Variáveis que fariam uma IA aberta aqui pensar que roda dentro de outra sessão,
/// caso o app tenha sido iniciado a partir de uma.
const DA_SESSAO_PAI: [&str; 8] = [
    "CLAUDECODE",
    "CLAUDE_CODE_ENTRYPOINT",
    "CLAUDE_CODE_SSE_PORT",
    "CLAUDE_CODE_SESSION_ID",
    "CLAUDE_CODE_CHILD_SESSION",
    "CLAUDE_CODE_EXECPATH",
    "CLAUDE_CODE_MESSAGING_SOCKET",
    "AI_AGENT",
];
/// Quanto da saída fica guardado para ler o que o programa disse ao terminar.
const CAUDA: usize = 16 * 1024;

#[derive(Debug, Clone)]
pub struct Comando {
    pub programa: String,
    pub args: Vec<String>,
    pub pasta: PathBuf,
}

/// O que identifica um terminal para a interface.
#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub id: u32,
    /// Sessão que ele mostra, para não abrir a mesma duas vezes.
    pub chave: Option<String>,
    pub projeto: Option<String>,
    pub titulo: String,
    pub pid: Option<u32>,
    /// Fechar o app encerra o que está aqui (uma conexão a segundo plano, não).
    pub encerra_ao_fechar: bool,
    /// Terminal comum, com o shell da pessoa.
    pub shell: bool,
}

pub enum Evento {
    Dados(Vec<u8>),
    Saiu { codigo: u32, fim: String },
}

/// O que a interface recebe de um terminal.
#[derive(Debug, Clone, Serialize)]
#[serde(tag = "tipo", rename_all = "camelCase")]
pub enum Mensagem {
    Dados { base64: String },
    /// `continuar` traz a sessão a que se conectar em seguida (`claude --bg`).
    Saiu { codigo: u32, continuar: Option<String> },
}

impl Mensagem {
    pub fn dados(bytes: &[u8]) -> Mensagem {
        Mensagem::Dados { base64: B64.encode(bytes) }
    }
}

/// Uma IA trabalhando redesenha a tela sem parar (animação, cronômetro); parada, fica quieta. É o que dá para
/// saber das que não contam o que estão fazendo.
#[derive(Debug, Default, Clone, Copy)]
struct Atividade {
    teclado: Option<Instant>,
    saida: Option<Instant>,
    /// Começo da sequência de saídas sem pausa.
    inicio: Option<Instant>,
}

/// Saída com intervalos até isto é uma sequência só.
const PAUSA: Duration = Duration::from_millis(1500);
/// O que aparece logo depois de uma tecla é eco dela.
const ECO: Duration = Duration::from_secs(1);
/// Quanto a sequência precisa durar para contar como trabalho.
const FIRME: Duration = Duration::from_secs(2);

fn ha_menos(quando: Option<Instant>, agora: Instant, prazo: Duration) -> bool {
    quando.is_some_and(|q| agora.saturating_duration_since(q) < prazo)
}

/// O próprio terminal responde a perguntas do programa (posição do cursor, foco): não é a pessoa digitando.
fn resposta_do_terminal(dados: &[u8]) -> bool {
    dados.starts_with(b"\x1b[") && dados.last().is_some_and(|c| b"RcntIO".contains(c))
}

impl Atividade {
    fn mexeu(&mut self, agora: Instant) {
        self.teclado = Some(agora);
    }

    fn saiu(&mut self, agora: Instant) {
        if !ha_menos(self.saida, agora, PAUSA) {
            self.inicio = None;
        }
        self.saida = Some(agora);
        if self.inicio.is_none() && !ha_menos(self.teclado, agora, ECO) {
            self.inicio = Some(agora);
        }
    }

    fn trabalhando(&self, agora: Instant) -> bool {
        ha_menos(self.saida, agora, FIRME)
            && self.inicio.zip(self.saida).is_some_and(|(i, s)| s.saturating_duration_since(i) >= FIRME)
    }
}

struct Terminal {
    info: Info,
    atividade: Arc<Mutex<Atividade>>,
    master: Box<dyn MasterPty + Send>,
    /// Quem escreve é uma thread própria: um programa parado não trava o app, e a
    /// ordem das teclas se mantém.
    escrita: Sender<Vec<u8>>,
    matar: Box<dyn ChildKiller + Send + Sync>,
}

#[derive(Default)]
pub struct Terminais {
    mapa: Arc<Mutex<HashMap<u32, Terminal>>>,
    ultimo: AtomicU32,
}

fn trancar<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn tamanho(colunas: u16, linhas: u16) -> PtySize {
    PtySize { cols: colunas.clamp(2, 1000), rows: linhas.clamp(2, 1000), pixel_width: 0, pixel_height: 0 }
}

/// Quem está recebendo as teclas. Vê até programas de outro usuário (`sudo`).
#[cfg(unix)]
fn em_primeiro_plano(master: &(dyn MasterPty + Send)) -> Option<u32> {
    master.process_group_leader().and_then(|p| u32::try_from(p).ok())
}

#[cfg(not(unix))]
fn em_primeiro_plano(_: &(dyn MasterPty + Send)) -> Option<u32> {
    None
}

impl Terminais {
    pub fn abrir(
        &self,
        comando: &Comando,
        mut info: Info,
        colunas: u16,
        linhas: u16,
        receber: impl Fn(Evento) + Send + 'static,
    ) -> Resultado<Info> {
        let falha = |o: &str, e: &dyn std::fmt::Display| msg(format!("{o}: {e}"));
        let par = native_pty_system()
            .openpty(tamanho(colunas, linhas))
            .map_err(|e| falha("Não consegui abrir um terminal", &e))?;
        let mut c = CommandBuilder::new(&comando.programa);
        c.args(&comando.args);
        c.cwd(&comando.pasta);
        for nome in DA_SESSAO_PAI {
            c.env_remove(nome);
        }
        c.env("TERM", "xterm-256color");
        c.env("COLORTERM", "truecolor");
        let mut filho = par
            .slave
            .spawn_command(c)
            .map_err(|e| falha(&format!("Não consegui abrir \"{}\"", comando.programa), &e))?;
        // Sem isto a leitura nunca vê o fim quando o programa sai.
        drop(par.slave);
        let mut leitura = par.master.try_clone_reader().map_err(|e| falha("Terminal sem leitura", &e))?;
        let mut saida = par.master.take_writer().map_err(|e| falha("Terminal sem escrita", &e))?;
        let (escrita, teclas) = channel::<Vec<u8>>();
        std::thread::spawn(move || {
            while let Ok(dados) = teclas.recv() {
                if saida.write_all(&dados).and_then(|()| saida.flush()).is_err() {
                    break;
                }
            }
        });

        info.id = self.ultimo.fetch_add(1, Ordering::Relaxed) + 1;
        info.pid = filho.process_id();
        let atividade = Arc::new(Mutex::new(Atividade::default()));
        let terminal = Terminal {
            info: info.clone(),
            atividade: atividade.clone(),
            master: par.master,
            escrita,
            matar: filho.clone_killer(),
        };
        trancar(&self.mapa).insert(info.id, terminal);

        let (mapa, id) = (self.mapa.clone(), info.id);
        std::thread::spawn(move || {
            let mut bloco = [0u8; 16 * 1024];
            let mut cauda: Vec<u8> = Vec::new();
            loop {
                match leitura.read(&mut bloco) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        trancar(&atividade).saiu(Instant::now());
                        cauda.extend_from_slice(&bloco[..n]);
                        if cauda.len() > CAUDA {
                            cauda.drain(..cauda.len() - CAUDA);
                        }
                        receber(Evento::Dados(bloco[..n].to_vec()));
                    }
                }
            }
            let codigo = filho.wait().map_or(1, |s| s.exit_code());
            trancar(&mapa).remove(&id);
            receber(Evento::Saiu { codigo, fim: String::from_utf8_lossy(&cauda).into_owned() });
        });
        Ok(info)
    }

    pub fn escrever(&self, id: u32, dados: &[u8]) -> Resultado<()> {
        trancar(&self.mapa)
            .get(&id)
            .inspect(|t| {
                if !resposta_do_terminal(dados) {
                    trancar(&t.atividade).mexeu(Instant::now());
                }
            })
            .and_then(|t| t.escrita.send(dados.to_vec()).ok())
            .ok_or_else(|| msg("Este terminal já foi encerrado."))
    }

    pub fn redimensionar(&self, id: u32, colunas: u16, linhas: u16) -> Resultado<()> {
        if let Some(t) = trancar(&self.mapa).get(&id) {
            // Redesenhar por causa do tamanho novo também não é trabalho.
            trancar(&t.atividade).mexeu(Instant::now());
            t.master.resize(tamanho(colunas, linhas)).map_err(|e| msg(e.to_string()))?;
        }
        Ok(())
    }

    pub fn fechar(&self, id: u32) {
        if let Some(mut t) = trancar(&self.mapa).remove(&id) {
            let _ = t.matar.kill();
        }
    }

    /// Terminais em que algo se perde ao fechar. Um shell parado no prompt não conta.
    pub fn ocupados(&self, pais: &HashMap<u32, u32>) -> Vec<u32> {
        trancar(&self.mapa)
            .values()
            .filter(|t| t.info.encerra_ao_fechar)
            .filter(|t| {
                !t.info.shell
                    || em_primeiro_plano(t.master.as_ref()).is_some_and(|p| Some(p) != t.info.pid)
                    || pais.values().any(|pai| Some(*pai) == t.info.pid)
            })
            .map(|t| t.info.id)
            .collect()
    }

    /// Terminais cuja tela está mudando sozinha agora.
    pub fn trabalhando(&self) -> Vec<u32> {
        let agora = Instant::now();
        trancar(&self.mapa).values().filter(|t| trancar(&t.atividade).trabalhando(agora)).map(|t| t.info.id).collect()
    }

    pub fn lista(&self) -> Vec<Info> {
        let mut l: Vec<Info> = trancar(&self.mapa).values().map(|t| t.info.clone()).collect();
        l.sort_by_key(|i| i.id);
        l
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    /// Saídas a cada `passo` ms, de `de` até `ate`.
    fn animar(a: &mut Atividade, zero: Instant, de: u64, ate: u64, passo: u64) {
        for ms in (de..=ate).step_by(passo as usize) {
            a.saiu(zero + Duration::from_millis(ms));
        }
    }

    #[test]
    fn animacao_continua_conta_como_trabalho_e_para_quando_ela_para() {
        let (mut a, zero) = (Atividade::default(), Instant::now());
        let em = |ms| zero + Duration::from_millis(ms);
        animar(&mut a, zero, 0, 1000, 100);
        assert!(!a.trabalhando(em(1100)), "um redesenho curto ainda não é trabalho");
        animar(&mut a, zero, 1100, 5000, 100);
        assert!(a.trabalhando(em(5100)));
        assert!(!a.trabalhando(em(8000)));
    }

    #[test]
    fn digitar_e_saidas_soltas_nao_contam() {
        let (mut a, zero) = (Atividade::default(), Instant::now());
        for ms in (0..6000).step_by(200) {
            a.mexeu(zero + Duration::from_millis(ms));
            a.saiu(zero + Duration::from_millis(ms + 20));
        }
        assert!(!a.trabalhando(zero + Duration::from_millis(6000)));
        let mut b = Atividade::default();
        animar(&mut b, zero, 0, 12_000, 3000);
        assert!(!b.trabalhando(zero + Duration::from_millis(12_100)));
    }

    #[test]
    fn mexer_no_meio_do_trabalho_nao_interrompe_e_respostas_do_terminal_sao_ignoradas() {
        let (mut a, zero) = (Atividade::default(), Instant::now());
        a.mexeu(zero);
        animar(&mut a, zero, 100, 4000, 100);
        a.mexeu(zero + Duration::from_millis(4050));
        animar(&mut a, zero, 4100, 4500, 100);
        assert!(a.trabalhando(zero + Duration::from_millis(4600)));
        assert!(resposta_do_terminal(b"\x1b[12;40R") && resposta_do_terminal(b"\x1b[I"));
        assert!(!resposta_do_terminal(b"a") && !resposta_do_terminal(b"\x1b[A") && !resposta_do_terminal(b"\r"));
    }
}
