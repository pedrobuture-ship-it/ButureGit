import { useEffect, useRef, useState, type PointerEvent as PonteiroReact, type ReactNode } from 'react';
import { Button } from '@fluentui/react-components';
import { Dismiss12Regular } from '@fluentui/react-icons';
import { ler } from '../central';
import { LADO, ROSTO, ROSTO_LADO, olharPara, quadro, separar, type Estado } from '../lemure/animacao';
import poses from '../lemure/poses.png';
import type { Humor, Modo } from '../mascote';
import { tx } from '../i18n';

const ESTADOS: Record<Humor, Estado> = {
  deBoas: 'parado', trabalhando: 'codando', esperando: 'chamando', dormindo: 'sonolento', novaTarefa: 'feliz', feita: 'feliz',
  favorito: 'feliz', recente: 'piscadela', push: 'feliz', erro: 'triste', commit: 'feliz', anotou: 'piscadela', baixou: 'surpreso',
  piscadela: 'piscadela', surpreso: 'surpreso', feliz: 'feliz', bocejo: 'sonolento', assobio: 'assobio', tonto: 'tonto',
  apanhou: 'apanhou', dancando: 'dancando',
};
/** Trabalhando há mais que isto, de vez em quando rói as unhas. */
const DEMORA_MS = 5 * 60_000;

let carregando: Promise<ReturnType<typeof separar>> | null = null;
const camadas = () =>
  (carregando ??= (async () => {
    const img = new Image();
    img.src = poses;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d', { willReadFrequently: true })!;
    c.drawImage(img, 0, 0);
    return separar(c.getImageData(0, 0, img.width, img.height).data);
  })());

let ponteiro: [number, number] | null = null;
// Na captura: o terminal não deixa o evento subir.
window.addEventListener('pointermove', (e) => (ponteiro = [e.clientX, e.clientY]), true);

interface Props {
  humor: Humor;
  modo: Modo;
  tamanho: number;
  /** Só a cabeça, para os lugares pequenos. */
  rosto?: boolean;
  /** Muda a cada reação, para a animação recomeçar. */
  vez?: number;
  /** Trocou de tela ou de aba: dá uma virada de cabeça. */
  virar?: boolean;
  /** Desde quando há uma IA trabalhando. */
  desde?: number | null;
  /** Uma cara escolhida por quem chama (tour, balão), no lugar da do humor. */
  estado?: Estado;
  /** Virado para o outro lado, para apontar para a direita. */
  espelhado?: boolean;
}

export function Mascote({ humor, modo, tamanho, rosto = false, vez = 0, virar = false, desde = null, estado: fixo, espelhado = false }: Props) {
  const tela = useRef<HTMLCanvasElement>(null);
  const lado = rosto ? ROSTO_LADO : LADO;

  useEffect(() => {
    let vivo = true;
    let relogio = 0;
    const quieto = modo === 'desligado' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    void camadas().then((prontas) => {
      if (!vivo) return;
      const inicio = Date.now();
      const pintar = () => {
        const el = tela.current;
        if (!el) return;
        if (!document.hidden) {
          let estado = fixo ?? ESTADOS[humor];
          const agora = Date.now();
          if (estado === 'codando' && desde && agora - desde > DEMORA_MS && agora % 30_000 < 8000) estado = 'ansioso';
          const [ox, oy] = ROSTO[estado] ?? ROSTO.parado!;
          let olhar: [number, number] = [0, 0];
          if (modo === 'animado' && ponteiro) {
            const r = el.getBoundingClientRect();
            const escala = r.width / lado;
            // Do meio dos olhos até o ponteiro.
            const x = rosto ? 23.5 : ox + 23.5;
            const y = rosto ? 26 : oy + 26;
            const dx = ponteiro[0] - (r.left + x * escala);
            olhar = olharPara(espelhado ? -dx : dx, ponteiro[1] - (r.top + y * escala));
          }
          const pixels = new ImageData(new Uint8ClampedArray(quadro(prontas, estado, quieto ? 0 : agora - inicio, olhar)), LADO, LADO);
          const c = el.getContext('2d')!;
          c.clearRect(0, 0, lado, lado);
          c.putImageData(pixels, rosto ? -ox : 0, rosto ? -oy : 0);
          el.dataset.estado = estado;
        }
        if (!quieto) relogio = window.setTimeout(pintar, 60);
      };
      pintar();
    });
    return () => {
      vivo = false;
      window.clearTimeout(relogio);
    };
  }, [humor, modo, vez, desde, rosto, lado, fixo, espelhado]);

  useEffect(() => {
    if (!virar || modo !== 'animado') return;
    const sentido = vez % 2 ? 1 : -1;
    tela.current?.animate?.([{ rotate: '0deg' }, { rotate: `${sentido * 7}deg`, offset: 0.4 }, { rotate: '0deg' }], 450);
  }, [vez, virar, modo]);

  return (
    <canvas
      ref={tela} className={tamanho >= lado ? 'lemure nitido' : 'lemure'} width={lado} height={lado}
      style={{ width: tamanho, height: tamanho, transform: espelhado ? 'scaleX(-1)' : undefined }} aria-hidden
    />
  );
}

const LARGURA_SOLTO = 152;
const ALTURA_SOLTO = 178;
/** Mantém a caixa solta dentro da janela, abaixo da barra de título. */
const dentro = ([x, y]: [number, number]): [number, number] => [
  Math.max(0, Math.min(x, window.innerWidth - LARGURA_SOLTO)),
  Math.max(32, Math.min(y, window.innerHeight - ALTURA_SOLTO)),
];

/**
 * O quadro de fala, como em um jogo: o personagem e o que ele está fazendo. Na lateral aberta fica no lugar;
 * com o menu recolhido vira uma caixa solta, que dá para arrastar.
 */
export function QuadroMascote({ solto, fala, onFechar, children }: { solto: boolean; fala: string; onFechar: () => void; children: ReactNode }) {
  const [lugar, setLugar] = useState<[number, number]>(() => ler('mascote-lugar', [56, window.innerHeight - ALTURA_SOLTO - 8]));
  const [, redesenhar] = useState(0);
  const arrastou = useRef(false);
  const [x, y] = dentro(lugar);

  useEffect(() => {
    const aoMudar = () => redesenhar((n) => n + 1);
    window.addEventListener('resize', aoMudar);
    return () => window.removeEventListener('resize', aoMudar);
  }, []);

  const guardar = (novo: [number, number]) => {
    setLugar(novo);
    localStorage.setItem('mascote-lugar', JSON.stringify(novo));
  };

  const pegar = (e: PonteiroReact) => {
    if (!solto || e.button !== 0) return;
    arrastou.current = false;
    const de = { x: e.clientX, y: e.clientY };
    let onde: [number, number] | null = null;
    const mover = (m: PointerEvent) => {
      // Alguns pixels de folga: um clique tremido ainda é um clique.
      if (!onde && Math.hypot(m.clientX - de.x, m.clientY - de.y) < 5) return;
      arrastou.current = true;
      onde = dentro([x + m.clientX - de.x, y + m.clientY - de.y]);
      setLugar(onde);
    };
    const soltar = () => {
      window.removeEventListener('pointermove', mover, true);
      window.removeEventListener('pointerup', soltar, true);
      window.removeEventListener('pointercancel', soltar, true);
      if (onde) guardar(onde);
    };
    window.addEventListener('pointermove', mover, true);
    window.addEventListener('pointerup', soltar, true);
    window.addEventListener('pointercancel', soltar, true);
  };

  return (
    <div
      className={solto ? 'quadro-mascote solto' : 'quadro-mascote'} role="group" aria-label={tx('Quadro do mascote')}
      style={solto ? { left: x, top: y } : undefined}
      onPointerDown={pegar}
      // O clique que termina um arrasto não bate nele.
      onClickCapture={(e) => {
        if (!arrastou.current) return;
        arrastou.current = false;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <Button
        className="fechar-quadro" size="small" appearance="subtle" icon={<Dismiss12Regular />}
        aria-label={tx('Fechar o quadro do mascote')} title={tx('Fechar (fica só o rosto)')} onClick={onFechar}
      />
      <div className="retrato">{children}</div>
      <div
        className="fala"
        {...(solto && {
          tabIndex: 0, title: tx('Arraste para mover (ou use as setas)'),
          onKeyDown: (e) => {
            const passo = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key];
            if (!passo) return;
            e.preventDefault();
            guardar(dentro([x + passo[0], y + passo[1]]));
          },
        })}
      >
        <strong>Buture</strong>
        <small>{fala}</small>
      </div>
    </div>
  );
}
