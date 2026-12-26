// O menu de um projeto: o mesmo na lateral, no escritório, na tabela, na busca e no título.
import {
  BranchFork20Regular, Bot20Regular, Copy20Regular, Folder20Regular, Open20Regular, Organization20Regular, Star20Regular, StarOff20Regular,
  WindowConsole20Regular, History20Regular, MoreHorizontal20Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import { telas } from '../terminais';
import type { Repo } from '../tipos';
import { itemCopiar, type Entrada } from './base';

/** As janelas de ícone e de grupo moram na barra lateral, que está sempre montada. */
export const dialogosProjeto: { icone?: (r: Repo) => void; grupo?: (projeto: string) => void } = {};

export function useMenuProjeto() {
  const { tentar, atualizar, avisar, ir } = useApp();
  const central = useCentral();

  return (r: Repo, op: { semAbrir?: boolean; ordem?: Entrada[] } = {}): Entrada[] => {
    const ferramenta = central.ferramentaDe(r.id);
    const abrir = (destino: string) => () => void tentar(() => api.abrir(r.id, destino));
    const marcar = (marca: 'favorito' | 'oculto', valor: boolean, aviso?: string) => () =>
      void tentar(async () => { await api.marcar(r.id, marca, valor); await atualizar(); }, aviso);
    const noGrupo = central.lateral.grupos.find((g) => g.projetos.includes(r.id));
    const fixado = central.lateral.fixados.includes(r.id);
    const semRemoto = !r.remoto ? tx('Este projeto não tem remoto.') : undefined;

    return [
      !op.semAbrir && { nome: tx('Abrir'), icone: <Open20Regular />, acao: () => void ir({ tela: 'projeto', id: r.id, aba: 'resumo' }) },
      {
        nome: tx('Abrir em'), icone: <Folder20Regular />, itens: [
          { nome: tx('Editor'), acao: abrir('editor') },
          { nome: tx('Pasta'), acao: abrir('arquivos') },
          { nome: tx('Terminal do sistema'), acao: abrir('terminal') },
          { nome: 'lazygit', acao: abrir('lazygit') },
          !!r.pagina && { nome: tx('Site do remoto'), acao: abrir('remoto') },
        ],
      },
      '-',
      { nome: tx('Nova sessão de IA…'), icone: <Bot20Regular />, acao: () => central.setNova({ projeto: r.id }) },
      { nome: tx('Retomar a última conversa'), icone: <History20Regular />, desligado: !ferramenta, acao: () => void central.retomar(r.id, r.nome, ferramenta!) },
      { nome: tx('Abrir terminal'), icone: <WindowConsole20Regular />, acao: () => void central.abrirShell(r.id, r.nome) },
      telas().some((t) => t.projeto === r.id) && { nome: tx('Fechar os terminais'), acao: () => void central.fecharProjeto(r.id) },
      '-',
      {
        nome: 'Git', icone: <BranchFork20Regular />, itens: [
          {
            nome: tx('Buscar novidades (fetch)'), desligado: !r.remoto, motivo: semRemoto,
            acao: () => void tentar(async () => { await api.fetch(r.id); await atualizar(); }, tx('Fetch concluído')),
          },
          { nome: tx('Pull…'), desligado: !r.remoto || !r.branch, motivo: semRemoto, acao: () => void ir({ tela: 'projeto', id: r.id, aba: 'resumo', fazer: 'pull' }) },
          { nome: tx('Push…'), desligado: !r.remoto || !r.branch || !r.commits, motivo: semRemoto, acao: () => void ir({ tela: 'projeto', id: r.id, aba: 'resumo', fazer: 'push' }) },
        ],
      },
      { nome: r.favorito ? tx('Tirar dos favoritos') : tx('Favoritar'), icone: r.favorito ? <StarOff20Regular /> : <Star20Regular />, acao: marcar('favorito', !r.favorito) },
      {
        nome: tx('Mover para o grupo'), icone: <Organization20Regular />, itens: [
          ...central.lateral.grupos.map((g) => ({ nome: g.nome, desligado: g === noGrupo, acao: () => void central.mudarLateral({ acao: 'mover', projeto: r.id, grupo: g.nome }) })),
          { nome: tx('Novo grupo…'), acao: () => dialogosProjeto.grupo?.(r.id) },
          !!noGrupo && { nome: tx('Tirar do grupo'), acao: () => void central.mudarLateral({ acao: 'mover', projeto: r.id, grupo: null }) },
        ],
      },
      {
        nome: tx('Organizar'), icone: <MoreHorizontal20Regular />, itens: [
          { nome: fixado ? tx('Desafixar de Sessões') : tx('Fixar em Sessões'), acao: () => void central.mudarLateral({ acao: 'fixar', projeto: r.id, fixar: !fixado }) },
          { nome: tx('Trocar o ícone…'), acao: () => dialogosProjeto.icone?.(r) },
          ...(op.ordem ?? []),
          '-',
          { nome: tx('Ocultar da lista'), acao: marcar('oculto', true, tx('Oculto. Dá para mostrar de novo nas Configurações.')) },
        ],
      },
      '-',
      { ...itemCopiar(tx('Copiar o caminho'), r.caminho, avisar, tx('Caminho copiado')), icone: <Copy20Regular /> },
    ];
  };
}
