// Tradução: o português é o texto do código, e `idiomas/en.ts` diz como cada um fica em inglês.
import { en } from './idiomas/en';

export type Idioma = 'sistema' | 'pt' | 'en';
export type Lingua = 'pt' | 'en';

const CHAVE = 'idioma';

export function escolhaDeIdioma(): Idioma {
  const v = localStorage.getItem(CHAVE);
  return v === 'pt' || v === 'en' ? v : 'sistema';
}

const resolver = (e: Idioma): Lingua => (e !== 'sistema' ? e : navigator.language.toLowerCase().startsWith('pt') ? 'pt' : 'en');

let atual: Lingua = resolver(escolhaDeIdioma());
const ouvintes = new Set<() => void>();

export const lingua = () => atual;
export const local = () => (atual === 'pt' ? 'pt-BR' : 'en-US');

export function mudarIdioma(e: Idioma) {
  if (e === 'sistema') localStorage.removeItem(CHAVE);
  else localStorage.setItem(CHAVE, e);
  atual = resolver(e);
  ouvintes.forEach((f) => f());
}

export function aoMudarIdioma(f: () => void) {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
}

const preencher = (s: string, valores: unknown[]) => s.replace(/\{(\d)\}/g, (m, i) => (+i < valores.length ? String(valores[+i] ?? '') : m));

export function tx(texto: string, ...valores: unknown[]): string {
  const base = atual === 'en' ? (en[texto] ?? texto) : texto;
  return valores.length ? preencher(base, valores) : base;
}

// Mensagens que vêm prontas do Rust: procura o texto igual e depois os modelos com {0}, {1}…
let modelos: [RegExp, string][] | null = null;

export function tr(texto: string): string {
  if (atual === 'pt' || !texto) return texto;
  if (en[texto] !== undefined) return en[texto];
  modelos ??= Object.keys(en)
    .filter((k) => /\{\d\}/.test(k) && k.replace(/\{\d\}/g, '').trim().length >= 6)
    // Os mais específicos primeiro.
    .sort((a, b) => b.length - a.length)
    .map((k) => [new RegExp(`^${k.split(/\{\d\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)')}$`), en[k]]);
  for (const [r, destino] of modelos) {
    const m = r.exec(texto);
    if (m) return preencher(destino, m.slice(1).map(tr));
  }
  return texto;
}
