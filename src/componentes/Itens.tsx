import { CenaVazia } from './CenaVazia';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@fluentui/react-components';
import { Add20Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import type { Item, Repo, Tipo } from '../tipos';
import { ordenarTarefas } from '../util';
import { AcoesDeSessao, useEntrega } from './AcoesDeSessao';
import { abrirMenu, useMenuDaTela } from '../menus/base';
import { useMenuItem } from '../menus/tarefa';
import { EditorIsolado } from './JanelaItem';
import { BotaoLixeira } from './Lixeira';
import { SelosTarefa } from './Selos';
import { tx } from '../i18n';

/** Lista de tarefas ou notas de um projeto, com o editor ao lado. */
export function Itens({ repo, tipo, abrir }: { repo: Repo; tipo: Tipo; abrir?: string }) {
  const { revisao, tentar, marcarSujo, perguntar } = useApp();
  const central = useCentral();
  const { destino } = useEntrega(repo);
  const menuItem = useMenuItem();
  const [itens, setItens] = useState<Item[] | null>(null);
  // `''` é um item novo; `null`, nada aberto.
  const [aberto, setAberto] = useState<string | null>(abrir ?? null);
  const [ultimo, setUltimo] = useState<Item | null>(null);
  const [chave, setChave] = useState(0);
  const [sujo, setSujo] = useState(false);

  // Só a resposta do pedido mais recente vale.
  const pedido = useRef(0);
  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    await tentar(async () => {
      const lista = await api.itens(repo.id, tipo);
      if (meu !== pedido.current) return;
      if (tipo === 'tarefa') lista.sort(ordenarTarefas);
      setItens(lista);
    });
  }, [repo.id, tipo, tentar]);

  useEffect(() => void carregar(), [carregar, revisao]);

  const selecionado = itens?.find((i) => i.arquivo === aberto) ?? null;
  useEffect(() => {
    if (selecionado) setUltimo(selecionado);
  }, [selecionado]);

  // O editor avisa o app e a lista, que confirmam antes de descartar.
  const aoSujar = useCallback((v: boolean) => { setSujo(v); marcarSujo(v); }, [marcarSujo]);

  async function escolher(arquivo: string) {
    if (arquivo === aberto) return;
    if (sujo && !(await perguntar({ titulo: tx('Descartar alterações?'), texto: tx('O que você editou ainda não foi salvo.'), confirmar: tx('Descartar') }))) return;
    aoSujar(false);
    setUltimo(null);
    setAberto(arquivo);
    setChave((c) => c + 1);
  }

  useMenuDaTela(() => [
    { nome: tipo === 'tarefa' ? tx('Nova tarefa') : tx('Nova nota'), acao: () => void escolher('') },
    { nome: tx('Atualizar'), acao: () => void carregar() },
  ], 2);

  if (!itens) return null;
  const item = aberto ? (selecionado ?? (ultimo?.arquivo === aberto ? ultimo : null)) : null;
  const nome = tipo === 'tarefa' ? 'tarefa' : 'nota';

  return (
    <>
      <div className="linha-flex">
        <Button appearance="primary" icon={<Add20Regular />} onClick={() => void escolher('')}>
          {tipo === 'tarefa' ? tx('Nova tarefa') : tx('Nova nota')}
        </Button>
        {tipo === 'tarefa' && item && <AcoesDeSessao repo={repo} tarefa={item} sujo={sujo} />}
        <span style={{ flex: 1 }} />
        <BotaoLixeira repo={repo} tipo={tipo} aoRestaurar={() => void carregar()} />
      </div>
      {itens.length === 0 && aberto === null ? (
        <div className="painel vazio"><CenaVazia cena="folga">{tx('Nenhuma {0} ainda.', nome)}</CenaVazia></div>
      ) : (
        <div className="dividido">
          <div className="painel lista">
            {itens.length === 0 && <div className="vazio">{tx('Nenhuma {0} ainda.', nome)}</div>}
            {itens.map((i) => (
              <button
                key={i.arquivo} className={i.status === 'feita' && tipo === 'tarefa' ? 'item feita' : 'item'} aria-current={i.arquivo === aberto} onClick={() => void escolher(i.arquivo)}
                onContextMenu={(e) => abrirMenu(e, menuItem(i, {
                  abrir: () => void escolher(i.arquivo),
                  ocupado: sujo && i.arquivo === aberto,
                  depois: () => void carregar(),
                }))}
                draggable={!!destino && tipo === 'tarefa' && !i.aviso}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'copy';
                  e.dataTransfer.setData('application/x-buturegit-tarefa', i.arquivo);
                  central.setArrasto({ projeto: repo.id, arquivo: i.arquivo, titulo: i.titulo });
                }}
                onDragEnd={() => central.setArrasto(null)}
              >
                <span className="nome-item">{i.titulo}</span>
                {tipo === 'tarefa' ? (
                  <SelosTarefa tarefa={i} branches={repo.branches.map((b) => b.nome)} />
                ) : (
                  <span className="fraco corta">{i.corpo.replace(/[#*`>!\[\]]/g, '').slice(0, 80) || tx('Vazia')}</span>
                )}
              </button>
            ))}
          </div>
          {(aberto === '' || item) && (
            <EditorIsolado
              key={chave} repo={repo} tipo={tipo} item={item} sumiu={!!aberto && !selecionado} aoSujar={aoSujar}
              aoSalvar={(salvo) => {
                setUltimo(salvo);
                setItens((lista) => [...(lista ?? []).filter((i) => i.arquivo !== salvo.arquivo), salvo]);
                setAberto(salvo.arquivo);
                void carregar();
              }}
              aoExcluir={() => { setAberto(null); setUltimo(null); void carregar(); }}
            />
          )}
        </div>
      )}
    </>
  );
}
