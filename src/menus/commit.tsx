// O que o botão direito num commit oferece.
import {
  Add20Regular, ArrowUndo20Regular, BranchFork20Regular, Comment20Regular, CheckmarkCircle20Regular, Circle20Regular, Copy20Regular, Globe20Regular,
  ReOrder20Regular, Tag20Regular, TaskListAdd20Regular, DocumentCopy20Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import type { Git } from '../componentes/Git';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import type { Commit, Item, Repo } from '../tipos';
import { itemCopiar, type Entrada } from './base';

interface Opcoes {
  /** A seleção, se este commit faz parte dela; senão, só ele. */
  hashes: string[];
  revisado: boolean;
  revisar: (revisado: boolean) => void;
  comentar: () => void;
  criarTarefa: () => void;
  tarefas: Item[];
  ligar: (t: Item) => void;
}

export function useMenuCommit(repo: Repo, git: Git) {
  const { tentar, avisar } = useApp();
  return (commit: Commit, op: Opcoes): Entrada[] => {
    const ramos = git.ramos;
    const parado = !ramos || git.ocupado || !!ramos.operacao;
    const atual = ramos?.atual;
    // Só o que a aba Branches também mostra: a branch das notas nunca entra.
    const locais = commit.refs.filter((r) => r.tipo === 'branch' && ramos?.locais.some((l) => l.nome === r.nome));
    const remotas = commit.refs.filter((r) => r.tipo === 'remota' && !r.nome.endsWith('/HEAD') && !r.nome.endsWith('/buturegit-notes'));
    const etiquetas = commit.refs.filter((r) => r.tipo === 'tag' && ramos?.etiquetas.some((e) => e.nome === r.nome));
    const github = repo.pagina?.startsWith('https://github.com/') ? repo.pagina : null;

    return [
      ...locais.map((r): Entrada => ({
        nome: tx('Branch {0}', r.nome), icone: <BranchFork20Regular />, desligado: parado, itens: [
          { nome: tx('Trocar para {0}', r.nome), acao: () => git.trocar(r.nome) },
          { nome: tx('Juntar em {0}…', atual), desligado: !atual, acao: () => git.abrir({ tipo: 'juntar', branch: r.nome }) },
          { nome: tx('Rebase de {0} para cima dela…', atual), desligado: !atual, acao: () => git.abrir({ tipo: 'rebase', base: r.nome }) },
        ],
      })),
      ...remotas.map((r): Entrada => ({
        nome: tx('Juntar {0} em {1}…', r.nome, atual), icone: <BranchFork20Regular />, desligado: parado || !atual,
        acao: () => git.abrir({ tipo: 'juntar', branch: r.nome }),
      })),
      '-',
      { nome: tx('Nova branch daqui…'), icone: <Add20Regular />, desligado: parado, acao: () => git.abrir({ tipo: 'criar', de: commit.hash, deNome: commit.titulo }) },
      { nome: tx('Criar tag…'), icone: <Tag20Regular />, desligado: parado, acao: () => git.abrir({ tipo: 'etiquetar', hash: commit.hash }) },
      ...etiquetas.map((r): Entrada => ({
        nome: tx('Tag {0}', r.nome), icone: <Tag20Regular />, desligado: parado, itens: [
          !!repo.remoto && { nome: tx('Enviar'), acao: () => void git.agir({ tipo: 'enviarEtiqueta', nome: r.nome }) },
          { nome: tx('Excluir daqui'), acao: () => void git.agir({ tipo: 'excluirEtiqueta', nome: r.nome }) },
        ],
      })),
      {
        nome: op.hashes.length > 1 ? tx('Copiar {0} commits para a branch atual', op.hashes.length) : tx('Copiar para a branch atual'),
        icone: <DocumentCopy20Regular />, desligado: parado || !atual, acao: () => git.copiar(op.hashes),
      },
      { nome: tx('Reverter este commit'), icone: <ArrowUndo20Regular />, desligado: parado || !atual, acao: () => git.reverter(commit.hash, commit.titulo) },
      !!commit.semPush && { nome: tx('Organizar commits sem push…'), icone: <ReOrder20Regular />, desligado: parado || !atual, acao: () => git.abrir({ tipo: 'organizar' }) },
      '-',
      {
        nome: op.revisado ? tx('Tirar a marca de revisado') : tx('Marcar como revisado'),
        icone: op.revisado ? <Circle20Regular /> : <CheckmarkCircle20Regular />, atalho: 'R', acao: () => op.revisar(!op.revisado),
      },
      { nome: tx('Comentar…'), icone: <Comment20Regular />, acao: op.comentar },
      {
        nome: tx('Tarefa'), icone: <TaskListAdd20Regular />, itens: [
          { nome: tx('Criar tarefa'), acao: op.criarTarefa },
          '-',
          ...op.tarefas.map((t) => ({ nome: tx('Ligar a “{0}”', t.titulo), acao: () => op.ligar(t) })),
        ],
      },
      '-',
      !!github && {
        nome: tx('Abrir no GitHub'), icone: <Globe20Regular />, desligado: commit.semPush, motivo: tx('Ainda não foi enviado (sem push)'),
        acao: () => void tentar(() => api.abrirUrl(`${github}/commit/${commit.hash}`)),
      },
      {
        nome: tx('Copiar'), icone: <Copy20Regular />, itens: [
          itemCopiar(tx('Copiar o hash'), commit.hash, avisar, tx('Hash copiado')),
          itemCopiar(tx('Copiar o título'), commit.titulo, avisar, tx('Título copiado')),
        ],
      },
    ];
  };
}
