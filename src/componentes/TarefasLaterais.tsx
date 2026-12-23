import { useState, type DragEvent } from 'react';
import { Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Dropdown, Field, Input, Option, Switch, Textarea } from '@fluentui/react-components';
import { Add16Regular, BranchCompare16Regular, ReOrderDotsVertical16Regular } from '@fluentui/react-icons';
import type { Edicao, Item, Prioridade } from '../tipos';
import { ordenarTarefas, PRIORIDADES } from '../util';
import { SeloPrioridade } from './Selos';

interface Props {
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
}

/** Tarefas ao lado dos commits: de onde se arrasta e onde se solta. */
export function TarefasLaterais({ tarefas, recebendo, aceita, aoArrastar, aoTerminar, aoSoltar, aoAbrir, aoCriar }: Props) {
  const [feitas, setFeitas] = useState(false);
  const [alvo, setAlvo] = useState<string | null>(null);
  const lista = tarefas.filter((t) => feitas || t.status !== 'feita').sort(ordenarTarefas);

  return (
    <aside className={recebendo ? 'painel laterais recebendo' : 'painel laterais'} aria-label="Tarefas do projeto">
      <div className="laterais-topo">
        <h2>Tarefas</h2>
        <Button size="small" appearance="subtle" icon={<Add16Regular />} onClick={aoCriar}>Nova</Button>
      </div>
      <p className="fraco dica">{recebendo ? 'Solte na tarefa que estes commits resolveram.' : 'Arraste uma tarefa até o commit que a resolveu, ou um commit até a tarefa.'}</p>
      <div className="laterais-lista">
        {lista.map((t) => (
          <div
            key={t.arquivo} draggable={!t.aviso}
            className={`cartao-tarefa${t.status === 'feita' ? ' feita' : ''}${alvo === t.arquivo && recebendo ? ' alvo' : ''}`}
            onDragStart={(e) => aoArrastar(e, t)}
            onDragEnd={() => { setAlvo(null); aoTerminar(); }}
            onDragOver={(e) => { if (aceita() && !t.aviso) { e.preventDefault(); e.dataTransfer.dropEffect = 'link'; setAlvo(t.arquivo); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAlvo(null); }}
            onDrop={(e) => { e.preventDefault(); setAlvo(null); aoSoltar(t); }}
          >
            <ReOrderDotsVertical16Regular className="alca" aria-hidden="true" />
            <button className="cartao-abrir" title={t.aviso ?? 'Abrir a tarefa'} onClick={() => aoAbrir(t)}>
              <span className="nome-item">{t.titulo}</span>
              <span className="linha-flex">
                <SeloPrioridade prioridade={t.prioridade} />
                {t.status === 'fazendo' && <Badge appearance="outline" color="informative">Fazendo</Badge>}
                {t.commits.length > 0 && <Badge appearance="tint" color="informative" icon={<BranchCompare16Regular />}>{t.commits.length}</Badge>}
              </span>
            </button>
          </div>
        ))}
        {lista.length === 0 && <div className="vazio">{tarefas.length ? 'Nenhuma tarefa aberta.' : 'Nenhuma tarefa ainda.'}</div>}
      </div>
      <Switch label="Mostrar feitas" checked={feitas} onChange={(_, d) => setFeitas(d.checked)} />
    </aside>
  );
}

/** Criação rápida, sem sair da aba Commits. */
export function NovaTarefa({ titulo, corpo, aoFechar, aoCriar }: { titulo: string; corpo: string; aoFechar: () => void; aoCriar: (e: Edicao) => Promise<unknown> }) {
  const [rascunho, setRascunho] = useState<Edicao>({ titulo, corpo, prioridade: 'media', status: 'a-fazer', prazo: null, branch: null });
  const [ocupado, setOcupado] = useState(false);
  const mudar = (parte: Partial<Edicao>) => setRascunho((r) => ({ ...r, ...parte }));
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && aoFechar()}>
      <DialogSurface>
        <form onSubmit={(e) => { e.preventDefault(); setOcupado(true); void aoCriar(rascunho).finally(() => setOcupado(false)); }}>
          <DialogBody>
            <DialogTitle>Nova tarefa</DialogTitle>
            <DialogContent className="nova-tarefa">
              <Field label="Título" required><Input autoFocus value={rascunho.titulo} onChange={(_, d) => mudar({ titulo: d.value })} /></Field>
              <Field label="Prioridade">
                <Dropdown value={PRIORIDADES.find((p) => p.valor === rascunho.prioridade)?.nome} selectedOptions={[rascunho.prioridade]} onOptionSelect={(_, d) => mudar({ prioridade: d.optionValue as Prioridade })}>
                  {PRIORIDADES.map((p) => <Option key={p.valor} value={p.valor}>{p.nome}</Option>)}
                </Dropdown>
              </Field>
              <Field label="Descrição"><Textarea rows={5} resize="vertical" value={rascunho.corpo} onChange={(_, d) => mudar({ corpo: d.value })} /></Field>
            </DialogContent>
            <DialogActions>
              <Button onClick={aoFechar}>Cancelar</Button>
              <Button type="submit" appearance="primary" disabled={ocupado || !rascunho.titulo.trim()}>Criar</Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
