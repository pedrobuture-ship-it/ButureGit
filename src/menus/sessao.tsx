// Menus de sessões de IA: abertas e encerradas.
import { ArrowRight20Regular, Bot20Regular, Dismiss20Regular, Open20Regular, Pin20Regular, PinOff20Regular, WindowConsole20Regular } from '@fluentui/react-icons';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import { telas } from '../terminais';
import type { Sessao } from '../tipos';
import { itemCopiar, type Entrada } from './base';

export function useMenuSessao() {
  const { panorama, avisar, ir } = useApp();
  const central = useCentral();
  const fixar = (sessao: string, fixada: boolean): Entrada => ({
    nome: fixada ? tx('Desafixar a conversa') : tx('Fixar a conversa'), icone: fixada ? <PinOff20Regular /> : <Pin20Regular />,
    acao: () => void central.mudarLateral({ acao: 'fixarConversa', sessao, fixar: !fixada }),
  });
  const doProjeto = (id: string | null): Entrada[] => {
    const repo = panorama.repos.find((r) => r.id === id);
    return repo ? [
      { nome: tx('Nova sessão neste projeto'), icone: <Bot20Regular />, acao: () => central.setNova({ projeto: repo.id }) },
      { nome: tx('Terminal neste projeto'), icone: <WindowConsole20Regular />, acao: () => void central.abrirShell(repo.id, repo.nome) },
      { nome: tx('Ir para o projeto'), icone: <ArrowRight20Regular />, acao: () => void ir({ tela: 'projeto', id: repo.id, aba: 'resumo' }) },
    ] : [];
  };

  return {
    aberta: (s: Sessao): Entrada[] => {
      const abre = s.conectavel || s.terminal !== null;
      const traz = !abre && s.viva && (s.sessaoId !== null || s.projeto !== null);
      const guardada = central.lateral.conversas.find((c) => c.sessao === s.sessaoId && c.nome);
      const tela = telas().find((t) => t.id !== null && t.id === s.terminal);
      return [
        abre && { nome: tx('Abrir'), icone: <Open20Regular />, acao: () => void central.conectar(s) },
        // O aviso de "saia no outro terminal" fica na tela de Sessões.
        traz && { nome: tx('Trazer para cá'), icone: <Open20Regular />, acao: () => void ir({ tela: 'sessoes' }).then((ok) => ok && central.setTrazendo(s)) },
        !!guardada && fixar(guardada.sessao, guardada.fixada),
        '-',
        ...doProjeto(s.projeto),
        '-',
        itemCopiar(tx('Copiar o caminho da pasta'), s.pasta, avisar, tx('Caminho copiado')),
        '-',
        !!tela && { nome: tx('Fechar o terminal'), icone: <Dismiss20Regular />, acao: () => void central.fecharTerminal(tela) },
      ];
    },
    encerrada: (c: { sessao: string; nome: string; projeto: string | null; fixada: boolean; pasta?: string }): Entrada[] => [
      { nome: tx('Retomar'), icone: <Open20Regular />, acao: () => void central.retomarConversa(c.sessao, c.nome, c.projeto) },
      fixar(c.sessao, c.fixada),
      '-',
      ...doProjeto(c.projeto),
      '-',
      itemCopiar(tx('Copiar o nome'), c.nome),
    ],
  };
}
