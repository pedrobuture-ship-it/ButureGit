/** O que o lêmure diz em cada passo, e onde. Os alvos são marcas `data-guia` na tela, não a estrutura dela. */
import type { Aba, Rota } from '../tipos';

export interface Passo {
  /** Tela em que o alvo está; sem ela, fica na que já está. */
  rota?: Rota;
  /** Do preferido para a reserva. Sem alvo, ele fala do meio da tela. */
  alvo?: string[];
  fala: string;
}

const noProjeto = (id: string, aba: Aba): Rota => ({ tela: 'projeto', id, aba });

const SOBRE_ABA: Record<Aba, string> = {
  resumo: 'No Resumo ficam a anotação rápida, os dados do repositório e as conversas antigas com IA.',
  alteracoes: 'Em Alterações você marca os arquivos e faz o commit. O push é um botão à parte, que pergunta antes.',
  commits: 'Em Commits, arraste uma tarefa até o commit que a resolveu: os dois ficam ligados.',
  tarefas: 'Tarefas com prioridade, prazo e branch. São arquivos Markdown seus.',
  notas: 'Notas em Markdown. Dá para colar imagens direto nelas.',
  documentos: 'Fotos, vídeos, PDFs e o que mais você costuma mostrar para a IA. Marque e mande direto para a sessão.',
  branches: 'As branches do repositório, com a situação de cada uma.',
  github: 'Issues e pull requests do GitHub, trazidos pelo gh.',
};

const LATERAL: Passo = { alvo: ['lateral'], fala: 'Seus projetos moram aqui: abertos, favoritos, recentes e grupos. Com o botão direito você organiza.' };
const VISAO: Passo = { alvo: ['visao'], fala: 'Aqui você vê o que falta commitar, o que falta enviar e o que está parado. Clique num quadro para filtrar.' };
const SESSOES: Passo = { alvo: ['sessoes'], fala: 'IA e Terminal abrem uma sessão ao lado do projeto. Quando uma IA esperar você, eu aceno.' };

/** `projeto` é o que ele usa de exemplo; sem nenhum, ele ensina a achar repositórios. */
export function passosDoTour(projeto: string | null): Passo[] {
  return [
    { rota: { tela: 'geral' }, fala: 'Oi! Eu moro aqui no ButureGit. Te mostro a casa em um minuto?' },
    { ...VISAO, rota: { tela: 'geral' } },
    LATERAL,
    ...(projeto
      ? [
          { rota: noProjeto(projeto, 'resumo'), alvo: ['abas'], fala: 'Cada projeto tem suas abas. Tarefas e Notas são suas, em Markdown.' },
          { rota: noProjeto(projeto, 'alteracoes'), alvo: ['aba-alteracoes', 'abas'], fala: SOBRE_ABA.alteracoes },
          { rota: noProjeto(projeto, 'commits'), alvo: ['aba-commits', 'abas'], fala: SOBRE_ABA.commits },
          { ...SESSOES, rota: noProjeto(projeto, 'resumo') },
        ]
      : [{ alvo: ['config'], fala: 'Ainda não achei repositórios. Em Configurações você escolhe as pastas onde eu procuro.' }]),
    { fala: 'É isso! Ctrl+P vai a qualquer lugar, F1 abre a ajuda, e o botão direito em mim mostra o que eu sei fazer.' },
  ];
}

const SOBRE_TELA: Partial<Record<Rota['tela'], string>> = {
  tarefas: 'As tarefas de todos os projetos juntas, para você escolher o que fazer agora.',
  busca: 'A busca procura no texto das tarefas e das notas de todos os projetos.',
  sessoes: 'Aqui ficam as sessões de IA abertas neste computador. Fixe no topo os projetos que você mais usa e abra uma sessão com um clique.',
  config: 'Pastas pesquisadas, programas, aparência e o meu jeito: animado, calmo ou desligado.',
  ajuda: 'Cada tirinha explica um assunto. O botão "Me mostra" leva você até lá.',
};

/** Um tour curto da tela aberta. */
export function passosDaTela(rota: Rota): Passo[] {
  if (rota.tela === 'geral') return [{ ...VISAO, rota }, LATERAL];
  if (rota.tela === 'projeto') {
    const aba: Passo = { rota: noProjeto(rota.id, rota.aba), alvo: [`aba-${rota.aba}`, 'abas'], fala: SOBRE_ABA[rota.aba] };
    return [aba, SESSOES];
  }
  return [{ rota, alvo: ['pagina'], fala: SOBRE_TELA[rota.tela]! }, LATERAL];
}
