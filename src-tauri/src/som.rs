//! Toca os sons do núcleo. Uma thread só cuida do áudio: abre a saída no primeiro som e a fecha depois de um tempo
//! em silêncio. Sem placa de som, o app segue mudo, sem erro nenhum.
use std::collections::HashMap;
use std::num::NonZero;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::time::{Duration, Instant};

use buturegit_nucleo::sons;
use rodio::buffer::SamplesBuffer;
use rodio::{DeviceSinkBuilder, MixerDeviceSink, Player, Source};

const SILENCIO: Duration = Duration::from_secs(20);
/// Sem saída de som, não insiste a cada clique.
const TENTAR_DE_NOVO: Duration = Duration::from_secs(30);
/// Sons ao mesmo tempo; além disso, o novo é ignorado.
const JUNTOS: usize = 8;

pub enum Pedido {
    Tocar { som: String, volume: u32 },
    Falar { texto: String, volume: u32 },
    /// Liga a música ou muda o volume dela; `None` para.
    Dancar(Option<u32>),
}

pub struct Som(Sender<Pedido>);

impl Som {
    pub fn novo() -> Som {
        let (envia, recebe) = channel();
        std::thread::spawn(move || cuidar(recebe));
        Som(envia)
    }

    pub fn pedir(&self, p: Pedido) {
        let _ = self.0.send(p);
    }
}

/// O ouvido não é linear: a metade do controle soa como metade. No máximo, dois sons juntos ainda cabem.
fn ganho(volume: u32) -> f32 {
    (volume.min(100) as f32 / 100.0).powi(2) * 1.5
}

#[derive(Default)]
struct Mesa {
    saida: Option<MixerDeviceSink>,
    falhou: Option<Instant>,
    prontos: HashMap<String, SamplesBuffer>,
    tocando: Vec<Player>,
    fala: Option<Player>,
    danca: Option<Player>,
}

fn amostras(s: Vec<f32>) -> SamplesBuffer {
    SamplesBuffer::new(NonZero::new(1).unwrap(), NonZero::new(sons::TAXA).unwrap(), s)
}

impl Mesa {
    fn tocador(&mut self, volume: u32) -> Option<Player> {
        if self.saida.is_none() {
            if self.falhou.is_some_and(|q| q.elapsed() < TENTAR_DE_NOVO) {
                return None;
            }
            match DeviceSinkBuilder::open_default_sink() {
                Ok(mut s) => {
                    s.log_on_drop(false);
                    self.saida = Some(s);
                    self.falhou = None;
                }
                Err(_) => {
                    self.falhou = Some(Instant::now());
                    return None;
                }
            }
        }
        let p = Player::connect_new(self.saida.as_ref()?.mixer());
        p.set_volume(ganho(volume));
        Some(p)
    }

    fn buscar(&mut self, som: &str) -> Option<SamplesBuffer> {
        if !self.prontos.contains_key(som) {
            self.prontos.insert(som.to_string(), amostras(sons::gerar(som)?));
        }
        self.prontos.get(som).cloned()
    }

    fn atender(&mut self, pedido: Pedido) {
        self.tocando.retain(|p| !p.empty());
        match pedido {
            Pedido::Tocar { som, volume } => {
                if volume == 0 || som == "danca" || self.tocando.len() >= JUNTOS {
                    return;
                }
                let Some(s) = self.buscar(&som) else { return };
                if let Some(p) = self.tocador(volume) {
                    p.append(s);
                    self.tocando.push(p);
                }
            }
            Pedido::Falar { texto, volume } => {
                // Uma fala nova cala a anterior.
                self.fala = None;
                if volume == 0 {
                    return;
                }
                if let Some(p) = self.tocador(volume) {
                    p.append(amostras(sons::fala(&texto)));
                    self.fala = Some(p);
                }
            }
            Pedido::Dancar(Some(volume)) if volume > 0 => {
                if let Some(p) = &self.danca {
                    p.set_volume(ganho(volume));
                    return;
                }
                let Some(s) = self.buscar("danca") else { return };
                if let Some(p) = self.tocador(volume) {
                    p.append(s.repeat_infinite().fade_in(Duration::from_millis(400)));
                    self.danca = Some(p);
                }
            }
            Pedido::Dancar(_) => {
                if let Some(p) = self.danca.take() {
                    let cheio = p.volume();
                    for i in (0..12).rev() {
                        p.set_volume(cheio * i as f32 / 12.0);
                        std::thread::sleep(Duration::from_millis(20));
                    }
                }
            }
        }
    }

    fn quieta(&self) -> bool {
        self.danca.is_none() && self.tocando.iter().chain(&self.fala).all(|p| p.empty())
    }
}

fn cuidar(recebe: Receiver<Pedido>) {
    let mut mesa = Mesa::default();
    loop {
        match recebe.recv_timeout(SILENCIO) {
            Ok(p) => mesa.atender(p),
            Err(RecvTimeoutError::Timeout) if mesa.quieta() => {
                mesa.tocando.clear();
                mesa.fala = None;
                mesa.saida = None;
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => return,
        }
    }
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn o_volume_vai_de_nada_ao_maximo() {
        assert_eq!(ganho(0), 0.0);
        assert!(ganho(50) < ganho(100) / 2.0);
        assert_eq!(ganho(900), ganho(100));
    }

    /// Precisa de placa de som; toca com o ganho zerado. `cargo test -p buturegit -- --ignored`
    #[test]
    #[ignore]
    fn a_saida_de_som_abre_e_anda() {
        let mut mesa = Mesa::default();
        let som = mesa.buscar("commit").unwrap();
        let p = mesa.tocador(0).expect("sem saída de som");
        let antes = Instant::now();
        p.append(som);
        p.sleep_until_end();
        let durou = antes.elapsed().as_secs_f32();
        assert!((0.7..2.0).contains(&durou), "durou {durou}");
        assert!(mesa.quieta());
    }
}
