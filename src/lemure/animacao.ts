/** O lêmure em pixel art: monta cada quadro a partir das poses, com olhos, respiração e cauda feitos aqui. */

export const LADO = 128;
/** A mesma ordem das poses em `poses.png` (ferramentas/mascote/pixel.py). */
export const POSES = [
  'parado', 'ansioso-a', 'ansioso-b', 'acena-a', 'acena-b', 'feliz-a', 'feliz-b', 'triste', 'sono-bocejo', 'sono-dormindo',
  'danca-a', 'danca-b', 'danca-c', 'apanhou', 'tonto',
  'codar-a', 'codar-b', 'fala-a', 'fala-b', 'aponta-lado', 'aponta-cima', 'aponta-baixo', 'caderno',
] as const;
export type Pose = (typeof POSES)[number];
export type Estado =
  | 'parado' | 'codando' | 'ansioso' | 'chamando' | 'feliz' | 'triste' | 'sonolento' | 'dancando' | 'apanhou' | 'tonto'
  | 'piscadela' | 'surpreso' | 'assobio' | 'falando' | 'apontaLado' | 'apontaCima' | 'apontaBaixo' | 'caderno';

/** O recorte da cabeça em cada estado (canto de cima, à esquerda), para mostrar só o rosto. */
export const ROSTO_LADO = 48;
export const ROSTO: Partial<Record<Estado, [number, number]>> = {
  parado: [24, 6], apontaLado: [27, 6], caderno: [29, 6], codando: [22, 27], sonolento: [24, 4], apanhou: [21, 10], tonto: [22, 6],
};

type Ponto = [x: number, y: number];
type Olhos = 'normal' | 'meio' | 'fechado' | 'apertado' | 'giro' | 'aflito';

/** Cauda é o que fica à direita desta linha (pontos [y, x]). */
const CAUDA: [number, number][] = [[0, 84], [54, 84], [75, 92], [88, 99], [110, 100], [116, 95], [122, 85], [128, 76]];
const OLHOS: [Ponto, Ponto] = [[40, 32], [55, 32]];
/** Sentado ao notebook: o computador não sobe e desce com a respiração. */
const CODANDO: Detalhe = { olhos: [[39, 53], [53, 53]], lenco: false, folga: 4, respiro: [74] };

interface Detalhe {
  olhos?: [Ponto, Ponto] | null;
  parada?: boolean;
  lenco?: boolean;
  /** Quanto a linha da cauda vai para a direita. */
  folga?: number;
  /** As linhas que somem ao respirar. */
  respiro?: [number, number?];
}

/**
 * O que cada pose tem de diferente. `parada`: a cauda não se separa do corpo, porque um braço passa na frente dela
 * (balançando, abriria um buraco) ou porque ele está abraçado a ela.
 */
const DETALHES: Partial<Record<Pose, Detalhe>> = {
  'acena-b': { parada: true },
  'feliz-a': { parada: true, lenco: false },
  'sono-bocejo': { olhos: [[41, 28], [56, 28]] },
  'sono-dormindo': { olhos: null, parada: true, lenco: false },
  'danca-a': { olhos: [[40, 32], [56, 32]] },
  'danca-b': { parada: true },
  'danca-c': { parada: true },
  apanhou: { olhos: [[37, 38], [52, 37]] },
  tonto: { olhos: [[37, 38], [52, 33]], parada: true },
  // Olhando de frente, os olhos ficam um pouco à direita.
  'aponta-lado': { olhos: [[43, 32], [59, 32]] },
  caderno: { olhos: [[44, 32], [61, 32]] },
  'codar-a': CODANDO,
  'codar-b': CODANDO,
};

interface Camadas { corpo: Uint8ClampedArray; rabo: Uint8ClampedArray }

function limite(y: number) {
  const i = CAUDA.findIndex(([ay]) => ay >= y);
  if (i <= 0) return CAUDA[0][1];
  const [y0, x0] = CAUDA[i - 1];
  const [y1, x1] = CAUDA[i];
  return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
}

/** Separa cada pose em corpo e cauda. `atlas` é o RGBA de `poses.png`, com as poses lado a lado. */
export function separar(atlas: Uint8ClampedArray): Record<Pose, Camadas> {
  const largura = LADO * POSES.length;
  return Object.fromEntries(
    POSES.map((pose, n) => {
      const corpo = new Uint8ClampedArray(LADO * LADO * 4);
      const rabo = new Uint8ClampedArray(LADO * LADO * 4);
      const parada = DETALHES[pose]?.parada;
      const folga = DETALHES[pose]?.folga ?? 0;
      for (let y = 0; y < LADO; y++) {
        const borda = parada ? LADO : limite(y) + folga;
        for (let x = 0; x < LADO; x++) {
          const de = (y * largura + n * LADO + x) * 4;
          (x > borda ? rabo : corpo).set(atlas.subarray(de, de + 4), (y * LADO + x) * 4);
        }
        // A cauda continua um pouco por baixo do braço, para não abrir buraco quando balança.
        for (let x = 1; x < LADO; x++) {
          const i = (y * LADO + x) * 4;
          if (!rabo[i + 3] || !corpo[i - 1]) continue;
          for (let k = 1; k <= 4 && x - k >= 0 && corpo[i - k * 4 + 3]; k++) rabo.set(rabo.subarray(i, i + 4), i - k * 4);
        }
      }
      return [pose, { corpo, rabo }];
    }),
  ) as Record<Pose, Camadas>;
}

export interface Quadro {
  pose: Pose;
  /** Fase da respiração e da cauda, de 0 a 1. */
  fase: number;
  balanco: number;
  olhos: Olhos;
  /** Para onde as pupilas vão, de -2 a 2 pixels. */
  olhar: Ponto;
  /** Deslocamento do corpo todo. */
  dx: number;
  dy: number;
  /** Fecha só o primeiro olho. */
  piscadela?: boolean;
}

const PRETO = [0, 0, 0, 255];
const BRANCO = [255, 255, 255, 255];
const AMBAR = [236, 148, 34, 255];
const AMBAR_ESCURO = [178, 94, 24, 255];
/** A cor das manchas do rosto: pálpebra tirada do pixel de cima saía branca em algumas poses. */
const PALPEBRA = [80, 72, 73, 255];
const CLARO = [202, 195, 178, 255];

function ponto(tela: Uint8ClampedArray, x: number, y: number, cor: ArrayLike<number>) {
  if (x >= 0 && x < LADO && y >= 0 && y < LADO) tela.set(cor, (y * LADO + x) * 4);
}

function olho(tela: Uint8ClampedArray, [x, y]: Ponto, tipo: Olhos, [gx, gy]: Ponto, lado: number, fase: number) {
  if (tipo === 'giro') {
    const a = fase * Math.PI * 4 * lado;
    [gx, gy] = [Math.round(Math.cos(a) * 2), Math.round(Math.sin(a) * 2)];
  }
  const pupila = tipo === 'aflito' ? 1.5 : 2.6;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      if (dx * dx + dy * dy > 20.25) continue;
      let cor: ArrayLike<number> = dy < 2 ? AMBAR : AMBAR_ESCURO;
      if (tipo === 'fechado' || tipo === 'apertado' || (tipo === 'meio' && dy < 0)) cor = PALPEBRA;
      else if ((dx - gx) ** 2 + (dy - gy) ** 2 <= pupila ** 2) cor = PRETO;
      ponto(tela, x + dx, y + dy, cor);
    }
  }
  if (tipo === 'fechado') for (let dx = -3; dx <= 3; dx++) ponto(tela, x + dx, y + 1, PRETO);
  else if (tipo === 'apertado') {
    // > <
    for (let d = -3; d <= 3; d++) ponto(tela, x + lado * (Math.abs(d) - 1), y + d, CLARO);
  } else if (tipo !== 'meio') ponto(tela, x + gx - 1, y + gy - 1, BRANCO);
}

/** Desloca as linhas acima de `linha` um pixel para baixo, sumindo com a linha `linha`. */
function afundar(tela: Uint8ClampedArray, linha: number) {
  tela.copyWithin(LADO * 4, 0, linha * LADO * 4);
  tela.fill(0, 0, LADO * 4);
}

export function desenhar(camadas: Record<Pose, Camadas>, q: Quadro): Uint8ClampedArray {
  const { rabo } = camadas[q.pose];
  const corpo = camadas[q.pose].corpo.slice();
  const detalhe = DETALHES[q.pose];
  const olhos = detalhe?.olhos === undefined ? OLHOS : detalhe.olhos;
  olhos?.forEach((p, i) => olho(corpo, p, q.piscadela && i === 0 ? 'fechado' : q.olhos, q.olhar, i === 0 ? 1 : -1, q.fase));
  const onda = (atraso: number) => Math.sin(2 * Math.PI * (q.fase - atraso));

  // A ponta do lenço balança.
  if ((detalhe?.lenco ?? true) && onda(0.15) > 0.3) {
    for (let y = 58; y >= 42; y--) corpo.copyWithin(((y + 1) * LADO + 71) * 4, (y * LADO + 71) * 4, (y * LADO + 84) * 4);
  }
  const [peito, bracos] = detalhe?.respiro ?? [80, 122];
  if (onda(0) > 0) afundar(corpo, peito);
  if (bracos && onda(0.12) > 0) afundar(corpo, bracos);

  const tela = new Uint8ClampedArray(LADO * LADO * 4);
  for (let y = 0; y < LADO; y++) {
    const altura = Math.max(0, (118 - y) / 96);
    // A ponta chega depois da base.
    const desvio = Math.round(q.balanco * altura * onda(0.35 * altura));
    for (let x = 0; x < LADO; x++) {
      const i = (y * LADO + x) * 4;
      const c = x - desvio;
      if (corpo[i + 3]) tela.set(corpo.subarray(i, i + 4), i);
      else if (c >= 0 && c < LADO) tela.set(rabo.subarray((y * LADO + c) * 4, (y * LADO + c) * 4 + 4), i);
    }
  }
  if (!q.dx && !q.dy) return tela;
  const movida = new Uint8ClampedArray(tela.length);
  for (let y = 0; y < LADO; y++) {
    // Ao pular, a última linha se repete: a cintura não pode soltar da borda.
    const de = Math.min(LADO - 1, y - q.dy);
    if (de < 0) continue;
    for (let x = Math.max(0, q.dx); x < Math.min(LADO, LADO + q.dx); x++) {
      movida.set(tela.subarray((de * LADO + x - q.dx) * 4, (de * LADO + x - q.dx) * 4 + 4), (y * LADO + x) * 4);
    }
  }
  return movida;
}

const SIMBOLOS = [['  #', ' # ', '#  ', ' # ', '  #'], ['##', '# ', '# ', '# ', '##'], ['  #', '  #', ' # ', '#  ', '#  '], ['#  ', ' # ', '  #', ' # ', '#  ']];
const NOTA = ['  ##', '  # ', '  # ', '### ', '### '];
const EXCLAMA = ['##', '##', '##', '  ', '##'];
const Z = ['#####', '   # ', '  #  ', ' #   ', '#####'];
const ESTRELA = ['  #  ', '  #  ', '#####', ' ### ', ' # # '];

function carimbo(tela: Uint8ClampedArray, desenho: string[], x: number, y: number, cor: number[]) {
  desenho.forEach((linha, dy) => [...linha].forEach((c, dx) => c === '#' && ponto(tela, x + dx, y + dy, cor)));
}

/** O olhar (em pixels da grade) para um ponteiro a `dx`, `dy` pixels da tela do meio dos olhos. */
export function olharPara(dx: number, dy: number): Ponto {
  const d = Math.hypot(dx, dy) || 1;
  const forca = Math.min(1, d / 120) * 2.4;
  const c = (v: number) => Math.max(-2, Math.min(2, Math.round((v / d) * forca)));
  return [c(dx), c(dy)];
}

/** O quadro de um estado aos `t` milissegundos dele. */
export function quadro(camadas: Record<Pose, Camadas>, estado: Estado, t: number, olhar: Ponto = [0, 0], bpm = 120) {
  // O relógio do desenho pode vir um pouco antes do clique que trocou de estado.
  t = Math.max(0, t);
  const q: Quadro = { pose: 'parado', fase: (t % 2640) / 2640, balanco: 3.2, olhos: 'normal', olhar, dx: 0, dy: 0 };
  const pisca = t % 3600;
  if (pisca > 3300) q.olhos = pisca > 3390 && pisca < 3500 ? 'fechado' : 'meio';
  const alterna = (cada: number, ...poses: Pose[]) => poses[Math.floor(t / cada) % poses.length];

  if (estado === 'falando') {
    // Boca aberta e fechada em ritmo de fala, com uma pausa entre as frases.
    q.pose = t % 2200 > 1800 ? 'fala-b' : alterna(150, 'fala-a', 'fala-b', 'fala-a', 'fala-a', 'fala-b');
  } else if (estado === 'apontaLado') {
    q.pose = 'aponta-lado';
  } else if (estado === 'apontaCima') {
    q.pose = 'aponta-cima';
  } else if (estado === 'apontaBaixo') {
    q.pose = 'aponta-baixo';
  } else if (estado === 'caderno') {
    q.pose = 'caderno';
  } else if (estado === 'codando') {
    // Digita em rajadas; na pausa levanta o olho para o mouse.
    const pausa = t % 3400 > 2700;
    Object.assign(q, { pose: pausa ? 'codar-a' : alterna(130, 'codar-a', 'codar-b'), fase: (t % 1100) / 1100, balanco: 2.4 });
    if (!pausa) q.olhar = [t % 900 < 450 ? -2 : -1, 1];
  } else if (estado === 'piscadela') {
    q.piscadela = true;
  } else if (estado === 'surpreso') {
    q.olhos = 'aflito';
    q.dy = t < 260 ? -Math.round(Math.sin((t / 260) * Math.PI) * 4) : 0;
  } else if (estado === 'ansioso') {
    Object.assign(q, { pose: alterna(1600, 'ansioso-a', 'ansioso-b'), fase: (t % 900) / 900, balanco: 3.6 });
    if (q.olhos === 'normal') q.olhos = 'aflito';
    q.dx = t % 1600 < 300 ? Math.floor(t / 70) % 2 : 0;
  } else if (estado === 'chamando') {
    Object.assign(q, { pose: alterna(280, 'acena-a', 'acena-b'), fase: (t % 1400) / 1400, dy: Math.floor(t / 280) % 2 ? -1 : 0 });
  } else if (estado === 'feliz') {
    const salto = (t % 520) / 520;
    Object.assign(q, { pose: alterna(520, 'feliz-a', 'feliz-b'), fase: salto, balanco: 4, dy: -Math.round(Math.sin(salto * Math.PI) * 3) });
  } else if (estado === 'triste') {
    Object.assign(q, { pose: 'triste', fase: (t % 4200) / 4200, balanco: 1.2, olhos: q.olhos === 'fechado' ? 'fechado' : 'meio' });
    q.olhar = [olhar[0], 2];
  } else if (estado === 'sonolento') {
    const bocejando = t % 14000 < 2600;
    Object.assign(q, { pose: bocejando ? 'sono-bocejo' : 'sono-dormindo', fase: (t % 4400) / 4400, balanco: 1.5, olhos: 'meio', olhar: [0, 1] });
  } else if (estado === 'dancando') {
    const batida = 60000 / bpm;
    const fase = (t % batida) / batida;
    const pose = (['danca-a', 'danca-b', 'danca-a', 'danca-c'] as const)[Math.floor(t / batida) % 4];
    Object.assign(q, { pose, fase, balanco: 4.5, dy: -Math.round(Math.sin(fase * Math.PI) * 3) });
  } else if (estado === 'apanhou') {
    Object.assign(q, { pose: 'apanhou', olhos: 'apertado', dx: t < 280 ? (Math.floor(t / 70) % 2 ? 3 : -3) : 0, balanco: 0 });
  } else if (estado === 'tonto') {
    Object.assign(q, { pose: 'tonto', fase: (t % 1300) / 1300, olhos: 'giro', dx: Math.round(Math.sin(t / 260) * 3), balanco: 4 });
  }

  const tela = desenhar(camadas, q);
  if (estado === 'codando') {
    for (let i = 0; i < 3; i++) {
      const volta = Math.floor(t / 1500 + i / 3);
      const p = (t / 1500 + i / 3) % 1;
      const cor = volta % 2 ? [142, 203, 255, 255] : [108, 203, 95, 255];
      carimbo(tela, SIMBOLOS[(volta + i) % SIMBOLOS.length], Math.round(6 + i * 7 + p * 4), Math.round(72 - p * 36), cor);
    }
  }
  if (estado === 'sonolento' && q.pose === 'sono-dormindo') {
    for (let i = 0; i < 3; i++) {
      const p = ((t / 2400 + i / 3) % 1);
      carimbo(tela, Z, Math.round(78 + p * 22), Math.round(30 - p * 26), [142, 203, 255, 255]);
    }
  }
  if (estado === 'surpreso') carimbo(tela, EXCLAMA, 80, 8, [255, 211, 53, 255]);
  if (estado === 'assobio') {
    for (let i = 0; i < 2; i++) {
      const p = (t / 900 + i / 2) % 1;
      carimbo(tela, NOTA, Math.round(20 - p * 14), Math.round(44 - p * 24), [142, 203, 255, 255]);
    }
  }
  if (estado === 'tonto') {
    for (let i = 0; i < 3; i++) {
      const a = t / 220 + (i * Math.PI * 2) / 3;
      carimbo(tela, ESTRELA, Math.round(48 + Math.cos(a) * 26 + q.dx), Math.round(12 + Math.sin(a) * 7), [255, 211, 53, 255]);
    }
  }
  return tela;
}
