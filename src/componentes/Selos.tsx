import { Badge } from '@fluentui/react-components';
import { CalendarLtr12Regular, Warning12Regular } from '@fluentui/react-icons';
import type { Item, Prioridade } from '../tipos';
import { dataCurta, isoDe, PRIORIDADES, STATUS } from '../util';
import { tx } from '../i18n';

const CORES: Record<Prioridade, 'danger' | 'warning' | 'informative' | 'subtle'> = {
  urgente: 'danger',
  alta: 'warning',
  media: 'informative',
  baixa: 'subtle',
};

export function SeloPrioridade({ prioridade }: { prioridade: Prioridade }) {
  return (
    <Badge appearance={prioridade === 'urgente' ? 'filled' : 'tint'} color={CORES[prioridade]}>
      {PRIORIDADES.find((p) => p.valor === prioridade)?.nome}
    </Badge>
  );
}

export function SelosTarefa({ tarefa, branches }: { tarefa: Item; branches?: string[] }) {
  const atrasada = tarefa.status !== 'feita' && !!tarefa.prazo && tarefa.prazo < isoDe(new Date());
  return (
    <span className="linha-flex">
      <SeloPrioridade prioridade={tarefa.prioridade} />
      <Badge appearance="outline" color="informative">{STATUS.find((s) => s.valor === tarefa.status)?.nome}</Badge>
      {tarefa.prazo && (
        <Badge appearance="tint" color={atrasada ? 'danger' : 'informative'} icon={atrasada ? <Warning12Regular /> : <CalendarLtr12Regular />}>
          {atrasada ? `${tx('Atrasada')} · ` : ''}{dataCurta(tarefa.prazo)}
        </Badge>
      )}
      {tarefa.branch && (
        <span className="fraco">
          {tarefa.branch}
          {branches && !branches.includes(tarefa.branch) ? tx(' (branch removida)') : ''}
        </span>
      )}
      {tarefa.aviso && <Badge appearance="tint" color="danger" icon={<Warning12Regular />}>{tx('Arquivo com problema')}</Badge>}
    </span>
  );
}
