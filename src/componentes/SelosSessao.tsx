import { Badge } from '@fluentui/react-components';
import {
  Bot16Regular, CheckmarkCircle16Regular, Circle16Regular, ErrorCircle16Regular, PauseCircle16Regular,
  PersonQuestionMark16Regular, Play16Regular, Stop16Regular,
} from '@fluentui/react-icons';
import { useCentral } from '../central';
import type { Situacao } from '../tipos';
import { tx } from '../i18n';

const SITUACOES: Record<Situacao, { nome: string; cor: 'warning' | 'danger' | 'brand' | 'informative' | 'success'; Icone: typeof Play16Regular }> = {
  esperando: { get nome() { return tx('Esperando você'); }, cor: 'warning', Icone: PersonQuestionMark16Regular },
  falhou: { get nome() { return tx('Falhou'); }, cor: 'danger', Icone: ErrorCircle16Regular },
  trabalhando: { get nome() { return tx('Trabalhando'); }, cor: 'brand', Icone: Play16Regular },
  ociosa: { get nome() { return tx('Ociosa'); }, cor: 'informative', Icone: PauseCircle16Regular },
  aberta: { get nome() { return tx('Aberta'); }, cor: 'informative', Icone: Circle16Regular },
  terminou: { get nome() { return tx('Terminou'); }, cor: 'success', Icone: CheckmarkCircle16Regular },
  parada: { get nome() { return tx('Parada'); }, cor: 'informative', Icone: Stop16Regular },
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
    <span className={esperando ? 'selo-ia esperando' : 'selo-ia'} title={esperando ? tx('{0}: esperando você', nomes) : nomes}>
      <Bot16Regular />
      {tx('{0} IA{1}', vivas.length, esperando ? tx(' · espera você') : '')}
    </span>
  );
}
