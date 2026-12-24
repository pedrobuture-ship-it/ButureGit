/** Quando cada som toca. As amostras são feitas no Rust; aqui só se decide o momento e o volume. */
import { useEffect } from 'react';
import { api } from './api';
import type { Config } from './tipos';
import { tx } from './i18n';

export type SomDoApp =
  | 'clique' | 'aba' | 'liga' | 'desliga' | 'pergunta' | 'ok' | 'erro' | 'commit' | 'push' | 'chegou' | 'feita' | 'nova' | 'nota'
  | 'favorito' | 'chamado' | 'papel' | 'carimbo' | 'gaveta';
export type SomDoButu = 'ai' | 'opa' | 'feliz' | 'bocejo' | 'assobio' | 'tonto' | 'passos' | 'papeis' | 'rasgo';

const DO_BUTU: string[] = ['ai', 'opa', 'feliz', 'bocejo', 'assobio', 'tonto', 'passos', 'papeis', 'rasgo'] satisfies SomDoButu[];
const GESTOS: string[] = ['clique', 'aba', 'liga', 'desliga'] satisfies SomDoApp[];

/** Até a configuração chegar, silêncio. */
let app = 0;
let butu = 0;
let dancando = false;
const ultimo = new Map<string, number>();
let ultimoResultado = 0;

const calado = () => {};
const mandar = (som: string, volume: number) => void api.tocarSom(som, volume).catch(calado);

export function ajustarSons(c: Pick<Config, 'sons' | 'volume' | 'sonsMascote' | 'mascote'>) {
  // Uma configuração sem estes campos vale o padrão.
  app = c.sons === false ? 0 : Math.round(c.volume ?? 50);
  const antes = butu;
  butu = c.sonsMascote === false || c.mascote === 'desligado' ? 0 : app;
  if (dancando && butu !== antes) void api.dancarSom(butu || null).catch(calado);
}

export function tocar(som: SomDoApp | SomDoButu) {
  const volume = DO_BUTU.includes(som) ? butu : app;
  if (!volume) return;
  const agora = Date.now();
  // Vários projetos mudando juntos fazem um som só.
  const gesto = GESTOS.includes(som);
  if (agora - (ultimo.get(som) ?? 0) < (gesto ? 40 : 700)) return;
  ultimo.set(som, agora);
  if (gesto) return mandar(som, volume);
  if (som !== 'ok') {
    ultimoResultado = agora;
    return mandar(som, volume);
  }
  // O "deu certo" genérico cede a vez a um som próprio (excluir, commit) que venha junto.
  window.setTimeout(() => Math.abs(ultimoResultado - agora) > 500 && mandar(som, app), 160);
}

/** O Buture fala: sílabas no ritmo do texto. */
export function falar(texto: string) {
  if (butu) void api.falarSom(texto.slice(0, 200), butu).catch(calado);
}

export function musica(tocando: boolean) {
  if (dancando === tocando) return;
  dancando = tocando;
  if (butu) void api.dancarSom(tocando ? butu : null).catch(calado);
}

/** Para ouvir um volume ainda não salvo. */
export const experimentar = (volume: number) => mandar('nova', Math.round(volume));
export function ouvirAmostra(volume: number, comButu: boolean) {
  mandar('feita', Math.round(volume));
  if (comButu) window.setTimeout(() => void api.falarSom(tx('Oi! Tá bom assim?'), Math.round(volume)).catch(calado), 900);
}

/** Um som por gesto, num lugar só: nada ao passar o mouse, ao digitar ou no terminal. */
export function useSonsDosGestos() {
  useEffect(() => {
    const clique = (e: MouseEvent) => {
      if (!e.isTrusted || !(e.target instanceof Element) || e.target.closest('.area-terminal, .butu')) return;
      const campo = e.target.closest('input');
      if (campo && ['checkbox', 'radio'].includes(campo.type)) return tocar(campo.checked ? 'liga' : 'desliga');
      const el = e.target.closest('button, a, [role=tab], [role=menuitem], [role=option], tr[tabindex]');
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return;
      tocar(el.matches('[role=tab]') || el.closest('nav.menu') ? 'aba' : 'clique');
    };
    // Na captura: alguns botões param o evento.
    window.addEventListener('click', clique, true);
    return () => window.removeEventListener('click', clique, true);
  }, []);
}
