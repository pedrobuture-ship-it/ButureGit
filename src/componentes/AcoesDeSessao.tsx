import { Button } from '@fluentui/react-components';
import { useCentral } from '../central';
import type { Item, Repo } from '../tipos';

/** Entregar a tarefa à IA: para o terminal em primeiro plano, se for deste projeto, ou em uma sessão nova. */
export function useEntrega(repo: Repo) {
  const central = useCentral();
  const destino = central.atual && central.atual.projeto === repo.id && !central.atual.saiu ? central.atual : undefined;
  return {
    destino,
    rotulo: destino ? 'Enviar para a sessão' : 'Começar sessão com ela',
    entregar: (t: Item) => destino ? void central.entregar(destino, repo.id, t.arquivo) : central.setNova({ projeto: repo.id, tarefa: t.arquivo }),
  };
}

export function AcoesDeSessao({ repo, tarefa, sujo, aoIr }: { repo: Repo; tarefa: Item; sujo: boolean; aoIr?: () => void }) {
  const { rotulo, entregar } = useEntrega(repo);
  if (tarefa.aviso) return null;
  return <Button disabled={sujo} title={sujo ? 'Salve antes de enviar' : undefined} onClick={() => { aoIr?.(); entregar(tarefa); }}>{rotulo}</Button>;
}
