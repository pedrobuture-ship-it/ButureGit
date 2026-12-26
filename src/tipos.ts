export type Tipo = 'tarefa' | 'nota';
export type Prioridade = 'urgente' | 'alta' | 'media' | 'baixa';
export type Status = 'a-fazer' | 'fazendo' | 'feita';

export interface Ramo {
  nome: string;
  ultimoCommit: number;
  upstream: string | null;
  situacao: string;
  aFrente: number;
  atras: number;
  juntada: boolean;
  outraPasta: string | null;
}
export interface Operacao {
  tipo: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'stash';
  conflitos: string[];
  nossa: string;
  deles: string;
}
export interface Ramos {
  atual: string | null;
  principal: string | null;
  locais: Ramo[];
  remotas: { nome: string; ultimoCommit: number }[];
  guardados: { hash: string; quando: number; titulo: string }[];
  etiquetas: { nome: string; hash: string }[];
  operacao: Operacao | null;
  desfazer: string | null;
}
export interface Passavel {
  hash: string;
  titulo: string;
  autor: string;
  enviado: boolean;
  juncao: boolean;
}
export interface Previa {
  commits: Passavel[];
  arquivos: string[];
  conflitos: string[] | null;
}
export interface Passo {
  hash: string;
  acao: 'manter' | 'juntar' | 'tirar';
  mensagem: string | null;
}
export type AcaoGit =
  | { tipo: 'trocar'; branch: string; guardar: boolean }
  | { tipo: 'criar'; nome: string; de: string | null; trocar: boolean }
  | { tipo: 'trazer'; remota: string }
  | { tipo: 'renomear'; branch: string; nome: string }
  | { tipo: 'excluir'; branch: string }
  | { tipo: 'juntar'; branch: string; unico: boolean }
  | { tipo: 'rebase'; base: string; aPartir: string | null }
  | { tipo: 'organizar'; passos: Passo[] }
  | { tipo: 'copiar'; hashes: string[] }
  | { tipo: 'reverter'; hash: string }
  | { tipo: 'continuar' }
  | { tipo: 'cancelar' }
  | { tipo: 'resolver'; caminho: string; lado: 'nossa' | 'deles' | 'marcar' }
  | { tipo: 'desfazer' }
  | { tipo: 'guardar'; mensagem: string }
  | { tipo: 'restaurar'; hash: string }
  | { tipo: 'etiquetar'; hash: string; nome: string }
  | { tipo: 'excluirEtiqueta'; nome: string }
  | { tipo: 'enviarEtiqueta'; nome: string };

export interface Branch {
  nome: string;
  ultimoCommit: number;
  upstream: string | null;
  situacao: string;
}

export interface Repo {
  id: string;
  nome: string;
  caminho: string;
  branch: string | null;
  commits: number;
  ultimoCommit: number | null;
  alteracoes: number;
  semPush: number;
  atras: number;
  remoto: string | null;
  pagina: string | null;
  branches: Branch[];
  worktrees: string[];
  ultimoFetch: number | null;
  primeiroCommit: string | null;
  erro: string | null;
  tarefasAbertas: number;
  tarefasTotal: number;
  notas: number;
  documentos: number;
  aRevisar: number;
  notasNoRepo: boolean;
  notasPendentes: number;
  notasProblema: string | null;
  notasNoRemoto: boolean;
  notasCopia: boolean;
  favorito: boolean;
}

export interface Orfao {
  id: string;
  nome: string;
  caminho: string;
}

export interface Panorama {
  repos: Repo[];
  orfaos: Orfao[];
  varridoEm: number;
}

export interface Edicao {
  titulo: string;
  prioridade: Prioridade;
  status: Status;
  prazo: string | null;
  branch: string | null;
  corpo: string;
}

export interface Vinculo {
  hash: string;
  titulo: string;
  data: string | null;
}

export interface Ligacao {
  item: Item;
  desfazer: number;
}

export interface Item extends Edicao {
  projeto: string;
  tipo: Tipo;
  arquivo: string;
  criada: string | null;
  concluida: string | null;
  commits: Vinculo[];
  sessao: string | null;
  versao: string;
  aviso: string | null;
}

export interface Config {
  pastas: string[];
  incluirOcultas: boolean;
  profundidade: number;
  ocultos: string[];
  favoritos: string[];
  pastaDados: string;
  tema: 'sistema' | 'claro' | 'escuro';
  diasParado: number;
  gitNome: string;
  gitEmail: string;
  avisarSessoes: boolean;
  mascote: 'animado' | 'calmo' | 'desligado';
  sons: boolean;
  /** De 0 a 100. */
  volume: number;
  sonsMascote: boolean;
  avisarAtualizacao: boolean;
  programas: { editor: string; terminal: string; arquivos: string; lazygit: string; claude: string; agy: string; codex: string; gemini: string; opencode: string; shell: string };
}

export interface Tudo {
  projetos: { id: string; nome: string; caminho: string }[];
  tarefas: Item[];
}

export interface PlanoPush {
  branch: string;
  remoto: string;
  destino: string;
  commits: number;
  criaUpstream: boolean;
}

export interface EntradaGitHub {
  number: number;
  title: string;
  url: string;
}

export interface Uso {
  maisUsados: { projeto: string; vezes: number }[];
  /** Dias desde que começou a contar. */
  dias: number;
}

export interface NotaRecente {
  projeto: string;
  arquivo: string;
  titulo: string;
  quando: number;
}

export type Aba = 'resumo' | 'alteracoes' | 'commits' | 'tarefas' | 'notas' | 'documentos' | 'branches' | 'github';

export type Rota =
  | { tela: 'geral' }
  | { tela: 'tarefas' }
  | { tela: 'busca'; consulta?: string }
  | { tela: 'sessoes' }
  | { tela: 'config' }
  | { tela: 'ajuda' }
  | { tela: 'projeto'; id: string; aba: Aba; arquivo?: string; commit?: string; revisar?: boolean; ramo?: string; fazer?: 'pull' | 'push' };

export interface Passagem {
  hash: string;
  data: number;
  autor: string;
  titulo: string;
}

export interface Referencia {
  nome: string;
  tipo: 'atual' | 'branch' | 'remota' | 'tag' | 'head';
}

export interface Traco {
  de: number;
  para: number;
  parte: 'cima' | 'baixo' | 'toda';
}

export interface Commit {
  hash: string;
  pais: string[];
  autor: string;
  data: number;
  registrado: number;
  titulo: string;
  refs: Referencia[];
  semPush: boolean;
  coluna: number;
  tracos: Traco[];
}

export interface Historico {
  commits: Commit[];
  total: number;
  colunas: number;
}

export interface Arquivo {
  caminho: string;
  antigo: string | null;
  situacao: string;
  mais: number | null;
  menos: number | null;
  submodulo: boolean;
}

export interface Detalhe {
  hash: string;
  pais: string[];
  autor: string;
  data: number;
  registrado: number;
  titulo: string;
  mensagem: string;
  arquivos: Arquivo[];
}

export interface LinhaDiff {
  tipo: ' ' | '+' | '-';
  antes: number | null;
  depois: number | null;
  texto: string;
}

export interface DiffArquivo {
  binario: boolean;
  blocos: { cabecalho: string; linhas: LinhaDiff[] }[];
  totalLinhas: number;
  cortado: boolean;
}

export interface Revisao {
  hash: string;
  titulo: string;
  data: string | null;
  revisado: boolean;
  comentario: string;
}

export interface Revisoes {
  /** Commits gravados antes disto não são cobrados. */
  desde: number;
  lista: Revisao[];
}

/** Commit ligado a uma tarefa que saiu do histórico (rebase ou amend). */
export interface Perdido {
  arquivo: string;
  tarefa: string;
  hash: string;
  titulo: string;
  sugestao: string | null;
}

export type Visibilidade = 'privado' | 'publico' | 'desconhecida';
export type Escolha = 'meu' | 'deles' | 'ambos';
export interface Destino {
  remoto: string;
  url: string;
  visibilidade: Visibilidade;
  semEscrita: boolean;
}
export interface PlanoEnvio {
  destino: Destino;
  liberado: boolean;
  arquivos: { situacao: string; caminho: string }[];
  suspeitas: { arquivo: string; tipo: string }[];
  atras: number;
  haOQueEnviar: boolean;
  assinatura: string;
}
export interface Conflito {
  caminho: string;
  meu: string | null;
  deles: string | null;
}
export interface Recebimento {
  novidades: number;
  conflitos: Conflito[];
}

export type Ferramenta = 'claude' | 'antigravity' | 'codex' | 'gemini' | 'opencode';
export type Situacao = 'esperando' | 'falhou' | 'trabalhando' | 'ociosa' | 'aberta' | 'terminou' | 'parada';
export interface Sessao {
  chave: string;
  ferramenta: Ferramenta;
  ferramentaNome: string;
  nome: string | null;
  pasta: string;
  projeto: string | null;
  situacao: Situacao;
  esperando: string | null;
  inicio: number | null;
  viva: boolean;
  conectavel: boolean;
  instrucao: string | null;
  terminal: number | null;
  /** Conversa do Claude, para retomar. */
  sessaoId: string | null;
  /** Em quantos lugares está aberta. */
  copias: number;
}
export interface GrupoLateral {
  nome: string;
  recolhido: boolean;
  projetos: string[];
}
export interface Conversa {
  sessao: string;
  nome: string;
  pasta: string;
  projeto: string | null;
  visto: number;
  fixada: boolean;
}
export interface Lateral {
  grupos: GrupoLateral[];
  recentes: string[];
  conversas: Conversa[];
  /** Ícone escolhido, por projeto. */
  icones: Record<string, string>;
  /** Ordem escolhida, por seção. */
  ordens: Record<string, string[]>;
  secoes: string[];
  menu: string[];
  /** Projetos fixados na tela Sessões. */
  fixados: string[];
  /** Última ferramenta de IA iniciada, por projeto. */
  ferramentas: Record<string, Ferramenta>;
  aviso: string | null;
}
/** Um item que está na lixeira do sistema. */
export interface Excluido {
  chave: string;
  quando: number;
  item: Item;
}
export type AcaoLateral =
  | { acao: 'visitar'; projeto: string }
  | { acao: 'criarGrupo'; nome: string }
  | { acao: 'renomearGrupo'; grupo: string; nome: string }
  | { acao: 'excluirGrupo'; grupo: string }
  | { acao: 'recolher'; grupo: string; recolhido: boolean }
  | { acao: 'mover'; projeto: string; grupo: string | null }
  | { acao: 'icone'; projeto: string; icone: string | null }
  | { acao: 'ordenarProjetos'; secao: string; grupo: string | null; projetos: string[] }
  | { acao: 'ordenarGrupos'; grupos: string[] }
  | { acao: 'ordenarSecoes'; secoes: string[] }
  | { acao: 'ordenarMenu'; menu: string[] }
  | { acao: 'fixar'; projeto: string; fixar: boolean }
  | { acao: 'ordenarFixados'; projetos: string[] }
  | { acao: 'fixarConversa'; sessao: string; fixar: boolean };
export interface Painel {
  sessoes: Sessao[];
  apps: string[];
  ferramentas: { ferramenta: Ferramenta; nome: string; instalada: boolean }[];
  aviso: string | null;
}
export interface InfoTerminal {
  id: number;
  chave: string | null;
  projeto: string | null;
  titulo: string;
  encerraAoFechar: boolean;
  shell: boolean;
}
export type Mensagem = { tipo: 'dados'; base64: string } | { tipo: 'saiu'; codigo: number; continuar: string | null };

export interface Mudanca {
  caminho: string;
  antigo: string | null;
  situacao: string;
  novo: boolean;
  parcial: boolean;
  submodulo: boolean;
  /** Muda quando o arquivo é gravado de novo. */
  versao: string;
}

export interface Alteracoes {
  branch: string | null;
  impedimento: string | null;
  arquivos: Mudanca[];
}

/** Conversa guardada por uma ferramenta de IA neste computador. */
export interface Antiga {
  ferramenta: Ferramenta;
  ferramentaNome: string;
  id: string;
  titulo: string;
  pasta: string;
  quando: number;
}

/** Um arquivo da aba Documentos. O nome basta: o caminho fica só no Rust. */
export interface Documento {
  nome: string;
  tamanho: number;
  /** Milissegundos desde 1970. */
  quando: number;
  especie: 'imagem' | 'video' | 'pdf' | 'outro';
  fixado: boolean;
}
export interface ProgressoCopia {
  id: number;
  nome: string;
  feito: number;
  total: number;
  fim: boolean;
  erro: string | null;
}
