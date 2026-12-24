import type { Item, Prioridade, Repo } from './tipos';
import { tx, local } from './i18n';

export const PRIORIDADES: { valor: Prioridade; nome: string }[] = [
  { valor: 'urgente', get nome() { return tx('Urgente'); } },
  { valor: 'alta', get nome() { return tx('Alta'); } },
  { valor: 'media', get nome() { return tx('Média'); } },
  { valor: 'baixa', get nome() { return tx('Baixa'); } },
];

export const STATUS = [
  { valor: 'a-fazer', get nome() { return tx('A fazer'); } },
  { valor: 'fazendo', get nome() { return tx('Fazendo'); } },
  { valor: 'feita', get nome() { return tx('Feita'); } },
] as const;

const relativo = () => new Intl.RelativeTimeFormat(local(), { numeric: 'auto' });

export function haQuanto(segundos: number | null): string {
  if (!segundos) return '—';
  const delta = segundos - Date.now() / 1000;
  const passos: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['day', 86_400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unidade, tamanho] of passos) {
    if (Math.abs(delta) >= tamanho) return relativo().format(Math.trunc(delta / tamanho), unidade);
  }
  return tx('agora');
}

export function isoDe(data: Date): string {
  const d = (n: number) => String(n).padStart(2, '0');
  return `${data.getFullYear()}-${d(data.getMonth() + 1)}-${d(data.getDate())}`;
}

export function dataDe(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

export const dataCurta = (iso: string) => dataDe(iso).toLocaleDateString(local());

export const estaParado = (r: Repo, dias: number) =>
  r.ultimoCommit !== null && Date.now() / 1000 - r.ultimoCommit > dias * 86_400;

export const semCommit = (r: Repo) => r.alteracoes > 0 || (r.commits === 0 && !r.erro);

/** Urgente primeiro; depois o prazo mais próximo. */
export function ordenarTarefas(a: Item, b: Item): number {
  const peso = (p: Prioridade) => PRIORIDADES.findIndex((x) => x.valor === p);
  return (
    Number(a.status === 'feita') - Number(b.status === 'feita') ||
    peso(a.prioridade) - peso(b.prioridade) ||
    (a.prazo ?? '9999').localeCompare(b.prazo ?? '9999') ||
    a.arquivo.localeCompare(b.arquivo)
  );
}

export function paraBase64(arquivo: Blob): Promise<string> {
  return new Promise((ok, erro) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result).split(',')[1] ?? '');
    leitor.onerror = () => erro(leitor.error);
    leitor.readAsDataURL(arquivo);
  });
}

export const dataHora = (segundos: number) =>
  new Date(segundos * 1000).toLocaleString(local(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Um dos hashes pode ser a forma curta do outro. */
export const mesmoCommit = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

/** Para comparar textos na busca. */
export const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function tamanhoLegivel(bytes: number): string {
  const unidades = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (bytes >= 1024 && i < unidades.length - 1) { bytes /= 1024; i++; }
  return `${bytes.toLocaleString(local(), { maximumFractionDigits: bytes < 10 && i > 0 ? 1 : 0 })} ${unidades[i]}`;
}
