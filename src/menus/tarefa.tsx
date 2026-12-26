// Menus de tarefas e notas: os mesmos na lista, ao lado dos commits, no escritório e na busca.
import {
  ArrowRight20Regular, Bot20Regular, CheckmarkCircle20Regular, Delete20Regular, DocumentText20Regular, Edit20Regular, Flag20Regular, Send20Regular,
  TaskListAdd20Regular, Circle20Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import { tocar } from '../sons';
import type { Edicao, Item } from '../tipos';
import { PRIORIDADES } from '../util';
import { itemCopiar, type Entrada } from './base';

export interface OpcoesDeItem {
  abrir?: () => void;
  /** Recarregar a lista de quem chamou. */
  depois?: () => void;
  /** Mostrar "Ir para o projeto" (fora da tela dele). */
  comProjeto?: boolean;
  /** Aberto com edição não salva: mudar ou excluir por aqui perderia o texto. */
  ocupado?: boolean;
}

export function useMenuItem() {
  const { panorama, ir, tentar, atualizar, perguntar, avisar } = useApp();
  const central = useCentral();

  const abrirNaTela = (i: Item) => () => void ir({ tela: 'projeto', id: i.projeto, aba: i.tipo === 'tarefa' ? 'tarefas' : 'notas', arquivo: i.arquivo });
  const sujo = (op: OpcoesDeItem) => ({ desligado: !!op.ocupado, motivo: op.ocupado ? tx('Salve antes de enviar') : undefined });

  async function gravar(t: Item, parte: Partial<Edicao>, depois?: () => void) {
    const { titulo, prioridade, status, prazo, branch, corpo } = t;
    await tentar(() => api.salvar(t.projeto, t.tipo, t.arquivo, { titulo, prioridade, status, prazo, branch, corpo: corpo.replace(/\n+$/, ''), ...parte }, t.versao));
    depois?.();
    void atualizar();
  }

  async function excluir(i: Item, depois?: () => void) {
    const tarefa = i.tipo === 'tarefa';
    if (!(await perguntar({ titulo: tarefa ? tx('Excluir tarefa?') : tx('Excluir nota?'), texto: tx('"{0}" vai para a lixeira.', i.titulo), confirmar: tx('Excluir') }))) return;
    if (await tentar(() => api.excluir(i.projeto, i.tipo, i.arquivo), tx('Movido para a lixeira'))) {
      tocar('papel');
      depois?.();
      void atualizar();
    }
  }

  const comuns = (i: Item, op: OpcoesDeItem): Entrada[] => [
    '-',
    { nome: tx('Copiar para IA'), icone: <Bot20Regular />, acao: () => void tentar(() => api.copiarParaIa(i.projeto, i.tipo, i.arquivo), tx('Pedido copiado')) },
    { nome: tx('Abrir arquivo'), icone: <DocumentText20Regular />, acao: () => void tentar(() => api.abrirItem(i.projeto, i.tipo, i.arquivo)) },
    i.tipo === 'tarefa' ? itemCopiar(tx('Copiar o título'), i.titulo, avisar) : itemCopiar(tx('Copiar o texto'), i.corpo, avisar),
    '-',
    { nome: tx('Excluir'), icone: <Delete20Regular />, ...sujo(op), acao: () => void excluir(i, op.depois) },
  ];

  const irAoProjeto = (i: Item, op: OpcoesDeItem): Entrada =>
    !!op.comProjeto && { nome: tx('Ir para o projeto'), icone: <ArrowRight20Regular />, acao: () => void ir({ tela: 'projeto', id: i.projeto, aba: 'resumo' }) };

  function tarefa(t: Item, op: OpcoesDeItem): Entrada[] {
    const destino = central.atual && central.atual.projeto === t.projeto && !central.atual.saiu ? central.atual : undefined;
    const existe = panorama.repos.some((r) => r.id === t.projeto);
    return [
      { nome: tx('Abrir'), icone: <Edit20Regular />, desligado: !existe, acao: op.abrir ?? abrirNaTela(t) },
      !t.aviso && {
        nome: t.status === 'feita' ? tx('Reabrir') : tx('Marcar como feita'), icone: <CheckmarkCircle20Regular />, ...sujo(op),
        acao: () => void gravar(t, { status: t.status === 'feita' ? 'a-fazer' : 'feita' }, op.depois),
      },
      !t.aviso && t.status !== 'fazendo' && { nome: tx('Marcar como fazendo'), icone: <Circle20Regular />, ...sujo(op), acao: () => void gravar(t, { status: 'fazendo' }, op.depois) },
      !t.aviso && {
        nome: tx('Prioridade'), icone: <Flag20Regular />, ...sujo(op),
        itens: PRIORIDADES.map((p) => ({ nome: p.nome, desligado: p.valor === t.prioridade, acao: () => void gravar(t, { prioridade: p.valor }, op.depois) })),
      },
      !t.aviso && {
        nome: destino ? tx('Enviar para a sessão') : tx('Começar sessão com ela'), icone: <Send20Regular />, ...sujo(op),
        acao: () => (destino ? void central.entregar(destino, t.projeto, t.arquivo) : central.setNova({ projeto: t.projeto, tarefa: t.arquivo })),
      },
      irAoProjeto(t, op),
      ...comuns(t, op),
    ];
  }

  function nota(n: Item, op: OpcoesDeItem): Entrada[] {
    return [
      { nome: tx('Abrir'), icone: <Edit20Regular />, acao: op.abrir ?? abrirNaTela(n) },
      !n.aviso && {
        nome: tx('Virar tarefa'), icone: <TaskListAdd20Regular />,
        acao: () => void tentar(async () => {
          await api.criar(n.projeto, 'tarefa', { titulo: n.titulo, prioridade: 'media', status: 'a-fazer', prazo: null, branch: null, corpo: n.corpo.replace(/\n+$/, '') });
          await atualizar();
        }, tx('Tarefa criada a partir da nota')),
      },
      irAoProjeto(n, op),
      ...comuns(n, op),
    ];
  }

  return (i: Item, op: OpcoesDeItem = {}) => (i.tipo === 'tarefa' ? tarefa(i, op) : nota(i, op));
}
