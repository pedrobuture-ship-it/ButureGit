/** As cenas dos lêmures: o que passa e some (entrega, carimbo, arquivo) e o que as baias comemoram. */
import { useEffect, useState } from 'react';
import { tocar } from './sons';

export type Cena =
  | { tipo: 'push'; projeto: string; estado: 'indo' | 'ok' | 'falha'; texto?: string }
  | { tipo: 'chegou'; projeto: string }
  | { tipo: 'carimbo' }
  | { tipo: 'arquivo' };

const palcos = new Set<(c: Cena) => void>();
/** Qualquer parte do app pede uma cena; o Palco desenha. */
export const encenar = (c: Cena) => {
  // O fim do push já tem o som da reação.
  if (c.tipo === 'push' ? c.estado === 'indo' : true) tocar(({ push: 'passos', chegou: 'chegou', carimbo: 'carimbo', arquivo: 'gaveta' } as const)[c.tipo]);
  palcos.forEach((p) => p(c));
};
export const ouvirCenas = (p: (c: Cena) => void) => {
  palcos.add(p);
  return () => void palcos.delete(p);
};

export type Feito = 'guardando' | 'arrancou';
/** Um commit ou uma tarefa feita esperam a baia aparecer, por no máximo este tempo. */
const VALE_MS = 10 * 60_000;
const feitos = new Map<string, { feito: Feito; quando: number }>();
const baias = new Set<() => void>();

export function anotarFeito(projeto: string, feito: Feito) {
  feitos.set(projeto, { feito, quando: Date.now() });
  baias.forEach((b) => b());
}

/** Entrega o que o projeto tem para comemorar, uma vez só. */
export function pegarFeito(projeto: string): Feito | null {
  const f = feitos.get(projeto);
  feitos.delete(projeto);
  return f && Date.now() - f.quando < VALE_MS ? f.feito : null;
}

export const ouvirFeitos = (b: () => void) => {
  baias.add(b);
  return () => void baias.delete(b);
};

export type Periodo = 'manha' | 'tarde' | 'noite';
export const periodoDe = (hora: number): Periodo => (hora >= 6 && hora < 16 ? 'manha' : hora >= 16 && hora < 19 ? 'tarde' : 'noite');

/** A parte do dia pelo relógio do computador. */
export function usePeriodo() {
  const [periodo, setPeriodo] = useState(() => periodoDe(new Date().getHours()));
  useEffect(() => {
    const relogio = window.setInterval(() => setPeriodo(periodoDe(new Date().getHours())), 60_000);
    return () => window.clearInterval(relogio);
  }, []);
  return periodo;
}
