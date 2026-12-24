/** Troca a cor da roupa de uma estação: só os pontos da máscara mudam, mantendo luz e sombra. */
import { useEffect, useState } from 'react';

/** Sem vermelho: o B da polo sumiria. */
export const CORES = [
  '#2b3f86', '#2e7a4c', '#6b3f9e', '#1f7a86', '#c0912f', '#b04d7c',
  '#3f7ac4', '#66717f', '#8a5f3c', '#7d8c32', '#cc7430', '#9a6bb4',
];

const prontas = new Map<string, Promise<string>>();

const carregar = (url: string) =>
  new Promise<HTMLImageElement>((ok, erro) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => erro(new Error('imagem'));
    im.src = url;
  });

async function fazer(base: string, roupa: string, cor: string) {
  const [desenho, mascara] = await Promise.all([carregar(base), carregar(roupa)]);
  const tela = document.createElement('canvas');
  tela.width = desenho.width;
  tela.height = desenho.height;
  const c = tela.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(mascara, 0, 0);
  const onde = c.getImageData(0, 0, tela.width, tela.height).data;
  c.clearRect(0, 0, tela.width, tela.height);
  c.drawImage(desenho, 0, 0);
  const imagem = c.getImageData(0, 0, tela.width, tela.height);
  const p = imagem.data;
  const luz = (i: number) => 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
  let soma = 0;
  let pontos = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (onde[i + 3]) { soma += luz(i); pontos++; }
  }
  const media = soma / pontos || 1;
  const nova = [1, 3, 5].map((i) => parseInt(cor.slice(i, i + 2), 16));
  for (let i = 0; i < p.length; i += 4) {
    if (!onde[i + 3]) continue;
    const forca = luz(i) / media;
    for (let k = 0; k < 3; k++) p[i + k] = Math.min(255, nova[k] * forca);
  }
  c.putImageData(imagem, 0, 0);
  return tela.toDataURL('image/png');
}

/** Cada combinação é pintada uma vez só. */
export function pintar(base: string, roupa: string, cor: string) {
  const chave = `${base}|${cor}`;
  let pronta = prontas.get(chave);
  if (!pronta) {
    pronta = fazer(base, roupa, cor);
    prontas.set(chave, pronta);
  }
  return pronta;
}

/** A cor do projeto: pela posição na lista por caminho, que não muda com os filtros. */
export function corDoProjeto(repos: { id: string; caminho: string }[], id: string) {
  const i = [...repos].sort((a, b) => a.caminho.localeCompare(b.caminho)).findIndex((r) => r.id === id);
  return CORES[Math.max(i, 0) % CORES.length];
}

/** Os quadros de um desenho com a roupa pintada; sem cor (ou sem canvas), a original. */
export function usePintado(quadros: [base: string, roupa: string][], cor: string | null) {
  const [pintados, setPintados] = useState<{ de: unknown; urls: string[] } | null>(null);
  useEffect(() => {
    if (!cor) return setPintados(null);
    let vale = true;
    void Promise.all(quadros.map(([base, roupa]) => pintar(base, roupa, cor).catch(() => base)))
      .then((urls) => vale && setPintados({ de: quadros, urls }));
    return () => { vale = false; };
  }, [quadros, cor]);
  // Ao mudar de pose, não mostra a pintura da anterior.
  return pintados && pintados.de === quadros ? pintados.urls : quadros.map(([base]) => base);
}
