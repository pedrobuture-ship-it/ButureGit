import { invoke as chamar, type Channel } from '@tauri-apps/api/core';
import { tr } from './i18n';
import type { Config, Detalhe, DiffArquivo, Edicao, Historico, Ligacao, EntradaGitHub, Item, Panorama, Perdido, PlanoPush, Revisoes, Tipo, Tudo, Destino, Escolha, PlanoEnvio, Recebimento, Ferramenta, InfoTerminal, Mensagem, Painel, Lateral, AcaoLateral, Excluido, Alteracoes, Antiga, Uso, NotaRecente, Documento, ProgressoCopia, Ramos, Previa, AcaoGit, Passagem } from './tipos';

// Campos de texto escritos pelo Rust; o resto é da pessoa e não é traduzido.
const DO_APP = new Set(['aviso', 'erro', 'instrucao']);

function traduzir<T>(v: T, campo = ''): T {
  if (typeof v === 'string') return (DO_APP.has(campo) ? tr(v) : v) as T;
  if (Array.isArray(v)) return v.map((x) => traduzir(x, campo)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, traduzir(x, k)])) as T;
  return v;
}

// As respostas que são uma mensagem para a pessoa.
const MENSAGENS = new Set(['fetch', 'pull', 'push', 'fetch_todos', 'operar_ramos']);

function invoke<T>(comando: string, args?: Record<string, unknown>): Promise<T> {
  return chamar<T>(comando, args).then(
    (r) => (MENSAGENS.has(comando) ? (Array.isArray(r) ? (r.map((x) => tr(String(x))) as T) : (tr(String(r)) as T)) : traduzir(r)),
    (e) => {
      throw typeof e === 'string' ? tr(e) : traduzir(e && typeof e === 'object' && 'mensagem' in e ? { ...e, mensagem: tr(String((e as Falha).mensagem)) } : e);
    },
  );
}

export interface Falha {
  mensagem: string;
  atual: Item | null;
}

export function mensagemDe(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object' && 'mensagem' in e) return String((e as Falha).mensagem);
  return e instanceof Error ? e.message : String(e);
}

export const api = {
  panorama: () => invoke<Panorama>('panorama'),
  config: () => invoke<Config>('config_ler'),
  definirIdioma: (lingua: string) => invoke<void>('definir_idioma', { lingua }),
  salvarConfig: (config: Config) => invoke<void>('config_salvar', { config }),
  itens: (projeto: string, tipo: Tipo) => invoke<Item[]>('itens', { projeto, tipo }),
  todasTarefas: () => invoke<Tudo>('todas_tarefas'),
  criar: (projeto: string, tipo: Tipo, edicao: Edicao) => invoke<Item>('criar_item', { projeto, tipo, edicao }),
  salvar: (projeto: string, tipo: Tipo, arquivo: string, edicao: Edicao, versao: string) =>
    invoke<Item>('salvar_item', { projeto, tipo, arquivo, edicao, versao }),
  excluir: (projeto: string, tipo: Tipo, arquivo: string) => invoke<void>('excluir_item', { projeto, tipo, arquivo }),
  lixeira: (projeto: string, tipo: Tipo) => invoke<Excluido[]>('lixeira', { projeto, tipo }),
  recuperar: (projeto: string, tipo: Tipo, chave: string) => invoke<Item>('recuperar_item', { projeto, tipo, chave }),
  anexar: (projeto: string, nome: string, base64: string) => invoke<string>('anexar', { projeto, nome, base64 }),
  colarImagem: (projeto: string) => invoke<string>('colar_imagem', { projeto }),
  lerAnexo: (projeto: string, link: string) => invoke<string>('ler_anexo', { projeto, link }),
  copiarParaIa: (projeto: string, tipo?: Tipo, arquivo?: string) =>
    invoke<void>('copiar_para_ia', { projeto, tipo: tipo ?? null, arquivo: arquivo ?? null }),
  abrir: (projeto: string, destino: string) => invoke<void>('abrir', { projeto, destino }),
  abrirArquivo: (projeto: string, caminho: string, onde: 'editor' | 'pasta') => invoke<void>('abrir_arquivo', { projeto, caminho, onde }),
  historicoArquivo: (projeto: string, caminho: string) => invoke<Passagem[]>('historico_arquivo', { projeto, caminho }),
  abrirItem: (projeto: string, tipo: Tipo, arquivo: string) => invoke<void>('abrir_item', { projeto, tipo, arquivo }),
  abrirUrl: (url: string) => invoke<void>('abrir_url', { url }),
  abrirPastaDados: () => invoke<void>('abrir_pasta_dados'),
  marcar: (projeto: string, marca: 'favorito' | 'oculto', valor: boolean) =>
    invoke<void>('marcar', { projeto, marca, valor }),
  religar: (orfao: string, projeto: string) => invoke<void>('religar', { orfao, projeto }),
  buscar: (consulta: string) => invoke<Item[]>('buscar', { consulta }),
  exportar: () => invoke<string>('exportar'),
  fetch: (projeto: string) => invoke<string>('fetch', { projeto }),
  fetchTodos: () => invoke<string[]>('fetch_todos'),
  pull: (projeto: string) => invoke<string>('pull', { projeto }),
  planejarPush: (projeto: string) => invoke<PlanoPush>('planejar_push', { projeto }),
  push: (projeto: string, plano: PlanoPush) => invoke<string>('push', { projeto, plano }),
  historico: (projeto: string, branch: string | null, limite: number) => invoke<Historico>('historico', { projeto, branch, limite }),
  commit: (projeto: string, hash: string) => invoke<Detalhe>('commit', { projeto, hash }),
  diff: (projeto: string, hash: string, caminho: string, antigo: string | null, completo: boolean) =>
    invoke<DiffArquivo>('diff', { projeto, hash, caminho, antigo, completo }),
  ligarCommits: (projeto: string, arquivo: string, versao: string, hashes: string[], concluir: boolean) =>
    invoke<Ligacao>('ligar_commits', { projeto, arquivo, versao, hashes, concluir }),
  desligarCommit: (projeto: string, arquivo: string, versao: string, hash: string) =>
    invoke<Ligacao>('desligar_commit', { projeto, arquivo, versao, hash }),
  revisoes: (projeto: string) => invoke<Revisoes>('revisoes', { projeto }),
  /** Sem `comentario`, mantém o que já havia. */
  revisar: (projeto: string, hashes: string[], revisado: boolean, comentario?: string) =>
    invoke<void>('revisar', { projeto, hashes, revisado, comentario: comentario ?? null }),
  vinculosPerdidos: (projeto: string) => invoke<Perdido[]>('vinculos_perdidos', { projeto }),
  religarCommit: (projeto: string, arquivo: string, versao: string, antigo: string, novo: string) =>
    invoke<Ligacao>('religar_commit', { projeto, arquivo, versao, antigo, novo }),
  ativarNotas: (projeto: string) => invoke<void>('ativar_notas', { projeto }),
  desativarNotas: (projeto: string) => invoke<void>('desativar_notas', { projeto }),
  descartarCopia: (projeto: string) => invoke<void>('descartar_copia', { projeto }),
  destinoDasNotas: (projeto: string) => invoke<Destino>('destino_das_notas', { projeto }),
  liberarEnvio: (projeto: string, liberar: boolean) => invoke<void>('liberar_envio', { projeto, liberar }),
  planejarEnvio: (projeto: string) => invoke<PlanoEnvio>('planejar_envio', { projeto }),
  enviarNotas: (projeto: string, plano: PlanoEnvio) => invoke<void>('enviar_notas', { projeto, plano }),
  receberNotas: (projeto: string, escolhas: Record<string, Escolha>) => invoke<Recebimento>('receber_notas', { projeto, escolhas }),
  painelSessoes: () => invoke<Painel>('painel_sessoes'),
  abrirSessao: (chave: string, colunas: number, linhas: number, canal: Channel<Mensagem>) =>
    invoke<InfoTerminal>('abrir_sessao', { chave, colunas, linhas, canal }),
  novaSessao: (projeto: string, ferramenta: Ferramenta, tarefa: string | null, worktree: boolean, fundo: boolean, colunas: number, linhas: number, canal: Channel<Mensagem>) =>
    invoke<InfoTerminal>('nova_sessao', { projeto, ferramenta, tarefa, worktree, fundo, colunas, linhas, canal }),
  abrirShell: (projeto: string, colunas: number, linhas: number, canal: Channel<Mensagem>) =>
    invoke<InfoTerminal>('abrir_shell', { projeto, colunas, linhas, canal }),
  lateral: () => invoke<Lateral>('lateral'),
  mudarLateral: (acao: AcaoLateral) => invoke<Lateral>('mudar_lateral', { acao }),
  retomarConversa: (sessao: string, colunas: number, linhas: number, canal: Channel<Mensagem>) =>
    invoke<InfoTerminal>('retomar_conversa', { sessao, colunas, linhas, canal }),
  terminaisOcupados: () => invoke<number[]>('terminais_ocupados'),
  retomarSessao: (projeto: string, ferramenta: Ferramenta, colunas: number, linhas: number, canal: Channel<Mensagem>) =>
    invoke<InfoTerminal>('retomar_sessao', { projeto, ferramenta, colunas, linhas, canal }),
  escreverTerminal: (id: number, dados: string) => invoke<void>('escrever_terminal', { id, dados }),
  redimensionarTerminal: (id: number, colunas: number, linhas: number) => invoke<void>('redimensionar_terminal', { id, colunas, linhas }),
  fecharTerminal: (id: number) => invoke<void>('fechar_terminal', { id }),
  pedidoParaIa: (projeto: string, arquivo: string) => invoke<string>('pedido_para_ia', { projeto, arquivo }),
  entregarTarefa: (projeto: string, arquivo: string, sessao: string) => invoke<Item>('entregar_tarefa', { projeto, arquivo, sessao }),
  lerArea: () => invoke<string>('ler_area'),
  escreverArea: (texto: string) => invoke<void>('escrever_area', { texto }),
  avisarSistema: (titulo: string, texto: string) => invoke<void>('avisar_sistema', { titulo, texto }),
  desfazer: (numero: number) => invoke<Item>('desfazer', { numero }),
  alteracoes: (projeto: string) => invoke<Alteracoes>('alteracoes', { projeto }),
  diffAlteracao: (projeto: string, caminho: string, completo: boolean) => invoke<DiffArquivo>('diff_alteracao', { projeto, caminho, completo }),
  ramos: (projeto: string) => invoke<Ramos>('ramos', { projeto }),
  previaMerge: (projeto: string, branch: string) => invoke<Previa>('previa_merge', { projeto, branch }),
  previaRebase: (projeto: string, base: string | null) => invoke<Previa>('previa_rebase', { projeto, base }),
  operarRamos: (projeto: string, acao: AcaoGit) => invoke<string>('operar_ramos', { projeto, acao }),
  pedidoConflitos: (projeto: string) => invoke<string>('pedido_conflitos', { projeto }),
  commitar: (projeto: string, caminhos: string[], mensagem: string) => invoke<string>('commitar', { projeto, caminhos, mensagem }),
  conversas: (projeto: string) => invoke<Antiga[]>('conversas', { projeto }),
  retomarAntiga: (projeto: string, ferramenta: Ferramenta, id: string, colunas: number, linhas: number, canal: Channel<Mensagem>) =>
    invoke<InfoTerminal>('retomar_antiga', { projeto, ferramenta, id, colunas, linhas, canal }),
  uso: () => invoke<Uso>('uso'),
  apagarUso: () => invoke<void>('apagar_uso'),
  documentos: (projeto: string) => invoke<Documento[]>('documentos', { projeto }),
  escolherDocumentos: (projeto: string, canal: Channel<ProgressoCopia>) => invoke<void>('escolher_documentos', { projeto, canal }),
  iniciarDocumento: (projeto: string, nome: string, tamanho: number) => invoke<number>('iniciar_documento', { projeto, nome, tamanho }),
  pedacoDocumento: (id: number, base64: string) => invoke<void>('pedaco_documento', { id, base64 }),
  concluirDocumento: (id: number) => invoke<string>('concluir_documento', { id }),
  cancelarDocumento: (id: number) => invoke<void>('cancelar_documento', { id }),
  renomearDocumento: (projeto: string, nome: string, novo: string) => invoke<string>('renomear_documento', { projeto, nome, novo }),
  fixarDocumento: (projeto: string, nome: string, fixar: boolean) => invoke<void>('fixar_documento', { projeto, nome, fixar }),
  excluirDocumento: (projeto: string, nome: string) => invoke<void>('excluir_documento', { projeto, nome }),
  miniaturaDocumento: (projeto: string, nome: string) => invoke<string | null>('miniatura_documento', { projeto, nome }),
  verDocumento: (projeto: string, nome: string) => invoke<string>('ver_documento', { projeto, nome }),
  abrirDocumento: (projeto: string, nome: string) => invoke<void>('abrir_documento', { projeto, nome }),
  mostrarDocumentos: (projeto: string) => invoke<void>('mostrar_documentos', { projeto }),
  copiarCaminhos: (projeto: string, nomes: string[]) => invoke<void>('copiar_caminhos', { projeto, nomes }),
  pedidoDocumentos: (projeto: string, nomes: string[]) => invoke<string>('pedido_documentos', { projeto, nomes }),
  quadrosDocumento: (projeto: string, nome: string, quantos: number) => invoke<string>('quadros_documento', { projeto, nome, quantos }),
  tocarSom: (som: string, volume: number) => invoke<void>('tocar_som', { som, volume }),
  falarSom: (texto: string, volume: number) => invoke<void>('falar_som', { texto, volume }),
  dancarSom: (volume: number | null) => invoke<void>('dancar_som', { volume }),
  notasRecentes: () => invoke<NotaRecente[]>('notas_recentes'),
  github: (projeto: string) => invoke<{ issues: EntradaGitHub[]; prs: EntradaGitHub[] }>('github', { projeto }),
};
