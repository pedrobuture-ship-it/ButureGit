//! Os sons do app, sintetizados aqui: nenhum arquivo de áudio. Tudo mono, na mesma escala (dó pentatônica), para
//! dois sons juntos nunca desafinarem. Só gera as amostras; quem toca é o `src-tauri`.
use std::f32::consts::TAU;

pub const TAXA: u32 = 44_100;

/// Os sons curtos. A dança (`danca`) é um laço à parte.
pub const NOMES: [&str; 28] = [
    // Do app.
    "clique", "aba", "liga", "desliga", "pergunta", "ok", "erro", "commit", "push", "chegou", "feita", "nova", "nota",
    "favorito", "chamado", "papel", "carimbo", "gaveta",
    // Do Buture.
    "ai", "opa", "bocejo", "assobio", "tonto", "passos", "papeis", "rasgo", "feliz", "danca",
];

const DO4: f32 = 261.63;
const RE4: f32 = 293.66;
const MI4: f32 = 329.63;
const SOL4: f32 = 392.0;
const LA4: f32 = 440.0;
const DO5: f32 = 523.25;
const RE5: f32 = 587.33;
const MI5: f32 = 659.26;
const SOL5: f32 = 783.99;
const LA5: f32 = 880.0;
const DO6: f32 = 1046.5;

/// Formantes (Hz) de cada vogal, já de uma garganta pequena.
type Vogal = [f32; 2];
const A: Vogal = [1000.0, 1700.0];
const E: Vogal = [620.0, 2400.0];
const I: Vogal = [420.0, 3000.0];
const O: Vogal = [620.0, 1150.0];
const U: Vogal = [430.0, 950.0];

struct Faixa {
    s: Vec<f32>,
    /// O que passa do fim volta para o começo: o laço emenda sem corte.
    volta: bool,
    semente: u32,
}

impl Faixa {
    fn nova(segundos: f32) -> Faixa {
        Faixa { s: vec![0.0; (segundos * TAXA as f32).round() as usize], volta: false, semente: 0x9e37_79b9 }
    }

    /// Soma um trecho; `f` recebe o tempo desde o começo dele.
    fn somar(&mut self, inicio: f32, duracao: f32, mut f: impl FnMut(f32) -> f32) {
        let de = (inicio * TAXA as f32) as usize;
        let total = (duracao * TAXA as f32) as usize;
        for i in 0..total {
            let onde = if self.volta { (de + i) % self.s.len() } else { de + i };
            if onde >= self.s.len() {
                break;
            }
            self.s[onde] += f(i as f32 / TAXA as f32) * bordas(i, total);
        }
    }

    /// Madeira macia: a nota que decai depressa, com um toque de baqueta.
    fn marimba(&mut self, t0: f32, f: f32, ganho: f32) {
        self.somar(t0, 0.9, |t| {
            ganho * ((TAU * f * t).sin() * (-t / 0.16).exp() + 0.22 * (TAU * 3.93 * f * t).sin() * (-t / 0.03).exp())
        });
    }

    /// Sino suave, que fica no ar.
    fn sino(&mut self, t0: f32, f: f32, ganho: f32) {
        self.somar(t0, 1.6, |t| {
            ganho
                * (1.0 - (-t / 0.004).exp())
                * ((TAU * f * t).sin() * (-t / 0.38).exp()
                    + 0.25 * (TAU * 2.0 * f * t).sin() * (-t / 0.2).exp()
                    + 0.08 * (TAU * 3.0 * f * t).sin() * (-t / 0.1).exp())
        });
    }

    /// Chiado filtrado: `centro(t)` em Hz e `forma(t)` de 0 a 1. Papel, passos, gaveta.
    fn chiado(&mut self, t0: f32, dur: f32, q: f32, centro: impl Fn(f32) -> f32, forma: impl Fn(f32) -> f32) {
        let mut x = self.semente;
        let (mut baixo, mut banda) = (0.0f32, 0.0f32);
        self.somar(t0, dur, |t| {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            let ruido = x as f32 / u32::MAX as f32 * 2.0 - 1.0;
            let g = 2.0 * (std::f32::consts::PI * centro(t) / TAXA as f32).sin();
            let alto = ruido - baixo - banda / q;
            banda += g * alto;
            baixo += g * banda;
            banda * forma(t)
        });
        self.semente = x;
    }

    /// Nota que escorrega: `freq(t)` em Hz.
    fn deslize(&mut self, t0: f32, dur: f32, freq: impl Fn(f32) -> f32, forma: impl Fn(f32) -> f32) {
        let mut fase = 0.0f32;
        self.somar(t0, dur, |t| {
            fase = (fase + TAU * freq(t) / TAXA as f32) % TAU;
            fase.sin() * forma(t)
        });
    }

    /// A voz do Buture: harmônicos com o contorno de uma vogal, que pode virar outra no caminho.
    fn voz(&mut self, t0: f32, dur: f32, freq: impl Fn(f32) -> f32, de: Vogal, para: Vogal, ganho: f32) {
        let mut fase = 0.0f32;
        self.somar(t0, dur, |t| {
            let p = t / dur;
            let f = freq(p);
            fase = (fase + TAU * f / TAXA as f32) % TAU;
            let mut soma = 0.0;
            for n in 1..=14 {
                let h = f * n as f32;
                if h > 5200.0 {
                    break;
                }
                let perto = |i: usize, largura: f32, peso: f32| {
                    let centro = de[i] + (para[i] - de[i]) * p;
                    peso / (1.0 + ((h - centro) / largura).powi(2))
                };
                soma += (0.12 / n as f32 + perto(0, 170.0, 1.0) + perto(1, 260.0, 0.35)) * (fase * n as f32).sin();
            }
            ganho * soma * (p * 12.0).min(1.0) * ((1.0 - p) * 5.0).min(1.0)
        });
    }

    /// Um pouco de sala, para nada soar seco.
    fn sala(mut self, quanto: f32) -> Faixa {
        let n = self.s.len();
        let mut molhado = vec![0.0f32; n];
        for (atraso, retorno) in [(1557usize, 0.70f32), (1277, 0.72), (1116, 0.74)] {
            let mut linha = vec![0.0f32; atraso];
            let mut escuro = 0.0f32;
            // No laço, a primeira passada só enche a sala com o fim da música.
            for i in 0..if self.volta { 2 * n } else { n } {
                let saida = linha[i % atraso];
                escuro = saida * 0.55 + escuro * 0.45;
                linha[i % atraso] = self.s[i % n] + escuro * retorno;
                if !self.volta || i >= n {
                    molhado[i % n] += saida / 3.0;
                }
            }
        }
        for (seco, m) in self.s.iter_mut().zip(molhado) {
            *seco += m * quanto;
        }
        self
    }

    /// Tira o nível constante e deixa o pico em `pico`. Fora do laço, as pontas chegam a zero.
    fn pronta(mut self, pico: f32) -> Vec<f32> {
        let media = self.s.iter().sum::<f32>() / self.s.len().max(1) as f32;
        let maior = self.s.iter().fold(1e-6f32, |m, x| m.max((x - media).abs()));
        let total = self.s.len();
        for (i, x) in self.s.iter_mut().enumerate() {
            *x = (*x - media) * pico / maior * if self.volta { 1.0 } else { bordas(i, total) };
        }
        self.s
    }
}

/// Entrada de 2 ms e saída de 12 ms: nenhum som estala ao começar ou acabar.
fn bordas(i: usize, total: usize) -> f32 {
    let (entra, sai) = (TAXA as f32 * 0.002, TAXA as f32 * 0.012);
    (i as f32 / entra).min((total - 1 - i) as f32 / sai).min(1.0)
}

/// As amostras de um som da lista, ou `None` se o nome não existir.
pub fn gerar(nome: &str) -> Option<Vec<f32>> {
    let notas = |dur: f32, lista: &[(f32, f32, f32)], pico: f32| {
        let mut f = Faixa::nova(dur);
        lista.iter().for_each(|&(t, nota, g)| f.marimba(t, nota, g));
        f.sala(0.35).pronta(pico)
    };
    let sinos = |dur: f32, lista: &[(f32, f32, f32)], pico: f32| {
        let mut f = Faixa::nova(dur);
        lista.iter().for_each(|&(t, nota, g)| f.sino(t, nota, g));
        f.sala(0.4).pronta(pico)
    };
    Some(match nome {
        // Uma gota de madeira. É o que mais toca, então é o mais baixo.
        "clique" => {
            let mut f = Faixa::nova(0.07);
            f.deslize(0.0, 0.06, |t| 520.0 + 260.0 * (-t / 0.008).exp(), |t| (-t / 0.012).exp());
            f.pronta(0.11)
        }
        "aba" => {
            let mut f = Faixa::nova(0.16);
            f.marimba(0.0, SOL4, 1.0);
            f.chiado(0.0, 0.03, 1.0, |_| 1800.0, |t| 0.15 * (-t / 0.006).exp());
            f.pronta(0.13)
        }
        "liga" => notas(0.35, &[(0.0, SOL4, 0.7), (0.06, DO5, 1.0)], 0.15),
        "desliga" => notas(0.35, &[(0.0, DO5, 0.8), (0.06, SOL4, 1.0)], 0.14),
        "pergunta" => sinos(0.9, &[(0.0, MI4, 0.9), (0.11, LA4, 0.8)], 0.2),
        "ok" => notas(0.6, &[(0.0, DO5, 0.8), (0.08, MI5, 1.0)], 0.22),
        // Avisa sem assustar: duas notas graves que descem.
        "erro" => notas(0.9, &[(0.0, RE4, 1.0), (0.16, LA4 / 2.0, 1.0)], 0.32),
        "commit" => notas(0.9, &[(0.0, DO4, 0.9), (0.08, SOL4, 0.9), (0.16, DO5, 1.0)], 0.34),
        // Sobe e vai embora com um sopro.
        "push" => {
            let mut f = Faixa::nova(1.5);
            for (i, n) in [DO4, MI4, SOL4, DO5, MI5].into_iter().enumerate() {
                f.marimba(i as f32 * 0.075, n, 0.8);
            }
            f.sino(0.375, SOL5, 0.5);
            f.chiado(0.1, 0.9, 1.2, |t| 500.0 + 2600.0 * t, |t| 0.10 * (t / 0.5).min(1.0) * (1.0 - t / 0.9));
            f.sala(0.45).pronta(0.36)
        }
        "chegou" => sinos(1.3, &[(0.0, SOL5, 0.6), (0.12, MI5, 0.7), (0.24, DO5, 0.9)], 0.3),
        "feita" => {
            let mut f = Faixa::nova(1.7);
            for (i, n) in [DO5, MI5, SOL5, DO6].into_iter().enumerate() {
                f.sino(i as f32 * 0.09, n, 0.7);
            }
            f.marimba(0.0, DO4, 0.9);
            f.marimba(0.36, SOL4, 0.6);
            f.sala(0.5).pronta(0.38)
        }
        "nova" => notas(0.6, &[(0.0, LA4, 0.8), (0.07, RE5, 1.0)], 0.24),
        // Três riscos de lápis e uma notinha.
        "nota" => {
            let mut f = Faixa::nova(0.8);
            for (t0, tom) in [(0.0, 2600.0), (0.10, 3100.0), (0.19, 2400.0)] {
                f.chiado(t0, 0.08, 1.6, move |_| tom, |t| 0.35 * (t / 0.02).min(1.0) * (1.0 - t / 0.08));
            }
            f.marimba(0.30, MI5, 0.6);
            f.sala(0.3).pronta(0.22)
        }
        "favorito" => sinos(1.2, &[(0.0, MI5, 0.7), (0.07, LA5, 0.8)], 0.26),
        // O que mais importa ouvir de longe: uma IA espera a pessoa.
        "chamado" => sinos(1.9, &[(0.0, SOL4, 0.9), (0.18, DO5, 1.0), (0.62, MI5, 0.6)], 0.42),
        "papel" => {
            let mut f = Faixa::nova(0.45);
            for (t0, g, tom) in [(0.0, 0.6, 2100.0), (0.07, 1.0, 1500.0), (0.15, 0.7, 2500.0), (0.22, 0.4, 1200.0)] {
                f.chiado(t0, 0.12, 0.9, move |_| tom, move |t| g * (t / 0.01).min(1.0) * (-t / 0.035).exp());
            }
            f.sala(0.2).pronta(0.2)
        }
        "carimbo" => {
            let mut f = Faixa::nova(1.0);
            f.deslize(0.0, 0.22, |t| 75.0 + 110.0 * (-t / 0.02).exp(), |t| (-t / 0.06).exp());
            f.chiado(0.0, 0.05, 0.8, |_| 900.0, |t| 0.35 * (-t / 0.012).exp());
            f.marimba(0.16, SOL4, 0.35);
            f.marimba(0.24, DO5, 0.4);
            f.sala(0.3).pronta(0.34)
        }
        // Desliza e encosta.
        "gaveta" => {
            let mut f = Faixa::nova(0.8);
            f.chiado(0.0, 0.42, 1.0, |t| 500.0 + 700.0 * t, |t| 0.4 * (t / 0.12).min(1.0) * (1.0 - t / 0.5));
            f.deslize(0.42, 0.18, |t| 90.0 + 80.0 * (-t / 0.02).exp(), |t| 0.8 * (-t / 0.045).exp());
            f.sala(0.25).pronta(0.26)
        }

        "ai" => {
            let mut f = Faixa::nova(0.34);
            f.voz(0.0, 0.28, |p| 560.0 - 170.0 * p, A, I, 1.0);
            f.sala(0.2).pronta(0.3)
        }
        "opa" => {
            let mut f = Faixa::nova(0.45);
            f.voz(0.0, 0.13, |p| 340.0 + 40.0 * p, O, O, 0.9);
            f.voz(0.17, 0.2, |p| 470.0 - 70.0 * p, A, A, 1.0);
            f.sala(0.2).pronta(0.26)
        }
        "feliz" => {
            let mut f = Faixa::nova(0.6);
            for (i, tom) in [420.0, 500.0, 590.0].into_iter().enumerate() {
                f.voz(i as f32 * 0.12, 0.1, move |p| tom + 60.0 * p, I, E, 0.9);
            }
            f.sala(0.25).pronta(0.25)
        }
        "bocejo" => {
            let mut f = Faixa::nova(1.6);
            f.voz(0.0, 1.4, |p| 250.0 + 190.0 * (p * 3.4).min(1.0) - 230.0 * p * p, A, U, 1.0);
            f.chiado(0.0, 1.4, 0.8, |t| 1500.0 - 600.0 * t, |t| 0.10 * (t / 0.4).min(1.0) * (1.0 - t / 1.4));
            f.sala(0.3).pronta(0.2)
        }
        "assobio" => {
            let mut f = Faixa::nova(1.0);
            let sopro = |dur: f32| move |t: f32| (t / 0.04).min(1.0) * ((dur - t) / 0.08).clamp(0.0, 1.0);
            f.deslize(0.0, 0.26, |t| DO6 + 900.0 * t + 8.0 * (TAU * 6.0 * t).sin(), sopro(0.26));
            f.deslize(0.36, 0.42, |t| SOL5 * 1.6 - 900.0 * t + 8.0 * (TAU * 6.0 * t).sin(), sopro(0.42));
            f.sala(0.5).pronta(0.13)
        }
        "tonto" => {
            let mut f = Faixa::nova(1.2);
            f.voz(0.0, 1.0, |p| 380.0 - 120.0 * p + 60.0 * (TAU * 5.0 * p).sin(), U, O, 1.0);
            f.sala(0.35).pronta(0.24)
        }
        "passos" => {
            let mut f = Faixa::nova(1.5);
            for i in 0..5 {
                let (t0, tom) = (i as f32 * 0.25, if i % 2 == 0 { 420.0 } else { 520.0 });
                f.chiado(t0, 0.09, 0.9, move |_| tom, |t| (t / 0.006).min(1.0) * (-t / 0.022).exp());
            }
            f.sala(0.2).pronta(0.13)
        }
        "papeis" => {
            let mut f = Faixa::nova(1.0);
            for (i, tom) in [2200.0, 1600.0, 2600.0, 1900.0].into_iter().enumerate() {
                f.chiado(i as f32 * 0.13, 0.12, 0.9, move |_| tom, |t| 0.7 * (t / 0.02).min(1.0) * (-t / 0.04).exp());
            }
            f.deslize(0.58, 0.16, |t| 100.0 + 70.0 * (-t / 0.02).exp(), |t| 0.6 * (-t / 0.04).exp());
            f.sala(0.2).pronta(0.2)
        }
        "rasgo" => {
            let mut f = Faixa::nova(0.9);
            f.chiado(0.0, 0.16, 1.4, |t| 1500.0 + 9000.0 * t, |t| 0.6 * (t / 0.03).min(1.0) * (1.0 - t / 0.16));
            f.sino(0.18, SOL5, 0.5);
            f.sino(0.26, DO6, 0.5);
            f.sala(0.35).pronta(0.22)
        }
        "danca" => danca(),
        _ => return None,
    })
}

/// O Buture falando: uma sílaba por vogal do texto, sem palavras. O mesmo texto soa sempre igual.
pub fn fala(texto: &str) -> Vec<f32> {
    /// Mais que isto e a boca dele já parou de mexer.
    const SILABAS: usize = 14;
    const PASSO: f32 = 0.105;
    let mut silabas: Vec<(Vogal, bool)> = vec![];
    let mut antes_vogal = false;
    let mut pausa = false;
    for c in texto.to_lowercase().chars() {
        let vogal = match c {
            'a' | 'á' | 'â' | 'ã' | 'à' => Some(A),
            'e' | 'é' | 'ê' => Some(E),
            'i' | 'í' | 'y' => Some(I),
            'o' | 'ó' | 'ô' | 'õ' => Some(O),
            'u' | 'ú' | 'ü' => Some(U),
            _ => None,
        };
        pausa |= matches!(c, '.' | ',' | '!' | '?' | ':' | ';');
        if let (Some(v), false) = (vogal, antes_vogal) {
            silabas.push((v, std::mem::take(&mut pausa) && !silabas.is_empty()));
            if silabas.len() == SILABAS {
                break;
            }
        }
        antes_vogal = vogal.is_some();
    }
    if silabas.is_empty() {
        silabas.push((U, false));
    }
    let pergunta = texto.trim_end().ends_with('?');
    let ultima = silabas.len() - 1;
    let pausas = silabas.iter().filter(|(_, p)| *p).count() as f32;
    let mut f = Faixa::nova(silabas.len() as f32 * PASSO + pausas * 0.09 + 0.25);
    let mut t = 0.0;
    // A melodia da fala passeia pela pentatônica.
    const TONS: [f32; 5] = [MI4, SOL4, RE4, LA4, DO4];
    let mut conta = texto.bytes().fold(7u32, |h, b| h.wrapping_mul(31).wrapping_add(b as u32));
    for (i, (vogal, pausa)) in silabas.into_iter().enumerate() {
        if pausa {
            t += 0.09;
        }
        conta = conta.wrapping_mul(1_103_515_245).wrapping_add(12_345);
        let tom = TONS[(conta >> 16) as usize % TONS.len()] * 1.12;
        let fim = match (i == ultima, pergunta) {
            (true, true) => 1.35,
            (true, false) => 0.8,
            _ => 0.95,
        };
        f.voz(t, if i == ultima { 0.16 } else { 0.085 }, |p| tom * (1.0 + (fim - 1.0) * p), vogal, vogal, 1.0);
        t += PASSO;
    }
    f.sala(0.18).pronta(0.24)
}

/// Lo-fi de quatro compassos a 75 bpm, que emenda no próprio começo.
fn danca() -> Vec<f32> {
    const TEMPO: f32 = 0.8;
    let mut f = Faixa::nova(16.0 * TEMPO);
    f.volta = true;
    // Fá, mi menor, ré menor e dó, com sétimas.
    let acordes: [(f32, [f32; 4]); 4] = [
        (87.31, [174.61, 220.0, DO4, MI4]),
        (82.41, [164.81, 196.0, 246.94, RE4]),
        (73.42, [146.83, 174.61, 220.0, DO4]),
        (65.41, [130.81, 164.81, 196.0, 246.94]),
    ];
    for (c, (baixo, notas)) in acordes.into_iter().enumerate() {
        let t0 = c as f32 * 4.0 * TEMPO;
        for (i, n) in notas.into_iter().enumerate() {
            // Piano elétrico, com um tremor lento, dedilhado de leve.
            f.somar(t0 + i as f32 * 0.03, 4.4 * TEMPO, move |t| {
                let corpo = (TAU * n * t).sin() + 0.3 * (TAU * 2.0 * n * t).sin() * (-t / 0.5).exp();
                0.13 * corpo * (t / 0.02).min(1.0) * (-t / 1.8).exp() * (1.0 + 0.18 * (TAU * 4.2 * t).sin())
            });
        }
        for (batida, forca) in [(0.0, 1.0), (2.5, 0.7)] {
            f.somar(t0 + batida * TEMPO, 1.1, move |t| {
                0.22 * forca * ((TAU * baixo * t).sin() + 0.25 * (TAU * 2.0 * baixo * t).sin()) * (t / 0.01).min(1.0) * (-t / 0.45).exp()
            });
        }
        for (batida, forca) in [(0.0, 1.0), (1.66, 0.45), (2.0, 0.9)] {
            f.deslize(t0 + batida * TEMPO, 0.3, |t| 48.0 + 75.0 * (-t / 0.025).exp(), move |t| 0.34 * forca * (-t / 0.09).exp());
        }
        for batida in [1.0, 3.0] {
            f.chiado(t0 + batida * TEMPO, 0.16, 0.8, |_| 1700.0, |t| 0.22 * (-t / 0.045).exp());
        }
        for meia in 0..8 {
            // O contratempo atrasa um pouco: é o balanço.
            let t = t0 + (meia as f32 / 2.0 + if meia % 2 == 1 { 0.09 } else { 0.0 }) * TEMPO;
            let g = if meia % 2 == 1 { 0.05 } else { 0.035 };
            f.chiado(t, 0.06, 1.2, |_| 6500.0, move |t| g * (-t / 0.014).exp());
        }
    }
    // Uma melodia esparsa, em tempos.
    for (tempo, nota, g) in [
        (0.5, LA4, 0.20), (1.59, DO5, 0.18), (2.0, MI5, 0.16), (4.5, SOL4, 0.18), (5.59, RE5, 0.16), (6.5, DO5, 0.14),
        (8.5, LA4, 0.20), (9.59, DO5, 0.16), (10.0, RE5, 0.18), (11.0, LA5, 0.09), (12.5, SOL4, 0.18), (13.5, MI5, 0.16), (14.59, DO5, 0.14),
    ] {
        f.marimba(tempo * TEMPO, nota, g);
    }
    // E ele cantarola nos fins de frase.
    for (tempo, tom, v) in [(7.0, 440.0, U), (7.59, 392.0, A), (15.0, 523.25, U), (15.59, 440.0, O)] {
        f.voz(tempo * TEMPO, 0.2, move |p| tom * (1.0 - 0.06 * p), v, v, 0.09);
    }
    f.sala(0.3).pronta(0.34)
}
