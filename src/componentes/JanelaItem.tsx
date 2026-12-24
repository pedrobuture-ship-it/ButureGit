import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle } from '@fluentui/react-components';
import { Dismiss20Regular } from '@fluentui/react-icons';
import { ContextoApp, useApp, type Pergunta } from '../contexto';
import type { Edicao, Item, Repo } from '../tipos';
import { AcoesDeSessao } from './AcoesDeSessao';
import { Confirmacao } from './Confirmacao';
import { Editor } from './Editor';
import { tx } from '../i18n';

/** O editor avisa quem o abriu, em vez de avisar o app direto. */
export function EditorIsolado({ aoSujar, ...props }: Parameters<typeof Editor>[0] & { aoSujar: (v: boolean) => void }) {
  const contexto = useApp();
  return (
    <ContextoApp.Provider value={{ ...contexto, marcarSujo: aoSujar }}>
      <Editor {...props} />
    </ContextoApp.Provider>
  );
}

interface Props {
  repo: Repo;
  /** `null` para uma tarefa nova. */
  item: Item | null;
  /** Como a tarefa nova já começa preenchida. */
  inicial?: Partial<Edicao>;
  aoSalvar: (item: Item) => void;
  aoFechar: () => void;
  aoVerCommit: (hash?: string) => void;
}

/** A tarefa em uma janela por cima, com tudo o que a aba Tarefas tem. */
export function JanelaTarefa({ repo, item, inicial, aoSalvar, aoFechar, aoVerCommit }: Props) {
  const contexto = useApp();
  const { marcarSujo } = contexto;
  // A pergunta abre dentro desta janela: vinda de fora, ela deixaria a janela inacessível ao fechar.
  const [pergunta, setPergunta] = useState<(Pergunta & { responder: (ok: boolean) => void }) | null>(null);
  const perguntar = (p: Pergunta) => new Promise<boolean>((responder) => setPergunta({ ...p, responder }));
  // Se o arquivo sumir do disco com a janela aberta, o que estava escrito continua aqui.
  const [ultimo, setUltimo] = useState(item);
  useEffect(() => { if (item) setUltimo(item); }, [item]);
  const nova = !ultimo;
  const [sujo, setSujo] = useState(false);
  const aoSujar = useRef((v: boolean) => { setSujo(v); marcarSujo(v); }).current;

  async function sair(depois: () => void) {
    if (sujo && !(await perguntar({ titulo: tx('Descartar alterações?'), texto: tx('O que você editou ainda não foi salvo.'), confirmar: tx('Descartar') }))) return;
    aoSujar(false);
    depois();
  }

  return (
    <ContextoApp.Provider value={{ ...contexto, perguntar }}>
      <Dialog open onOpenChange={(_, d) => !d.open && void sair(aoFechar)}>
        <DialogSurface className="janela-tarefa">
          <DialogBody>
            <DialogTitle action={<Button appearance="subtle" aria-label={tx('Fechar a janela')} icon={<Dismiss20Regular />} onClick={() => void sair(aoFechar)} />}>
              {nova ? tx('Nova tarefa') : tx('Tarefa')}
            </DialogTitle>
            <DialogContent>
              <EditorIsolado
                repo={repo} tipo="tarefa" item={ultimo} inicial={inicial} sumiu={!nova && !item} aoSujar={aoSujar}
                aoSalvar={(salvo) => { aoSalvar(salvo); aoFechar(); }}
                aoExcluir={aoFechar}
                aoVerCommit={(hash) => void sair(() => aoVerCommit(hash))}
                acoes={ultimo && <AcoesDeSessao repo={repo} tarefa={ultimo} sujo={sujo} aoIr={aoFechar} />}
              />
            </DialogContent>
          </DialogBody>
          <Confirmacao pergunta={pergunta} responder={(ok) => { pergunta?.responder(ok); setPergunta(null); }} />
        </DialogSurface>
      </Dialog>
    </ContextoApp.Provider>
  );
}
