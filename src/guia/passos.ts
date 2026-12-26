/** O que o lêmure diz em cada passo, e onde. Os alvos são marcas `data-guia` na tela, não a estrutura dela. */
import type { Aba, Rota } from '../tipos';
import { tx } from '../i18n';

export interface Passo {
  /** Tela em que o alvo está; sem ela, fica na que já está. */
  rota?: Rota;
  /** Do preferido para a reserva. Sem alvo, ele fala do meio da tela. */
  alvo?: string[];
  fala: string;
}

const noProjeto = (id: string, aba: Aba): Rota => ({ tela: 'projeto', id, aba });

const SOBRE_ABA: Record<Aba, string> = {
  get resumo() { return tx('No Resumo ficam a anotação rápida, os dados do repositório e as conversas antigas com IA.'); },
  get alteracoes() { return tx('Em Alterações você marca os arquivos e faz o commit. O push é um botão à parte, que pergunta antes.'); },
  get commits() { return tx('Arraste uma tarefa até o commit que a resolveu. Com o botão direito no commit: nova branch, tag, copiar ou reverter.'); },
  get tarefas() { return tx('Tarefas com prioridade, prazo e branch. São arquivos Markdown seus.'); },
  get notas() { return tx('Notas em Markdown. Dá para colar imagens direto nelas.'); },
  get documentos() { return tx('Fotos, vídeos, PDFs e o que mais você costuma mostrar para a IA. Marque e mande direto para a sessão.'); },
  get branches() { return tx('Aqui dá para trocar, juntar, fazer rebase, guardar e desfazer. O botão direito numa branch abre as ações dela.'); },
  get github() { return tx('Issues e pull requests do GitHub, trazidos pelo gh.'); },
};

const LATERAL: Passo = { alvo: ['lateral'], get fala() { return tx('Seus projetos moram aqui: abertos, favoritos, recentes e grupos. Com o botão direito você organiza.'); } };
const VISAO: Passo = { alvo: ['visao'], get fala() { return tx('Aqui você vê o que falta commitar, o que falta enviar e o que está parado. Clique num quadro para filtrar.'); } };
const SESSOES: Passo = { alvo: ['sessoes'], get fala() { return tx('IA e Terminal abrem uma sessão ao lado do projeto. Quando uma IA esperar você, eu aceno.'); } };

/** `projeto` é o que ele usa de exemplo; sem nenhum, ele ensina a achar repositórios. */
export function passosDoTour(projeto: string | null): Passo[] {
  return [
    { rota: { tela: 'geral' }, fala: tx('Oi! Eu moro aqui no ButureGit. Te mostro a casa em um minuto?') },
    { ...VISAO, rota: { tela: 'geral' } },
    LATERAL,
    ...(projeto
      ? [
          { rota: noProjeto(projeto, 'resumo'), alvo: ['abas'], fala: tx('Cada projeto tem suas abas. Tarefas e Notas são suas, em Markdown.') },
          { rota: noProjeto(projeto, 'alteracoes'), alvo: ['aba-alteracoes', 'abas'], fala: SOBRE_ABA.alteracoes },
          { rota: noProjeto(projeto, 'commits'), alvo: ['aba-commits', 'abas'], fala: SOBRE_ABA.commits },
          { ...SESSOES, rota: noProjeto(projeto, 'resumo') },
        ]
      : [{ alvo: ['config'], fala: tx('Ainda não achei repositórios. Em Configurações você escolhe as pastas onde eu procuro.') }]),
    { fala: tx('É isso! Ctrl+P vai a qualquer lugar, F1 abre a ajuda, e o botão direito funciona em quase tudo, inclusive em mim.') },
  ];
}

const SOBRE_TELA: Partial<Record<Rota['tela'], string>> = {
  get tarefas() { return tx('As tarefas de todos os projetos juntas, para você escolher o que fazer agora.'); },
  get busca() { return tx('A busca procura no texto das tarefas e das notas de todos os projetos.'); },
  get sessoes() { return tx('Aqui ficam as sessões de IA abertas neste computador. Fixe no topo os projetos que você mais usa e abra uma sessão com um clique.'); },
  get config() { return tx('Pastas pesquisadas, programas, aparência e o meu jeito: animado, calmo ou desligado.'); },
  get ajuda() { return tx('Cada tirinha explica um assunto. O botão "Me mostra" leva você até lá.'); },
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
