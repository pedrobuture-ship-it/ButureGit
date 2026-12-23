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

const Letra = ({ x, y, tamanho, texto, classe }: { x: number; y: number; tamanho: number; texto: string; classe: string }) => (
  <text className={classe} x={x} y={y} fontSize={tamanho} fontWeight={800} fill={TINTA}>{texto}</text>
);

const Brilho = ({ x, y, r }: { x: number; y: number; r: number }) => <circle cx={x} cy={y} r={r} fill="#fff" />;

const CONFETES = ['#ffd335', '#ff5c8a', '#6ccb5f', '#ff5c8a', '#ffd335', '#ffffff', '#6ccb5f', '#b388ff'];

/** Onde fica um olho: centro, tamanho e quanto está apertado (1 é redondo). */
type Def = [x: number, y: number, r: number, aperto?: number];
const E = 348;
const D = 676;
const R = 122;
/** Os dois olhos olhando para um lado, maiores, menores ou apertados. */
const par = (dx = 0, y = 450, r = R, aperto = 1): [Def, Def] => [[E + dx, y, r, aperto], [D + dx, y, r, aperto]];

const sorriso = 'M424 672 Q512 724 600 672';

/** Toda cara tem os dois olhos: é o que faz dele o mesmo personagem. */
const CARAS: Record<Humor, { olhos: [Def, Def]; boca: ReactNode; extra?: ReactNode }> = {
  deBoas: { olhos: par(), boca: <Traco d={sorriso} l={48} /> },
  trabalhando: {
    olhos: par(0, 470, R, 0.62),
    boca: <Traco d="M440 680 H584" l={48} />,
    extra: <><Traco d="M250 340 H446" /><Traco d="M578 340 H774" /></>,
  },
  esperando: {
    olhos: par(0, 450, 148),
    boca: <circle cx={512} cy={716} r={54} fill={TINTA} />,
    extra: <Letra x={780} y={290} tamanho={230} texto="!" classe="alerta" />,
  },
  dormindo: {
    olhos: par(0, 500, R, 0.42),
    boca: <circle cx={512} cy={690} r={42} fill={TINTA} />,
    extra: <><Letra x={680} y={350} tamanho={130} texto="z" classe="zzz" /><Letra x={760} y={270} tamanho={190} texto="Z" classe="zzz segundo" /></>,
  },
  novaTarefa: {
    olhos: par(0, 470, 114),
    boca: <Traco d="M432 700 H592" l={48} />,
    extra: <><Traco d="M236 270 L428 326" /><Traco d="M788 270 L596 326" /></>,
  },
  feita: {
    olhos: par(0, 420, 130),
    boca: <path d="M384 610 H640 C632 800 392 800 384 610 Z" fill={TINTA} stroke={TINTA} strokeWidth={30} strokeLinejoin="round" />,
    extra: CONFETES.map((cor, i) => {
      const a = (i / CONFETES.length) * Math.PI * 2 + 0.3;
      const destino = { '--dx': `${Math.round(Math.cos(a) * 470)}px`, '--dy': `${Math.round(Math.sin(a) * 470)}px` } as CSSProperties;
      return <rect key={i} className="confete" style={destino} x={484} y={497} width={70} height={38} rx={12} fill={cor} />;
    }),
  },
  favorito: {
    olhos: par(0, 440, 142),
    boca: <Traco d="M390 660 Q512 770 634 660" l={48} />,
    extra: <><Brilho x={E + 44} y={392} r={38} /><Brilho x={E - 36} y={486} r={18} /><Brilho x={D + 44} y={392} r={38} /><Brilho x={D - 36} y={486} r={18} /></>,
  },
  recente: { olhos: par(-72, 440, 112), boca: <Traco d="M384 690 Q452 650 520 690" l={48} /> },
  push: {
    olhos: par(46, 396, 116),
    boca: <Traco d="M400 660 Q512 770 624 660" l={48} />,
    extra: <Letra x={700} y={880} tamanho={200} texto="🚀" classe="foguete" />,
  },
  erro: {
    olhos: [[E, 480, 96], [D, 480, 96]],
    boca: <Traco d="M370 720 Q440 660 510 720 T650 720" l={48} />,
    extra: <><Traco d="M250 350 L420 300" /><Traco d="M774 350 L604 300" /></>,
  },
  commit: {
    olhos: par(30, 450),
    boca: <Traco d={sorriso} l={48} />,
    extra: <><circle className="nota" cx={820} cy={780} r={60} fill={TINTA} /><Traco d="M820 720 V640" l={36} /></>,
  },
  anotou: { olhos: par(38, 500, 112), boca: <Traco d="M424 692 Q500 726 576 692" l={48} />, extra: <Letra x={720} y={880} tamanho={190} texto="✎" classe="nota" /> },
  baixou: { olhos: par(0, 500), boca: <circle cx={512} cy={720} r={40} fill={TINTA} />, extra: <Letra x={730} y={880} tamanho={220} texto="↓" classe="nota" /> },
  piscadela: { olhos: [[E, 450, R], [D, 450, R, 0.42]], boca: <Traco d="M424 664 Q530 750 620 650" l={48} /> },
  surpreso: { olhos: par(0, 430, 140), boca: <ellipse cx={512} cy={712} rx={58} ry={72} fill={TINTA} /> },
  feliz: {
    olhos: par(0, 430),
    boca: <path d="M392 626 H632 C624 776 400 776 392 626 Z" fill={TINTA} stroke={TINTA} strokeWidth={30} strokeLinejoin="round" />,
  },
  bocejo: { olhos: par(0, 400, R, 0.48), boca: <ellipse cx={512} cy={690} rx={96} ry={126} fill={TINTA} /> },
  assobio: {
    olhos: par(48, 408, 108),
    boca: <circle cx={590} cy={690} r={46} fill="none" stroke={TINTA} strokeWidth={42} />,
    extra: <Letra x={730} y={720} tamanho={200} texto="♪" classe="nota" />,
  },
  tonto: { olhos: [[E, 420, 142], [D, 490, 80]], boca: <Traco d="M370 710 Q440 660 510 710 T650 710" l={48} /> },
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
        {cara.olhos.map(([x, y, r, aperto = 1], i) => (
          <g key={i} transform={`translate(0 ${y * (1 - aperto)}) scale(1 ${aperto})`}>
            <g className="olho"><Olho x={x} y={y} r={r} /></g>
          </g>
        ))}
        {cara.boca}
      </g>
      {cara.extra}
    </svg>
  );
}
