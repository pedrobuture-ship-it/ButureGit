import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { Humor, Modo } from '../mascote';

const TINTA = '#111';

/** Bolinha pintada à mão: borda irregular e riscos que passam um pouco dela. Sempre igual para o mesmo lugar. */
function Olho({ x, y, r }: { x: number; y: number; r: number }) {
  let semente = Math.round(x + y + r);
  const azar = () => (semente = (semente * 16807) % 2147483647) / 2147483647;
  const n = (v: number) => v.toFixed(1);
  const borda = Array.from({ length: 28 }, (_, i) => {
    const a = (i / 28) * Math.PI * 2;
    const q = r * (0.9 + azar() * 0.14);
    return `${n(x + Math.cos(a) * q)},${n(y + Math.sin(a) * q)}`;
  }).join(' ');
  let riscos = '';
  for (let i = 0; i < 9; i++) {
    const h = y - r * 0.8 + (i / 8) * r * 1.6;
    const meio = Math.sqrt(Math.max(0, r * r - (h - y) ** 2));
    riscos += `M${n(x - meio - azar() * r * 0.14)} ${n(h + r * 0.16 * azar())} L${n(x + meio + azar() * r * 0.14)} ${n(h - r * 0.18 * azar())} `;
  }
  return (
    <>
      <polygon points={borda} fill={TINTA} />
      <path d={riscos} stroke={TINTA} strokeWidth={r * 0.15} strokeLinecap="round" fill="none" />
    </>
  );
}

const Traco = ({ d, l = 52 }: { d: string; l?: number }) => (
  <path d={d} fill="none" stroke={TINTA} strokeWidth={l} strokeLinecap="round" strokeLinejoin="round" />
);

function Estrela({ x, y, r }: { x: number; y: number; r: number }) {
  const pontos = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.45 : r;
    return `${(x + Math.cos(a) * q).toFixed(1)},${(y + Math.sin(a) * q).toFixed(1)}`;
  }).join(' ');
  return <polygon points={pontos} fill={TINTA} stroke={TINTA} strokeWidth={28} strokeLinejoin="round" />;
}

const Letra = ({ x, y, tamanho, texto, classe }: { x: number; y: number; tamanho: number; texto: string; classe: string }) => (
  <text className={classe} x={x} y={y} fontSize={tamanho} fontWeight={800} fill={TINTA}>{texto}</text>
);

const CONFETES = ['#ffd335', '#ff5c8a', '#6ccb5f', '#ff5c8a', '#ffd335', '#ffffff', '#6ccb5f', '#b388ff'];

const E = 338;
const D = 686;
const risonho = (x: number, y = 450) => `M${x - 102} ${y} Q${x} ${y - 78} ${x + 102} ${y}`;
const sorriso = 'M410 670 Q512 730 614 670';

const CARAS: Record<Humor, { olhos: ReactNode; boca: ReactNode; extra?: ReactNode }> = {
  deBoas: { olhos: <><Traco d={risonho(E)} /><Traco d={risonho(D)} /></>, boca: <Traco d={sorriso} l={48} /> },
  trabalhando: { olhos: <><Traco d="M262 360 L400 450 L262 540" l={60} /><Traco d="M762 360 L624 450 L762 540" l={60} /></>, boca: <Traco d="M430 690 H594" l={48} /> },
  esperando: {
    olhos: <><Olho x={E} y={460} r={140} /><Olho x={D} y={460} r={140} /></>,
    boca: <circle cx={512} cy={706} r={56} fill={TINTA} />,
    extra: <Letra x={770} y={310} tamanho={240} texto="!" classe="alerta" />,
  },
  dormindo: {
    olhos: <><Traco d="M240 480 H436" l={56} /><Traco d="M588 480 H784" l={56} /></>,
    boca: <circle cx={512} cy={680} r={44} fill={TINTA} />,
    extra: <><Letra x={680} y={330} tamanho={130} texto="z" classe="zzz" /><Letra x={760} y={250} tamanho={190} texto="Z" classe="zzz segundo" /></>,
  },
  novaTarefa: {
    olhos: <><Olho x={E} y={450} r={112} /><Olho x={D} y={450} r={112} /></>,
    boca: <Traco d="M432 700 H592" l={48} />,
    extra: <><Traco d="M230 270 L420 320" /><Traco d="M794 270 L604 320" /></>,
  },
  feita: {
    olhos: <><Traco d="M236 480 L338 376 L440 480" l={60} /><Traco d="M584 480 L686 376 L788 480" l={60} /></>,
    boca: <path d="M380 600 H644 C636 790 388 790 380 600 Z" fill={TINTA} stroke={TINTA} strokeWidth={30} strokeLinejoin="round" />,
    extra: CONFETES.map((cor, i) => {
      const a = (i / CONFETES.length) * Math.PI * 2 + 0.3;
      const destino = { '--dx': `${Math.round(Math.cos(a) * 470)}px`, '--dy': `${Math.round(Math.sin(a) * 470)}px` } as CSSProperties;
      return <rect key={i} className="confete" style={destino} x={484} y={497} width={70} height={38} rx={12} fill={cor} />;
    }),
  },
  favorito: { olhos: <><Estrela x={E} y={440} r={140} /><Estrela x={D} y={440} r={140} /></>, boca: <Traco d="M390 660 Q512 770 634 660" l={48} /> },
  recente: { olhos: <><Olho x={E - 62} y={450} r={104} /><Olho x={D - 62} y={450} r={104} /></>, boca: <Traco d="M380 690 Q450 650 520 690" l={48} /> },
  push: {
    olhos: <><Olho x={E} y={420} r={108} /><Traco d={risonho(D, 420)} /></>,
    boca: <Traco d="M390 660 Q512 780 634 660" l={48} />,
    extra: <Letra x={700} y={880} tamanho={200} texto="🚀" classe="foguete" />,
  },
  erro: {
    olhos: <><Traco d="M268 380 L408 520 M408 380 L268 520" l={56} /><Traco d="M616 380 L756 520 M756 380 L616 520" l={56} /></>,
    boca: <Traco d="M370 720 Q440 660 510 720 T650 720" l={48} />,
  },
  commit: {
    olhos: <><Olho x={E} y={440} r={112} /><Traco d={risonho(D)} /></>,
    boca: <Traco d={sorriso} l={48} />,
    extra: <><circle className="nota" cx={820} cy={770} r={62} fill={TINTA} /><Traco d="M820 708 V620" l={36} /></>,
  },
  anotou: {
    olhos: <><Traco d={risonho(E)} /><Traco d={risonho(D)} /></>,
    boca: <Traco d="M420 680 Q512 720 604 680" l={48} />,
    extra: <Letra x={720} y={880} tamanho={190} texto="✎" classe="nota" />,
  },
  baixou: {
    olhos: <><Olho x={E} y={440} r={120} /><Olho x={D} y={440} r={120} /></>,
    boca: <Traco d={sorriso} l={48} />,
    extra: <Letra x={730} y={880} tamanho={220} texto="↓" classe="nota" />,
  },
  piscadela: { olhos: <><Olho x={E} y={440} r={112} /><Traco d={risonho(D)} /></>, boca: <Traco d={sorriso} l={48} /> },
  surpreso: { olhos: <><Olho x={E} y={440} r={120} /><Olho x={D} y={440} r={120} /></>, boca: <ellipse cx={512} cy={700} rx={60} ry={74} fill={TINTA} /> },
  feliz: {
    olhos: <><Traco d={risonho(E)} l={60} /><Traco d={risonho(D)} l={60} /></>,
    boca: <path d="M392 620 H632 C624 770 400 770 392 620 Z" fill={TINTA} stroke={TINTA} strokeWidth={30} strokeLinejoin="round" />,
  },
  bocejo: {
    olhos: <><Traco d="M238 440 Q338 500 438 440" /><Traco d="M586 440 Q686 500 786 440" /></>,
    boca: <ellipse cx={512} cy={710} rx={92} ry={112} fill={TINTA} />,
  },
  assobio: {
    olhos: <><Olho x={E + 30} y={400} r={96} /><Olho x={D + 30} y={400} r={96} /></>,
    boca: <circle cx={590} cy={690} r={46} fill="none" stroke={TINTA} strokeWidth={42} />,
    extra: <Letra x={730} y={720} tamanho={200} texto="♪" classe="nota" />,
  },
  tonto: {
    olhos: (
      <>
        <Traco d="M338 450 a28 28 0 1 1 28 28 a58 58 0 1 1 -58 -58 a90 90 0 1 1 90 90" l={36} />
        <Traco d="M686 450 a28 28 0 1 1 28 28 a58 58 0 1 1 -58 -58 a90 90 0 1 1 90 90" l={36} />
      </>
    ),
    boca: <Traco d="M370 710 Q440 660 510 710 T650 710" l={48} />,
  },
};

/** `vez` muda a cada reação, para a animação recomeçar mesmo que a cara seja a mesma. */
export function Mascote({ humor, vez = 0, virar = false, modo, tamanho }: { humor: Humor; vez?: number; virar?: boolean; modo: Modo; tamanho: number }) {
  const rosto = useRef<SVGGElement>(null);
  const [piscando, setPiscando] = useState(false);
  const cara = CARAS[humor];

  // Pisca de tempos em tempos. Por relógio, para não haver animação rodando o tempo todo.
  useEffect(() => {
    if (modo === 'desligado') return;
    let abrir = 0;
    const piscar = window.setInterval(() => {
      if (document.hidden) return;
      setPiscando(true);
      abrir = window.setTimeout(() => setPiscando(false), 160);
    }, 4200);
    return () => {
      window.clearInterval(piscar);
      window.clearTimeout(abrir);
      setPiscando(false);
    };
  }, [modo]);

  // O rosto acompanha o mouse.
  useEffect(() => {
    const g = rosto.current;
    if (!g || modo !== 'animado') return;
    let quadro = 0;
    const olhar = (e: PointerEvent) => {
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const c = g.ownerSVGElement!.getBoundingClientRect();
        const dx = e.clientX - (c.left + c.width / 2);
        const dy = e.clientY - (c.top + c.height / 2);
        const longe = Math.hypot(dx, dy) || 1;
        const forca = Math.min(1, longe / 160) * 46;
        g.style.transform = `translate(${((dx / longe) * forca).toFixed(0)}px, ${((dy / longe) * forca).toFixed(0)}px)`;
      });
    };
    window.addEventListener('pointermove', olhar);
    return () => {
      window.removeEventListener('pointermove', olhar);
      cancelAnimationFrame(quadro);
      g.style.transform = '';
    };
  }, [modo, humor, vez]);

  return (
    <svg
      key={vez} className={`mascote ${modo} humor-${humor}${virar ? ` virar ${vez % 2 ? 'esquerda' : 'direita'}` : ''}${piscando ? ' piscando' : ''}`}
      width={tamanho} height={tamanho} viewBox="0 0 1024 1024" aria-hidden
    >
      <rect x="64" y="64" width="896" height="896" rx="208" fill="#8ecbff" />
      <g ref={rosto} className="rosto">
        <g className="olhos">{cara.olhos}</g>
        {cara.boca}
      </g>
      {cara.extra}
    </svg>
  );
}
