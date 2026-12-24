import { CenaVazia } from './CenaVazia';
import { useState, type DragEvent } from 'react';
import { Badge, Button, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger, Switch } from '@fluentui/react-components';
import {
  Add16Regular, BranchCompare16Regular, Bot20Regular, CalendarLtr12Regular, CheckmarkCircle20Regular, Delete20Regular, DocumentText20Regular, Edit20Regular,
  ReOrderDotsVertical16Regular, Send20Regular, Warning12Regular,
} from '@fluentui/react-icons';
import type { Item, Repo, Status } from '../tipos';
import { dataCurta, isoDe, ordenarTarefas } from '../util';
import { useEntrega } from './AcoesDeSessao';
import { BotaoLixeira } from './Lixeira';
import { SeloPrioridade } from './Selos';
import { tx } from '../i18n';

interface Props {
  repo: Repo;
  tarefas: Item[];
  /** Só visual: há commits sendo arrastados. */
  recebendo: boolean;
  /** Consultado na hora do evento, porque `recebendo` só muda no próximo desenho. */
  aceita: () => boolean;
  aoArrastar: (e: DragEvent, tarefa: Item) => void;
  aoTerminar: () => void;
  aoSoltar: (tarefa: Item) => void;
  aoAbrir: (tarefa: Item) => void;
  aoCriar: () => void;
  aoMudarStatus: (tarefa: Item, status: Status) => void;
  aoCopiar: (tarefa: Item) => void;
  aoAbrirArquivo: (tarefa: Item) => void;
  aoExcluir: (tarefa: Item) => void;
  aoRestaurar: () => void;
}

/** Tarefas ao lado dos commits: de onde se arrasta e onde se solta. */
export function TarefasLaterais(props: Props) {
  const { repo, tarefas, recebendo, aceita, aoArrastar, aoTerminar, aoSoltar, aoAbrir, aoCriar } = props;
  const { rotulo, entregar } = useEntrega(repo);
  const hoje = isoDe(new Date());
  const [feitas, setFeitas] = useState(false);
  const [alvo, setAlvo] = useState<string | null>(null);
  const lista = tarefas.filter((t) => feitas || t.status !== 'feita').sort(ordenarTarefas);

  return (
    <aside className={recebendo ? 'painel laterais recebendo' : 'painel laterais'} aria-label={tx('Tarefas do projeto')}>
      <div className="laterais-topo">
        <h2>{tx('Tarefas')}</h2>
        <span>
          <Button size="small" appearance="subtle" icon={<Add16Regular />} onClick={aoCriar}>{tx('Nova')}</Button>
          <BotaoLixeira repo={repo} tipo="tarefa" aoRestaurar={props.aoRestaurar} pequeno />
        </span>
      </div>
      <p className="fraco dica">{recebendo ? tx('Solte na tarefa que estes commits resolveram.') : tx('Arraste uma tarefa até o commit que a resolveu, ou um commit até a tarefa.')}</p>
      <div className="laterais-lista">
        {lista.map((t) => (
          <Menu key={t.arquivo} openOnContext>
            <MenuTrigger disableButtonEnhancement>
              <div
                draggable={!t.aviso}
                className={`cartao-tarefa${t.status === 'feita' ? ' feita' : ''}${alvo === t.arquivo && recebendo ? ' alvo' : ''}`}
                onDragStart={(e) => aoArrastar(e, t)}
                onDragEnd={() => { setAlvo(null); aoTerminar(); }}
                onDragOver={(e) => { if (aceita() && !t.aviso) { e.preventDefault(); e.dataTransfer.dropEffect = 'link'; setAlvo(t.arquivo); } }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAlvo(null); }}
                onDrop={(e) => { e.preventDefault(); setAlvo(null); aoSoltar(t); }}
              >
                <ReOrderDotsVertical16Regular className="alca" aria-hidden="true" />
                <button className="cartao-abrir" title={t.aviso ?? tx('Abrir a tarefa')} onClick={() => aoAbrir(t)}>
                  <span className="nome-item">{t.titulo}</span>
                  <span className="linha-flex">
                    <SeloPrioridade prioridade={t.prioridade} />
                    {t.status === 'fazendo' && <Badge appearance="outline" color="informative">{tx('Fazendo')}</Badge>}
                    {t.prazo && t.status !== 'feita' && (
                      <Badge appearance="tint" color={t.prazo < hoje ? 'danger' : 'informative'} icon={t.prazo < hoje ? <Warning12Regular /> : <CalendarLtr12Regular />} title={t.prazo < hoje ? tx('Atrasada') : tx('Prazo')}>
                        {dataCurta(t.prazo)}
                      </Badge>
                    )}
                    {t.aviso && <Badge appearance="tint" color="danger" icon={<Warning12Regular />}>{tx('Arquivo com problema')}</Badge>}
                    {t.commits.length > 0 && <Badge appearance="tint" color="informative" icon={<BranchCompare16Regular />}>{t.commits.length}</Badge>}
                  </span>
                </button>
              </div>
            </MenuTrigger>
            <MenuPopover>
              <MenuList hasIcons>
                <MenuItem icon={<Edit20Regular />} onClick={() => aoAbrir(t)}>{tx('Abrir')}</MenuItem>
                {!t.aviso && (
                  <>
                    <MenuItem icon={<CheckmarkCircle20Regular />} onClick={() => props.aoMudarStatus(t, t.status === 'feita' ? 'a-fazer' : 'feita')}>{t.status === 'feita' ? tx('Reabrir') : tx('Marcar como feita')}</MenuItem>
                    {t.status !== 'fazendo' && <MenuItem onClick={() => props.aoMudarStatus(t, 'fazendo')}>{tx('Marcar como fazendo')}</MenuItem>}
                    <MenuItem icon={<Send20Regular />} onClick={() => entregar(t)}>{rotulo}</MenuItem>
                  </>
                )}
                <MenuDivider />
                <MenuItem icon={<Bot20Regular />} onClick={() => props.aoCopiar(t)}>{tx('Copiar para IA')}</MenuItem>
                <MenuItem icon={<DocumentText20Regular />} onClick={() => props.aoAbrirArquivo(t)}>{tx('Abrir arquivo')}</MenuItem>
                <MenuDivider />
                <MenuItem icon={<Delete20Regular />} onClick={() => props.aoExcluir(t)}>{tx('Excluir')}</MenuItem>
              </MenuList>
            </MenuPopover>
          </Menu>
        ))}
        {lista.length === 0 && <div className="vazio"><CenaVazia cena="folga" pequena>{tarefas.length ? tx('Nenhuma tarefa aberta.') : tx('Nenhuma tarefa ainda.')}</CenaVazia></div>}
      </div>
      <Switch label={tx('Mostrar feitas')} checked={feitas} onChange={(_, d) => setFeitas(d.checked)} />
    </aside>
  );
}
