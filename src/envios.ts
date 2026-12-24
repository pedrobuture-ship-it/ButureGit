/** Cópias para a aba Documentos. Ficam fora do React: trocar de tela não interrompe nem esconde uma cópia grande. */
import { Channel } from '@tauri-apps/api/core';
import { useSyncExternalStore } from 'react';
import { api, mensagemDe } from './api';
import type { ProgressoCopia } from './tipos';
import { paraBase64 } from './util';
import { tx } from './i18n';

const PEDACO = 4 * 1024 * 1024;

export interface Envio {
  chave: number;
  projeto: string;
  nome: string;
  feito: number;
  total: number;
  /** Identificador do lado do Rust, depois que começa. */
  id: number | null;
  erro: string | null;
}

let lista: Envio[] = [];
let proxima = 1;
const cancelados = new Set<number>();
const ouvintes = new Set<() => void>();
function trocar(nova: Envio[]) {
  lista = nova;
  ouvintes.forEach((f) => f());
}
const mudar = (chave: number, parte: Partial<Envio>) => trocar(lista.map((e) => (e.chave === chave ? { ...e, ...parte } : e)));
const tirar = (chave: number) => trocar(lista.filter((e) => e.chave !== chave));
const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};
export const useEnvios = (projeto: string) => useSyncExternalStore(assinar, () => lista).filter((e) => e.projeto === projeto);

function novo(projeto: string, nome: string, total: number, id: number | null = null): Envio {
  const e = { chave: proxima++, projeto, nome, feito: 0, total, id, erro: null };
  trocar([...lista, e]);
  return e;
}

/** Cancela o que está copiando, ou só fecha o aviso de erro. */
export function cancelar(e: Envio) {
  cancelados.add(e.chave);
  if (e.id !== null && !e.erro) void api.cancelarDocumento(e.id).catch(() => {});
  tirar(e.chave);
}

/** Arquivos arrastados ou colados: a janela não sabe o caminho deles, então vão em pedaços, um por vez. */
export async function enviar(projeto: string, arquivos: File[]) {
  const fila = arquivos.map((arquivo) => ({ arquivo, envio: novo(projeto, arquivo.name, arquivo.size) }));
  for (const { arquivo, envio } of fila) {
    const { chave } = envio;
    if (cancelados.has(chave)) continue;
    let id: number | null = null;
    try {
      id = await api.iniciarDocumento(projeto, arquivo.name, arquivo.size);
      mudar(chave, { id });
      for (let i = 0; i < arquivo.size && !cancelados.has(chave); i += PEDACO) {
        await api.pedacoDocumento(id, await paraBase64(arquivo.slice(i, i + PEDACO)));
        mudar(chave, { feito: Math.min(arquivo.size, i + PEDACO) });
      }
      if (cancelados.has(chave)) {
        await api.cancelarDocumento(id);
        continue;
      }
      await api.concluirDocumento(id);
      tirar(chave);
    } catch (e) {
      if (id !== null) void api.cancelarDocumento(id).catch(() => {});
      // Uma pasta arrastada chega como um arquivo que não dá para ler.
      if (!cancelados.has(chave)) mudar(chave, { erro: e instanceof DOMException ? tx('Não consegui ler. Pastas não entram, só arquivos.') : mensagemDe(e) });
    }
  }
}

/** Abre a janela do sistema; a cópia é feita toda pelo Rust. */
export async function escolher(projeto: string) {
  const canal = new Channel<ProgressoCopia>();
  canal.onmessage = (p) => {
    const e = lista.find((x) => x.id === p.id && x.projeto === projeto);
    if (!e) {
      if (!p.fim) novo(projeto, p.nome, p.total, p.id);
      else if (p.erro) mudar(novo(projeto, p.nome, p.total, p.id).chave, { erro: p.erro });
    } else if (p.fim && !p.erro) tirar(e.chave);
    else mudar(e.chave, { feito: p.feito, erro: p.erro });
  };
  await api.escolherDocumentos(projeto, canal);
}
