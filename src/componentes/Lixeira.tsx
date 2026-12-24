import { CenaVazia } from './CenaVazia';
import { useCallback, useEffect, useState } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle, Spinner } from '@fluentui/react-components';
import { ArrowUndo20Regular, Delete20Regular, Dismiss20Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { useApp } from '../contexto';
import type { Excluido, Item, Repo, Tipo } from '../tipos';
import { haQuanto } from '../util';
import { Markdown } from './Markdown';
import { SelosTarefa } from './Selos';

export function BotaoLixeira({ repo, tipo, aoRestaurar, pequeno }: { repo: Repo; tipo: Tipo; aoRestaurar: (i: Item) => void; pequeno?: boolean }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button appearance="subtle" size={pequeno ? 'small' : 'medium'} icon={<Delete20Regular />} aria-label="Lixeira" title="Ver o que foi excluído" onClick={() => setAberta(true)}>
        {pequeno ? undefined : 'Lixeira'}
      </Button>
      {aberta && <Lixeira repo={repo} tipo={tipo} aoRestaurar={aoRestaurar} aoFechar={() => setAberta(false)} />}
    </>
  );
}

/** O que foi excluído deste projeto e ainda está na lixeira do sistema. */
function Lixeira({ repo, tipo, aoRestaurar, aoFechar }: { repo: Repo; tipo: Tipo; aoRestaurar: (i: Item) => void; aoFechar: () => void }) {
  const { tentar, atualizar } = useApp();
  const [itens, setItens] = useState<Excluido[] | null>(null);
  const [vendo, setVendo] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(async () => {
    const ok = await tentar(async () => setItens(await api.lixeira(repo.id, tipo)));
    if (!ok) setItens((i) => i ?? []);
  }, [repo.id, tipo, tentar]);
  useEffect(() => void carregar(), [carregar]);

  const nomes = tipo === 'tarefa' ? 'tarefas' : 'notas';
  const atual = itens?.find((i) => i.chave === vendo) ?? itens?.[0];

  async function restaurar(e: Excluido) {
    setOcupado(true);
    await tentar(async () => {
      aoRestaurar(await api.recuperar(repo.id, tipo, e.chave));
      void atualizar();
    }, `“${e.item.titulo}” voltou`);
    await carregar();
    setOcupado(false);
  }

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && aoFechar()}>
      <DialogSurface className="janela-lixeira">
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" aria-label="Fechar a lixeira" icon={<Dismiss20Regular />} onClick={aoFechar} />}>Lixeira</DialogTitle>
          <DialogContent>
            <p className="fraco">As {nomes} excluídas de {repo.nome} ficam na lixeira do sistema. Se você a esvaziar, elas somem daqui também.</p>
            {!itens ? <Spinner size="tiny" label="Abrindo a lixeira" /> : !atual ? (
              <div className="vazio"><CenaVazia cena="cesto">Nada na lixeira.</CenaVazia></div>
            ) : (
              <div className="lixeira">
                <div className="painel lista" role="group" aria-label="Itens na lixeira">
                  {itens.map((i) => (
                    <button key={i.chave} className="item" aria-current={i === atual} onClick={() => setVendo(i.chave)}>
                      <span className="nome-item">{i.item.titulo}</span>
                      <span className="fraco">Excluída {haQuanto(i.quando)}</span>
                    </button>
                  ))}
                </div>
                <section className="painel previa" aria-label="Conteúdo do item">
                  <h2>{atual.item.titulo}</h2>
                  {tipo === 'tarefa' && <SelosTarefa tarefa={atual.item} branches={repo.branches.map((b) => b.nome)} />}
                  <div className="texto-previa">
                    {atual.item.corpo.trim() ? <Markdown projeto={repo.id} texto={atual.item.corpo} /> : <span className="fraco">Sem descrição.</span>}
                  </div>
                  <Button appearance="primary" icon={<ArrowUndo20Regular />} disabled={ocupado} onClick={() => void restaurar(atual)}>Restaurar</Button>
                </section>
              </div>
            )}
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
