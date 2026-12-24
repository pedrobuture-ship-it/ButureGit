//! O que a aba Documentos pede. A interface só fala em projeto e nome de arquivo, nunca em caminho.
use std::collections::HashMap;
use std::fs::File;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use serde::Serialize;

use super::{trancar, Servico};
use crate::dados::documentos::{self, Documento, Especie};
use crate::dados::{self, anexos};
use crate::erro::msg;
use crate::{midia, plataforma, Resultado};

const MINIATURAS: &str = ".miniaturas";
const QUADROS: &str = ".quadros";

/// Cópias em andamento.
#[derive(Default)]
pub struct Envios {
    proximo: AtomicU32,
    copiando: Mutex<HashMap<u32, Arc<AtomicBool>>>,
    recebendo: Mutex<HashMap<u32, Arc<Mutex<Recebendo>>>>,
}

struct Recebendo {
    parcial: PathBuf,
    arquivo: File,
    pasta: PathBuf,
    nome: String,
    total: u64,
    feito: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct Progresso {
    pub id: u32,
    pub nome: String,
    pub feito: u64,
    pub total: u64,
    pub fim: bool,
    pub erro: Option<String>,
}

fn como_dados(mime: &str, bytes: &[u8]) -> String {
    format!("data:{mime};base64,{}", B64.encode(bytes))
}

/// O arquivo como o navegador o mostra, se for uma imagem que ele entende e não for grande demais.
fn imagem_direta(arquivo: &Path, limite: u64) -> Option<String> {
    let tamanho = std::fs::metadata(arquivo).ok()?.len();
    if documentos::extensao(&arquivo.to_string_lossy()) == "svg" {
        // Dentro de <img> o SVG não roda script.
        return (tamanho <= limite.min(2 * 1024 * 1024)).then(|| std::fs::read(arquivo).ok()).flatten().map(|b| como_dados("image/svg+xml", &b));
    }
    if tamanho > limite {
        return None;
    }
    let bytes = std::fs::read(arquivo).ok()?;
    let (_, mime) = anexos::tipo_da_imagem(&bytes)?;
    Some(como_dados(mime, &bytes))
}

fn tempo(segundos: f64) -> String {
    let s = segundos as u64;
    format!("{}:{:02}", s / 60, s % 60)
}

impl Servico {
    /// A pasta de documentos de um projeto que está na lista.
    fn pasta_documentos(&self, projeto: &str) -> Resultado<PathBuf> {
        self.repo(projeto)?;
        documentos::pasta(&self.dados(), projeto)
    }

    /// Nome das cópias que o app gera de um documento (miniatura e quadros).
    fn chave_documento(&self, projeto: &str, nome: &str) -> Resultado<(PathBuf, PathBuf, String)> {
        let dados = self.dados();
        let arquivo = documentos::caminho(&dados, projeto, nome)?;
        let meta = std::fs::metadata(&arquivo)?;
        let chave = format!("{nome}-{}-{}", meta.len(), documentos::modificado(&meta));
        Ok((arquivo, dados::pasta_base(&dados, projeto)?, chave))
    }

    fn apagar_geradas(base: &Path, chave: &str) {
        let _ = std::fs::remove_file(base.join(MINIATURAS).join(format!("{chave}.jpg")));
        let _ = std::fs::remove_dir_all(base.join(QUADROS).join(chave));
    }

    pub fn documentos(&self, projeto: &str) -> Resultado<Vec<Documento>> {
        documentos::limpar_parciais(&self.pasta_documentos(projeto)?);
        documentos::listar(&self.dados(), projeto)
    }

    /// Copia os arquivos escolhidos, um por vez, avisando o andamento.
    pub fn adicionar_documentos(&self, projeto: &str, origens: Vec<PathBuf>, avisar: impl Fn(Progresso)) -> Resultado<()> {
        let pasta = self.pasta_documentos(projeto)?;
        for origem in origens {
            let id = self.envios.proximo.fetch_add(1, Ordering::Relaxed) + 1;
            let cancelar = Arc::new(AtomicBool::new(false));
            trancar(&self.envios.copiando).insert(id, cancelar.clone());
            let nome = origem.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let total = std::fs::metadata(&origem).map_or(0, |m| m.len());
            let estado = |feito, fim, erro| Progresso { id, nome: nome.clone(), feito, total, fim, erro };
            avisar(estado(0, false, None));
            let resultado = documentos::copiar(&origem, &pasta, &cancelar, |feito, _| avisar(estado(feito, false, None)));
            trancar(&self.envios.copiando).remove(&id);
            let cancelada = cancelar.load(Ordering::Relaxed);
            avisar(estado(total, true, resultado.err().filter(|_| !cancelada).map(|e| e.to_string())));
        }
        Ok(())
    }

    /// Começa a receber um arquivo arrastado ou colado, que chega em pedaços.
    pub fn iniciar_documento(&self, projeto: &str, nome: &str, total: u64) -> Resultado<u32> {
        let pasta = self.pasta_documentos(projeto)?;
        let (parcial, arquivo) = documentos::temporario(&pasta)?;
        let id = self.envios.proximo.fetch_add(1, Ordering::Relaxed) + 1;
        let novo = Recebendo { parcial, arquivo, pasta, nome: nome.into(), total, feito: 0 };
        trancar(&self.envios.recebendo).insert(id, Arc::new(Mutex::new(novo)));
        Ok(id)
    }

    fn recebendo(&self, id: u32) -> Resultado<Arc<Mutex<Recebendo>>> {
        trancar(&self.envios.recebendo).get(&id).cloned().ok_or_else(|| msg("Cópia cancelada."))
    }

    pub fn pedaco_documento(&self, id: u32, bytes: &[u8]) -> Resultado<()> {
        let envio = self.recebendo(id)?;
        let mut r = trancar(&envio);
        let feito = r.feito + bytes.len() as u64;
        let resultado = if feito > r.total { Err(msg("O arquivo mudou durante o envio.")) } else { r.arquivo.write_all(bytes).map_err(Into::into) };
        if resultado.is_err() {
            drop(r);
            self.cancelar_documento(id);
            return resultado;
        }
        r.feito = feito;
        Ok(())
    }

    pub fn concluir_documento(&self, id: u32) -> Resultado<String> {
        let envio = self.recebendo(id)?;
        let r = trancar(&envio);
        if r.feito != r.total {
            drop(r);
            self.cancelar_documento(id);
            return Err(msg("O arquivo chegou incompleto."));
        }
        let nome = documentos::concluir(&r.parcial, &r.pasta, &r.nome);
        if nome.is_err() {
            let _ = std::fs::remove_file(&r.parcial);
        }
        trancar(&self.envios.recebendo).remove(&id);
        nome
    }

    pub fn cancelar_documento(&self, id: u32) {
        if let Some(c) = trancar(&self.envios.copiando).get(&id) {
            c.store(true, Ordering::Relaxed);
        }
        if let Some(envio) = trancar(&self.envios.recebendo).remove(&id) {
            let _ = std::fs::remove_file(&trancar(&envio).parcial);
        }
    }

    pub fn renomear_documento(&self, projeto: &str, nome: &str, novo: &str) -> Resultado<String> {
        let (_, base, chave) = self.chave_documento(projeto, nome)?;
        let _trava = trancar(&self.escrita);
        let novo_nome = documentos::renomear(&self.dados(), projeto, nome, novo)?;
        if novo_nome != nome {
            Self::apagar_geradas(&base, &chave);
        }
        Ok(novo_nome)
    }

    pub fn fixar_documento(&self, projeto: &str, nome: &str, valor: bool) -> Resultado<()> {
        self.repo(projeto)?;
        let _trava = trancar(&self.escrita);
        documentos::fixar(&self.dados(), projeto, nome, valor)
    }

    /// Manda para a lixeira do sistema. O arquivo que a pessoa escolheu ao adicionar não é tocado.
    pub fn excluir_documento(&self, projeto: &str, nome: &str) -> Resultado<()> {
        let (arquivo, base, chave) = self.chave_documento(projeto, nome)?;
        let _trava = trancar(&self.escrita);
        plataforma::enviar_para_lixeira(&arquivo)?;
        Self::apagar_geradas(&base, &chave);
        documentos::esquecer(&self.dados(), projeto, nome)
    }

    /// Miniatura para a grade; `None` mostra o ícone do tipo.
    pub fn miniatura_documento(&self, projeto: &str, nome: &str) -> Resultado<Option<String>> {
        let (arquivo, base, chave) = self.chave_documento(projeto, nome)?;
        let especie = documentos::especie(nome);
        if !matches!(especie, Especie::Imagem | Especie::Video) {
            return Ok(None);
        }
        let guardada = base.join(MINIATURAS).join(format!("{chave}.jpg"));
        if let Ok(bytes) = std::fs::read(&guardada) {
            return Ok(Some(como_dados("image/jpeg", &bytes)));
        }
        let svg = documentos::extensao(nome) == "svg";
        let inicio = (especie == Especie::Video).then_some(1.0);
        // Vídeo com menos de um segundo não tem quadro no segundo 1.
        let feita = (!svg).then(|| midia::quadro(&arquivo, inicio, 320).or_else(|| inicio.and_then(|_| midia::quadro(&arquivo, None, 320)))).flatten();
        match feita {
            Some(bytes) => {
                let _ = dados::gravar_atomico(&guardada, &bytes);
                Ok(Some(como_dados("image/jpeg", &bytes)))
            }
            None => Ok(imagem_direta(&arquivo, 8 * 1024 * 1024)),
        }
    }

    /// A imagem grande, para ver dentro do app.
    pub fn ver_documento(&self, projeto: &str, nome: &str) -> Resultado<String> {
        let arquivo = documentos::caminho(&self.dados(), projeto, nome)?;
        imagem_direta(&arquivo, 30 * 1024 * 1024)
            .or_else(|| midia::quadro(&arquivo, None, 1920).map(|b| como_dados("image/jpeg", &b)))
            .ok_or_else(|| msg("Não consigo mostrar esta imagem aqui. Abra no programa do sistema."))
    }

    pub fn abrir_documento(&self, projeto: &str, nome: &str) -> Resultado<()> {
        let arquivo = documentos::caminho(&self.dados(), projeto, nome)?;
        if !documentos::pode_abrir(nome) {
            return Err(msg("Por segurança, o app não abre este tipo de arquivo. Use \"Mostrar na pasta\"."));
        }
        plataforma::abrir_url(&arquivo.to_string_lossy())
    }

    pub fn mostrar_documentos(&self, projeto: &str) -> Resultado<()> {
        let pasta = self.pasta_documentos(projeto)?;
        std::fs::create_dir_all(&pasta)?;
        plataforma::abrir_programa(&self.config().programas.arquivos, &pasta)
    }

    pub fn caminhos_documentos(&self, projeto: &str, nomes: &[String]) -> Resultado<Vec<String>> {
        if nomes.is_empty() {
            return Err(msg("Escolha ao menos um arquivo."));
        }
        let dados = self.dados();
        nomes.iter().map(|n| Ok(documentos::caminho(&dados, projeto, n)?.to_string_lossy().into_owned())).collect()
    }

    /// Texto para o terminal da IA. Quem aperta Enter é a pessoa.
    pub fn pedido_documentos(&self, projeto: &str, nomes: &[String]) -> Resultado<String> {
        let caminhos = self.caminhos_documentos(projeto, nomes)?;
        let um = caminhos.len() == 1;
        let abertura = if um {
            crate::idioma::escolher("Veja este arquivo:", "Look at this file:")
        } else {
            crate::idioma::escolher("Veja estes arquivos:", "Look at these files:")
        };
        Ok(format!("{abertura}\n{}", caminhos.iter().map(|c| format!("- \"{c}\"")).collect::<Vec<_>>().join("\n")))
    }

    /// Tira imagens espaçadas de um vídeo, para IAs que não o assistem, e devolve o texto para o terminal.
    pub fn quadros_documento(&self, projeto: &str, nome: &str, quantos: u32) -> Resultado<String> {
        let (arquivo, base, chave) = self.chave_documento(projeto, nome)?;
        if documentos::especie(nome) != Especie::Video {
            return Err(msg("Quadros só de vídeos."));
        }
        if !midia::disponivel() {
            return Err(msg("Para tirar quadros preciso do ffmpeg, que não encontrei neste computador."));
        }
        let duracao = midia::duracao(&arquivo).ok_or_else(|| msg("Não consegui ler este vídeo."))?;
        let quantos = quantos.clamp(4, 12);
        let pasta = base.join(QUADROS).join(chave);
        let mut linhas = Vec::new();
        for i in 0..quantos {
            let em = duracao * (f64::from(i) + 0.5) / f64::from(quantos);
            let Some(bytes) = midia::quadro(&arquivo, Some(em), 1280) else { continue };
            let destino = pasta.join(format!("quadro-{:02}.jpg", i + 1));
            dados::gravar_atomico(&destino, &bytes)?;
            linhas.push(format!("- \"{}\" ({})", destino.display(), tempo(em)));
        }
        if linhas.is_empty() {
            return Err(msg("Não consegui tirar quadros deste vídeo."));
        }
        let linhas = linhas.join("\n");
        Ok(if crate::idioma::ingles() {
            format!("Frames from the video \"{nome}\", in order, each with its time:\n{linhas}")
        } else {
            format!("Quadros do vídeo \"{nome}\", em ordem, com o tempo de cada um:\n{linhas}")
        })
    }
}
