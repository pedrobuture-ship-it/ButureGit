// Botão direito dentro de um terminal e nas abas deles.
import { ArrowMaximize20Regular, Bot20Regular, ClipboardPaste20Regular, Copy20Regular, Dismiss20Regular, Search20Regular, SelectAllOn20Regular, WindowConsole20Regular, Broom20Regular } from '@fluentui/react-icons';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import { colar, type Tela } from '../terminais';
import { copiar, type Entrada } from './base';

export function useMenuTerminal() {
  const { panorama, ir } = useApp();
  const central = useCentral();
  return {
    dentro: (t: Tela): Entrada[] => {
      const trecho = t.xterm.getSelection();
      return [
        { nome: tx('Copiar'), icone: <Copy20Regular />, atalho: 'Ctrl+Shift+C', desligado: !trecho, acao: () => void copiar(trecho) },
        { nome: tx('Colar'), icone: <ClipboardPaste20Regular />, atalho: 'Ctrl+Shift+V', desligado: t.saiu, acao: () => void colar(t).then(() => t.xterm.focus()) },
        { nome: tx('Selecionar tudo'), icone: <SelectAllOn20Regular />, acao: () => t.xterm.selectAll() },
        { nome: tx('Limpar a tela'), icone: <Broom20Regular />, acao: () => t.xterm.clear() },
        '-',
        {
          nome: tx('Buscar no app'), icone: <Search20Regular />, desligado: !trecho.trim(),
          acao: () => void ir({ tela: 'busca', consulta: trecho.trim().split('\n')[0].slice(0, 80) }),
        },
        '-',
        { nome: tx('Fechar o terminal'), icone: <Dismiss20Regular />, acao: () => void central.fecharTerminal(t) },
      ];
    },
    aba: (t: Tela, abertas: Tela[]): Entrada[] => {
      const repo = panorama.repos.find((r) => r.id === t.projeto);
      return [
        { nome: tx('Mostrar'), icone: <ArrowMaximize20Regular />, acao: () => central.escolherTela(t) },
        !!repo && { nome: tx('Terminal neste projeto'), icone: <WindowConsole20Regular />, acao: () => void central.abrirShell(repo.id, repo.nome) },
        !!repo && { nome: tx('Nova sessão neste projeto'), icone: <Bot20Regular />, acao: () => central.setNova({ projeto: repo.id }) },
        !!repo && { nome: tx('Ir para o projeto'), acao: () => void ir({ tela: 'projeto', id: repo.id, aba: 'resumo' }) },
        '-',
        { nome: tx('Fechar'), icone: <Dismiss20Regular />, acao: () => void central.fecharTerminal(t) },
        {
          nome: tx('Fechar os outros'), desligado: abertas.length < 2,
          // Um de cada vez: cada um pergunta se há algo rodando nele.
          acao: () => void abertas.filter((x) => x !== t).reduce((fila, x) => fila.then(() => central.fecharTerminal(x)), Promise.resolve()),
        },
      ];
    },
  };
}
