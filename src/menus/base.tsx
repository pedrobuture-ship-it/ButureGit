// O menu de botão direito do app: um só, aberto no ponto do clique, seguindo o Fluent 2.
// Ordem dos blocos: abrir, ação principal, outras ações, copiar e, por último, o que é perigoso.
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger } from '@fluentui/react-components';
import { ClipboardPaste20Regular, Copy20Regular, Cut20Regular, ArrowUndo20Regular, SelectAllOn20Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { tx } from '../i18n';

export interface Item {
  nome: string;
  icone?: ReactElement;
  /** Só o atalho que faz a mesma coisa. */
  atalho?: string;
  acao?: () => void;
  desligado?: boolean;
  /** Por que está desligado. */
  motivo?: string;
  /** Submenu. */
  itens?: Entrada[];
}
/** `'-'` separa blocos; `false` e `null` somem, para escrever condições direto na lista. */
export type Entrada = Item | '-' | false | null | undefined;

interface Aberto {
  chave: number;
  x: number;
  y: number;
  itens: (Item | '-')[];
  /** Dentro de uma janela o menu precisa ficar nela, senão não recebe o teclado. */
  onde: Element | null;
}

let mostrar: ((a: Aberto | null) => void) | null = null;
let proximo = 0;

/** Tira o que não vale e as divisórias que sobrarem nas pontas ou em dobro. */
export function limpar(entradas: Entrada[]): (Item | '-')[] {
  const itens = entradas.filter((e): e is Item | '-' => !!e);
  return itens.filter((e, i) => e !== '-' || (i > 0 && i < itens.length - 1 && itens[i + 1] !== '-'));
}

interface Clique {
  clientX: number;
  clientY: number;
  currentTarget: EventTarget | null;
  target: EventTarget | null;
  preventDefault: () => void;
}

/** Abre o menu no ponto do clique (ou embaixo do botão, quando veio do teclado ou de um "⋯"). */
export function abrirMenu(e: Clique, entradas: Entrada[]) {
  e.preventDefault();
  const itens = limpar(entradas);
  if (!itens.length || !mostrar) return;
  const alvo = (e.currentTarget instanceof Element ? e.currentTarget : e.target) as Element | null;
  let { clientX: x, clientY: y } = e;
  if (!x && !y && alvo) {
    const r = alvo.getBoundingClientRect();
    [x, y] = [r.left + 12, r.bottom];
  }
  mostrar({ chave: ++proximo, x, y, itens, onde: (e.target as Element | null)?.closest?.('[role="dialog"], [role="alertdialog"]') ?? null });
}

export const copiar = (texto: string, avisar?: (t: string, tipo: 'success' | 'error') => void, feito?: string) =>
  api.escreverArea(texto).then(
    () => feito && avisar?.(feito, 'success'),
    () => avisar?.(tx('Não consegui copiar'), 'error'),
  );

/** "Copiar" com o ícone de sempre. */
export const itemCopiar = (nome: string, texto: string, avisar?: (t: string, tipo: 'success' | 'error') => void, feito?: string): Item =>
  ({ nome, icone: <Copy20Regular />, acao: () => void copiar(texto, avisar, feito) });

// ---- campos de texto e texto selecionado ----

const CAMPO = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, [contenteditable="true"]';

function menuDoCampo(campo: HTMLElement): Entrada[] {
  const entrada = campo instanceof HTMLInputElement || campo instanceof HTMLTextAreaElement ? campo : null;
  const trecho = entrada
    ? entrada.value.slice(entrada.selectionStart ?? 0, entrada.selectionEnd ?? 0)
    : (window.getSelection()?.toString() ?? '');
  const fixo = !!entrada?.readOnly || !!entrada?.disabled;
  // `execCommand` mantém o desfazer do campo e avisa o React da mudança.
  const comando = (nome: string, valor?: string) => { campo.focus(); document.execCommand(nome, false, valor); };
  return [
    !fixo && { nome: tx('Desfazer'), icone: <ArrowUndo20Regular />, atalho: 'Ctrl+Z', acao: () => comando('undo') },
    '-',
    !fixo && { nome: tx('Recortar'), icone: <Cut20Regular />, atalho: 'Ctrl+X', desligado: !trecho, acao: () => void copiar(trecho).then(() => comando('delete')) },
    { nome: tx('Copiar'), icone: <Copy20Regular />, atalho: 'Ctrl+C', desligado: !trecho, acao: () => void copiar(trecho) },
    !fixo && { nome: tx('Colar'), icone: <ClipboardPaste20Regular />, atalho: 'Ctrl+V', acao: () => void api.lerArea().then((t) => { if (t) comando('insertText', t); }, () => {}) },
    '-',
    { nome: tx('Selecionar tudo'), icone: <SelectAllOn20Regular />, atalho: 'Ctrl+A', acao: () => { campo.focus(); if (entrada) entrada.select(); else comando('selectAll'); } },
  ];
}

// ---- espaço vazio da tela ----

const telas: { nivel: number; itens: () => Entrada[] }[] = [];

/** O que o botão direito oferece fora de qualquer item. A aba (nível 2) ganha da tela (nível 1). */
export function useMenuDaTela(itens: () => Entrada[], nivel = 1) {
  const registro = useState(() => ({ nivel, itens }))[0];
  registro.itens = itens;
  useEffect(() => {
    telas.push(registro);
    return () => void telas.splice(telas.indexOf(registro), 1);
  }, [registro]);
}

function fora(e: MouseEvent) {
  if (e.defaultPrevented) return;
  const alvo = e.target as HTMLElement;
  const campo = alvo.closest?.<HTMLElement>(CAMPO);
  if (campo) return abrirMenu(e, menuDoCampo(campo));
  const trecho = window.getSelection()?.toString();
  if (trecho) return abrirMenu(e, [{ nome: tx('Copiar'), icone: <Copy20Regular />, atalho: 'Ctrl+C', acao: () => void copiar(trecho) }]);
  // O menu do navegador (Voltar, Recarregar) não faz sentido num app.
  e.preventDefault();
  if (!alvo.closest?.('main') || alvo.closest('[role="menu"]')) return;
  const tela = [...telas].sort((a, b) => b.nivel - a.nivel)[0];
  if (tela) abrirMenu(e, tela.itens());
}

/** Shift+F10 e a tecla Menu abrem o menu do item em foco, mesmo dentro de listas virtuais. */
function teclado(e: KeyboardEvent) {
  if (!(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) return;
  let alvo = document.activeElement as HTMLElement | null;
  if (!alvo || alvo.closest('.area-terminal, [role="menu"]')) return;
  const item = alvo.getAttribute('aria-activedescendant');
  if (item) alvo = document.getElementById(item) ?? alvo;
  e.preventDefault();
  const r = alvo.getBoundingClientRect();
  alvo.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 24, clientY: r.top + Math.min(r.height, 32) }));
}

function Itens({ itens, escolher }: { itens: (Item | '-')[]; escolher: (i: Item) => void }) {
  return (
    <>
      {itens.map((i, n): ReactNode => {
        if (i === '-') return <MenuDivider key={n} />;
        if (i.itens) {
          const filhos = limpar(i.itens);
          return (
            <Menu key={n}>
              <MenuTrigger disableButtonEnhancement>
                <MenuItem icon={i.icone} disabled={i.desligado || !filhos.length} title={i.motivo}>{i.nome}</MenuItem>
              </MenuTrigger>
              <MenuPopover><MenuList hasIcons={filhos.some((f) => f !== '-' && f.icone)}><Itens itens={filhos} escolher={escolher} /></MenuList></MenuPopover>
            </Menu>
          );
        }
        return (
          <MenuItem key={n} icon={i.icone} secondaryContent={i.atalho} disabled={i.desligado} title={i.desligado ? i.motivo : undefined} onClick={() => escolher(i)}>
            {i.nome}
          </MenuItem>
        );
      })}
    </>
  );
}

export function MenuDeContexto() {
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [anterior, setAnterior] = useState<Element | null>(null);

  useEffect(() => {
    mostrar = (a) => {
      if (a) setAnterior(document.activeElement);
      setAberto(a);
    };
    document.addEventListener('contextmenu', fora);
    window.addEventListener('keydown', teclado);
    return () => {
      mostrar = null;
      document.removeEventListener('contextmenu', fora);
      window.removeEventListener('keydown', teclado);
    };
  }, []);

  if (!aberto) return null;
  // Devolve o foco antes da ação: se ela abrir uma janela, é para cá que a janela volta.
  const fechar = () => {
    setAberto(null);
    if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus();
  };
  const menu = (
    <Menu
      key={aberto.chave} open inline={!!aberto.onde} hasIcons={aberto.itens.some((i) => i !== '-' && i.icone)}
      onOpenChange={(_, d) => !d.open && fechar()}
      positioning={{ target: { getBoundingClientRect: () => new DOMRect(aberto.x, aberto.y, 0, 0) }, position: 'below', align: 'start', strategy: 'fixed' }}
    >
      <MenuPopover className="menu-contexto">
        <MenuList><Itens itens={aberto.itens} escolher={(i) => { fechar(); i.acao?.(); }} /></MenuList>
      </MenuPopover>
    </Menu>
  );
  return aberto.onde ? createPortal(menu, aberto.onde) : menu;
}
