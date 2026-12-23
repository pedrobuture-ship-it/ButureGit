import { Badge } from '@fluentui/react-components';
import {
  Bot16Regular, CheckmarkCircle16Regular, Circle16Regular, ErrorCircle16Regular, PauseCircle16Regular,
  PersonQuestionMark16Regular, Play16Regular, Stop16Regular,
} from '@fluentui/react-icons';
import { useCentral } from '../central';
import type { Situacao } from '../tipos';

const SITUACOES: Record<Situacao, { nome: string; cor: 'warning' | 'danger' | 'brand' | 'informative' | 'success'; Icone: typeof Play16Regular }> = {
  esperando: { nome: 'Esperando você', cor: 'warning', Icone: PersonQuestionMark16Regular },
  falhou: { nome: 'Falhou', cor: 'danger', Icone: ErrorCircle16Regular },
  trabalhando: { nome: 'Trabalhando', cor: 'brand', Icone: Play16Regular },
  ociosa: { nome: 'Ociosa', cor: 'informative', Icone: PauseCircle16Regular },
  aberta: { nome: 'Aberta', cor: 'informative', Icone: Circle16Regular },
  terminou: { nome: 'Terminou', cor: 'success', Icone: CheckmarkCircle16Regular },
  parada: { nome: 'Parada', cor: 'informative', Icone: Stop16Regular },
};

export function SeloSituacao({ situacao }: { situacao: Situacao }) {
  const { nome, cor, Icone } = SITUACOES[situacao];
  return <Badge appearance="tint" color={cor} icon={<Icone />}>{nome}</Badge>;
}

/** IAs abertas em um projeto, para a lista e o cabeçalho. É só informação: não parece um botão. */
export function SelosIA({ projeto }: { projeto: string }) {
  const { painel } = useCentral();
  const vivas = painel.sessoes.filter((s) => s.viva && s.projeto === projeto);
  if (vivas.length === 0) return null;
  const esperando = vivas.some((s) => s.situacao === 'esperando');
  const nomes = [...new Set(vivas.map((s) => s.ferramentaNome))].join(', ');
  return (
    <span className={esperando ? 'selo-ia esperando' : 'selo-ia'} title={esperando ? `${nomes}: esperando você` : nomes}>
      <Bot16Regular />
      {vivas.length} IA{esperando ? ' · espera você' : ''}
    </span>
  );
}
