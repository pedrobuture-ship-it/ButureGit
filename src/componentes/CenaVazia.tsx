import type { ReactNode } from 'react';
import arquivista from '../cenas/arquivista-a.png';
import cesto from '../cenas/cesto.png';
import folga from '../cenas/folga.png';
import lupa from '../cenas/lupa.png';
import varrendo from '../cenas/varrendo.png';
import { useApp } from '../contexto';

const DESENHOS = { arquivista, cesto, folga, lupa, varrendo };

/** Uma tela sem nada: o aviso ganha um lêmure, a não ser que o mascote esteja desligado. */
export function CenaVazia({ cena, pequena, children }: { cena: keyof typeof DESENHOS; pequena?: boolean; children: ReactNode }) {
  const { config } = useApp();
  return (
    <span className={pequena ? 'cena-vazia pequena' : 'cena-vazia'}>
      {config.mascote !== 'desligado' && <img src={DESENHOS[cena]} alt="" draggable={false} />}
      <span>{children}</span>
    </span>
  );
}
