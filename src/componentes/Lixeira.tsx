import { CenaVazia } from './CenaVazia';
import { useCallback, useEffect, useState } from 'react';
import { Button, Dialog, DialogBody, DialogContent, DialogSurface, DialogTitle, Spinner } from '@fluentui/react-components';
import { ArrowUndo20Regular, Delete20Regular, Dismiss20Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { abrirMenu } from '../menus/base';
import { useApp } from '../contexto';
import type { Excluido, Item, Repo, Tipo } from '../tipos';
import { haQuanto } from '../util';
import { Markdown } from './Markdown';
import { SelosTarefa } from './Selos';
import { tx } from '../i18n';

export function BotaoLixeira({ repo, tipo, aoRestaurar, pequeno }: { repo: Repo; tipo: Tipo; aoRestaurar: (i: Item) => void; pequeno?: boolean }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Button appearance="subtle" size={pequeno ? 'small' : 'medium'} icon={<Delete20Regular />} aria-label={tx('Lixeira')} title={tx('Ver o que foi excluído')} onClick={() => setAberta(true)}>
        {pequeno ? undefined : tx('Lixeira')}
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
          <DialogTitle action={<Button appearance="subtle" aria-label={tx('Fechar a lixeira')} icon={<Dismiss20Regular />} onClick={aoFechar} />}>{tx('Lixeira')}</DialogTitle>
          <DialogContent>
            <p className="fraco">{tx('As {0} excluídas de {1} ficam na lixeira do sistema. Se você a esvaziar, elas somem daqui também.', nomes, repo.nome)}</p>
            {!itens ? <Spinner size="tiny" label={tx('Abrindo a lixeira')} /> : !atual ? (
              <div className="vazio"><CenaVazia cena="cesto">{tx('Nada na lixeira.')}</CenaVazia></div>
            ) : (
              <div className="lixeira">
                <div className="painel lista" role="group" aria-label={tx('Itens na lixeira')}>
                  {itens.map((i) => (
                    <button
                      key={i.chave} className="item" aria-current={i === atual} onClick={() => setVendo(i.chave)}
                      onContextMenu={(e) => abrirMenu(e, [
                        { nome: tx('Ver'), acao: () => setVendo(i.chave) },
                        { nome: tx('Restaurar'), icone: <ArrowUndo20Regular />, desligado: ocupado, acao: () => void restaurar(i) },
                      ])}
                    >
                      <span className="nome-item">{i.item.titulo}</span>
                      <span className="fraco">{tx('Excluída {0}', haQuanto(i.quando))}</span>
                    </button>
                  ))}
                </div>
                <section className="painel previa" aria-label={tx('Conteúdo do item')}>
                  <h2>{atual.item.titulo}</h2>
                  {tipo === 'tarefa' && <SelosTarefa tarefa={atual.item} branches={repo.branches.map((b) => b.nome)} />}
                  <div className="texto-previa">
                    {atual.item.corpo.trim() ? <Markdown projeto={repo.id} texto={atual.item.corpo} /> : <span className="fraco">{tx('Sem descrição.')}</span>}
                  </div>
                  <Button appearance="primary" icon={<ArrowUndo20Regular />} disabled={ocupado} onClick={() => void restaurar(atual)}>{tx('Restaurar')}</Button>
                </section>
              </div>
            )}
          </DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
