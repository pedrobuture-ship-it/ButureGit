/** O tour guiado: o lêmure pula até cada parte da tela, aponta e explica. Só mostra: nada é gravado. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, useModalAttributes } from '@fluentui/react-components';
import { useCentral } from '../central';
import { Mascote } from '../componentes/Mascote';
import { useApp } from '../contexto';
import type { Estado } from '../lemure/animacao';
import type { Modo } from '../mascote';
import { falar } from '../sons';
import type { Rota } from '../tipos';
import type { Passo } from './passos';
import { tx } from '../i18n';

const LARGURA = 440;
const ALTURA = 176;
/** Quanto tempo ele mexe a boca antes de apontar. */
const FALA_MS = 1600;

type Lado = 'direita' | 'esquerda' | 'abaixo' | 'acima' | 'meio';
type Caixa = { x: number; y: number; w: number; h: number };

/** Onde pôr o lêmure e o balão sem cobrir o alvo. */
function lugarPara(a: Caixa | null): { x: number; y: number; lado: Lado } {
  const [W, H] = [window.innerWidth, window.innerHeight];
  if (!a) return { x: (W - LARGURA) / 2, y: (H - ALTURA) / 2, lado: 'meio' };
  const x = (v: number) => Math.max(8, Math.min(v, W - LARGURA - 8));
  const y = (v: number) => Math.max(40, Math.min(v, H - ALTURA - 8));
  const meioX = x(a.x + a.w / 2 - LARGURA / 2);
  const meioY = y(a.y + a.h / 2 - ALTURA / 2);
  const lados = [
    W - (a.x + a.w) >= LARGURA + 20 && ({ x: a.x + a.w + 12, y: meioY, lado: 'direita' } as const),
    a.x >= LARGURA + 20 && ({ x: a.x - LARGURA - 12, y: meioY, lado: 'esquerda' } as const),
  ];
  const pontas = [
    H - (a.y + a.h) >= ALTURA + 20 && ({ x: meioX, y: a.y + a.h + 12, lado: 'abaixo' } as const),
    a.y >= ALTURA + 52 && ({ x: meioX, y: a.y - ALTURA - 12, lado: 'acima' } as const),
  ];
  // Ao lado de uma aba ou de um botão ele cobriria os vizinhos: alvo deitado se explica por baixo ou por cima.
  const cabe = (a.w > a.h * 1.5 ? [...pontas, ...lados] : [...lados, ...pontas]).find((l) => !!l);
  if (cabe) return cabe;
  // Alvo do tamanho da janela: ele fala de dentro, num canto.
  return { x: x(W), y: y(H), lado: 'meio' };
}

const POSE: Record<Lado, Estado> = { direita: 'apontaLado', esquerda: 'apontaLado', abaixo: 'apontaCima', acima: 'apontaBaixo', meio: 'parado' };

const visivel = (marca: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-guia="${marca}"]`)].find((e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden');

export function Tour({ passos, rota, modo, fechar }: { passos: Passo[]; rota: Rota; modo: Modo; fechar: () => void }) {
  const { ir } = useApp();
  const central = useCentral();
  const [n, setN] = useState(0);
  const passo = passos[n];
  const [alvo, setAlvo] = useState<(Caixa & { marca: string }) | null>(null);
  const [falando, setFalando] = useState(true);
  const origem = useRef(rota);
  const guia = useRef<HTMLDivElement>(null);
  const seguir = useRef<HTMLButtonElement>(null);
  const { modalAttributes } = useModalAttributes({ trapFocus: true });
  const parado = modo === 'desligado' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const sair = useCallback(() => {
    void ir(origem.current);
    fechar();
  }, [ir, fechar]);
  const avancar = useCallback(() => (n + 1 < passos.length ? setN(n + 1) : sair()), [n, passos.length, sair]);
  const voltar = useCallback(() => setN((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    if (passo.rota) void ir(passo.rota);
    setFalando(true);
    falar(passo.fala);
    const calar = window.setTimeout(() => setFalando(false), FALA_MS);
    if (!parado) guia.current?.animate?.([{ translate: '0 0' }, { translate: '0 -22px', offset: 0.5 }, { translate: '0 0' }], 360);
    return () => window.clearTimeout(calar);
  }, [passo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Com o terminal ampliado a tela fica escondida e não há o que apontar.
  useEffect(() => {
    if (central.cheio === 'terminal') central.setCheio('nada');
  }, [central.cheio]); // eslint-disable-line react-hooks/exhaustive-deps

  // A tela ainda se arruma depois de trocar (dados chegando, abas que não cabem): mede de tempos em tempos.
  useLayoutEffect(() => {
    let rolou = false;
    const medir = () => {
      const marca = passo.alvo?.find(visivel);
      const el = marca ? visivel(marca)! : null;
      if (el && !rolou) {
        rolou = true;
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      const r = el?.getBoundingClientRect();
      setAlvo((antes) => {
        if (!r) return null;
        if (antes && antes.marca === marca && antes.x === r.x && antes.y === r.y && antes.w === r.width && antes.h === r.height) return antes;
        return { marca: marca!, x: r.x, y: r.y, w: r.width, h: r.height };
      });
    };
    medir();
    const relogio = window.setInterval(medir, 120);
    return () => window.clearInterval(relogio);
  }, [passo]);

  useEffect(() => {
    const foco = requestAnimationFrame(() => seguir.current?.focus());
    return () => cancelAnimationFrame(foco);
  }, [n, alvo?.marca]);

  // Enquanto o tour está aberto, nenhum atalho do app age por baixo dele.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.altKey && !e.metaKey && ['Tab', 'Enter', ' ', 'Shift'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') sair();
      else if (e.key === 'ArrowRight') avancar();
      else if (e.key === 'ArrowLeft') voltar();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [sair, avancar, voltar]);

  const { x, y, lado } = lugarPara(alvo);
  // O lêmure fica do lado do balão que está mais perto do alvo.
  const invertido = lado === 'esquerda' || ((lado === 'abaixo' || lado === 'acima') && alvo !== null && alvo.x + alvo.w / 2 > x + LARGURA / 2);
  const estado: Estado = falando ? 'falando' : n === 0 && !alvo ? 'chamando' : POSE[lado];

  return (
    <div className={alvo ? 'tour' : 'tour sem-alvo'} {...modalAttributes} role="dialog" aria-modal="true" aria-label={tx('Tour guiado')}>
      {alvo && <div className="destaque" data-alvo={alvo.marca} style={{ left: alvo.x - 4, top: alvo.y - 4, width: alvo.w + 8, height: alvo.h + 8 }} />}
      <div ref={guia} className={invertido ? 'guia invertido' : 'guia'} style={{ left: x, top: y, width: LARGURA }}>
        <Mascote humor="deBoas" estado={estado} espelhado={!falando && lado === 'esquerda'} modo={modo} tamanho={128} />
        <div className="balao">
          <p aria-live="polite">{passo.fala}</p>
          <div className="linha-flex">
            <span className="fraco">{tx('{0} de {1}', n + 1, passos.length)}</span>
            <span style={{ flex: 1 }} />
            <Button size="small" appearance="subtle" onClick={sair}>{tx('Pular')}</Button>
            {n > 0 && <Button size="small" onClick={voltar}>{tx('Voltar')}</Button>}
            <Button ref={seguir} size="small" appearance="primary" onClick={avancar}>{n + 1 < passos.length ? tx('Próximo') : tx('Concluir')}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
