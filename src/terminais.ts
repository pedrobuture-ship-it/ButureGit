import { tx } from './i18n';
/**
 * Os terminais vivem aqui, fora do React: trocar de tela ou de workspace não
 * apaga o que já apareceu neles.
 */
import { Channel } from '@tauri-apps/api/core';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal, type ITheme } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { api, mensagemDe } from './api';
import type { InfoTerminal, Mensagem } from './tipos';

export interface Tela {
  /** Identificador desta interface; o `id` do Rust muda se o terminal reconectar. */
  ref: number;
  id: number | null;
  chave: string | null;
  projeto: string | null;
  titulo: string;
  /** Terminal comum, com o shell da pessoa. */
  shell: boolean;
  saiu: boolean;
  xterm: Terminal;
  ajuste: FitAddon;
  caixa: HTMLDivElement;
  aberto: boolean;
}

export type Ligar = (colunas: number, linhas: number, canal: Channel<Mensagem>) => Promise<InfoTerminal>;

/** Cores do Windows Terminal: "Campbell" no escuro e "One Half Light" no claro. */
const ESCURO: ITheme = {
  background: '#0c0c0c', foreground: '#cccccc', cursor: '#ffffff', selectionBackground: '#3a5a8c',
  black: '#0c0c0c', red: '#c50f1f', green: '#13a10e', yellow: '#c19c00', blue: '#3b78ff', magenta: '#881798', cyan: '#3a96dd', white: '#cccccc',
  brightBlack: '#767676', brightRed: '#e74856', brightGreen: '#16c60c', brightYellow: '#f9f1a5', brightBlue: '#61a0ff', brightMagenta: '#b4009e', brightCyan: '#61d6d6', brightWhite: '#f2f2f2',
};
const CLARO: ITheme = {
  background: '#fafafa', foreground: '#383a42', cursor: '#383a42', selectionBackground: '#bfceff',
  black: '#383a42', red: '#e45649', green: '#3f8f3e', yellow: '#986801', blue: '#0184bc', magenta: '#a626a4', cyan: '#0e7c86', white: '#a0a1a7',
  brightBlack: '#4f525e', brightRed: '#df6c75', brightGreen: '#50a14f', brightYellow: '#c18401', brightBlue: '#4078f2', brightMagenta: '#c678dd', brightCyan: '#0997b3', brightWhite: '#696c77',
};

const lista: Tela[] = [];
const ouvintes = new Set<() => void>();
let versao = 0;
let proximo = 1;
let escuro = true;

function mudou() {
  versao += 1;
  ouvintes.forEach((o) => o());
}

export const assinar = (o: () => void) => {
  ouvintes.add(o);
  return () => void ouvintes.delete(o);
};
export const versaoAtual = () => versao;
export const telas = () => lista;
export const tela = (ref: number) => lista.find((t) => t.ref === ref);

export function temaDosTerminais(usarEscuro: boolean) {
  escuro = usarEscuro;
  for (const t of lista) t.xterm.options.theme = escuro ? ESCURO : CLARO;
}

export async function colar(t: Tela) {
  const texto = await api.lerArea().catch(() => '');
  if (texto) t.xterm.paste(texto);
}

export const atalhoMostrar = (e: KeyboardEvent) => e.ctrlKey && (e.key === "'" || e.code === 'Backquote');
export const atalhoPaletaNoTerminal = (e: KeyboardEvent) => e.ctrlKey && e.shiftKey && e.code === 'KeyP';
const atalhoDoApp = (e: KeyboardEvent) => (e.ctrlKey && e.key === 'Tab') || atalhoMostrar(e) || atalhoPaletaNoTerminal(e);

function teclas(t: Tela, e: KeyboardEvent) {
  // Estes são atalhos do app, não do programa no terminal.
  if (atalhoDoApp(e)) return false;
  if (e.ctrlKey && e.shiftKey && (e.code === 'KeyC' || e.code === 'KeyV')) {
    e.preventDefault();
    if (e.type === 'keydown') {
      if (e.code === 'KeyV') void colar(t);
      else if (t.xterm.hasSelection()) void api.escreverArea(t.xterm.getSelection());
    }
    return false;
  }
  return true;
}

const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

function conectar(t: Tela, ligar: Ligar) {
  const canal = new Channel<Mensagem>();
  t.id = null;
  canal.onmessage = (m) => {
    if (m.tipo === 'dados') {
      t.xterm.write(bytes(m.base64));
      return;
    }
    // O `claude --bg` termina logo: conectamos à sessão que ele criou.
    if (m.continuar) {
      const chave = m.continuar;
      conectar(t, (c, l, novo) => api.abrirSessao(chave, c, l, novo));
      return;
    }
    t.saiu = true;
    t.xterm.write(`\r\n\x1b[2m[${tx('sessão encerrada')}]\x1b[0m\r\n`);
    mudou();
  };
  ligar(t.xterm.cols, t.xterm.rows, canal).then(
    (info) => {
      t.id = info.id;
      t.chave = info.chave ?? t.chave;
      t.shell = info.shell;
      // O tamanho pode ter mudado enquanto abria.
      void api.redimensionarTerminal(info.id, t.xterm.cols, t.xterm.rows);
      mudou();
    },
    (e) => {
      t.saiu = true;
      t.xterm.write(`\r\n${mensagemDe(e)}\r\n`);
      mudou();
    },
  );
}

export function criarTela(dados: { titulo: string; projeto: string | null; chave: string | null }, ligar: Ligar): Tela {
  const xterm = new Terminal({
    fontFamily: "'Cascadia Mono', 'Cascadia Code', 'JetBrains Mono', Consolas, monospace",
    fontSize: 13,
    cursorBlink: true,
    scrollback: 5000,
    theme: escuro ? ESCURO : CLARO,
  });
  const ajuste = new FitAddon();
  xterm.loadAddon(ajuste);
  const caixa = document.createElement('div');
  caixa.className = 'terminal-caixa';
  const t: Tela = { ref: proximo++, id: null, ...dados, shell: false, saiu: false, xterm, ajuste, caixa, aberto: false };
  xterm.onData((d) => {
    if (t.id !== null && !t.saiu) void api.escreverTerminal(t.id, d).catch(() => {});
  });
  xterm.onResize(({ cols, rows }) => {
    if (t.id !== null && !t.saiu) void api.redimensionarTerminal(t.id, cols, rows);
  });
  xterm.attachCustomKeyEventHandler((e) => teclas(t, e));
  lista.push(t);
  conectar(t, ligar);
  mudou();
  return t;
}

export function fecharTela(ref: number) {
  const i = lista.findIndex((t) => t.ref === ref);
  if (i < 0) return;
  const [t] = lista.splice(i, 1);
  if (t.id !== null && !t.saiu) void api.fecharTerminal(t.id);
  t.xterm.dispose();
  mudou();
}

/** Escreve o pedido no terminal sem apertar Enter: quem envia é a pessoa. */
export function escreverSemEnviar(t: Tela, texto: string) {
  // Sem "bracketed paste", cada quebra de linha seria um Enter.
  const pronto = t.xterm.modes.bracketedPasteMode ? texto.trimEnd() : texto.replace(/\s*[\r\n]+\s*/g, ' ').trim();
  t.xterm.paste(pronto);
  t.xterm.focus();
}

/** Das telas dadas, as que perderiam algo se fossem fechadas agora. */
export async function ocupadas(quais: Tela[]): Promise<Tela[]> {
  const vivas = quais.filter((t) => !t.saiu && t.id !== null);
  if (vivas.length === 0) return [];
  // Sem resposta, melhor perguntar à toa do que encerrar sem avisar.
  const ids = await api.terminaisOcupados().catch(() => vivas.map((t) => t.id!));
  return vivas.filter((t) => ids.includes(t.id!));
}
