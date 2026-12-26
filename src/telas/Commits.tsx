import { CenaVazia } from '../componentes/CenaVazia';
import { encenar } from '../cenas';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import {
  Badge, Button, Dropdown, Link, MessageBar, MessageBarActions, MessageBarBody, Option, ProgressBar, SearchBox, Spinner, Toast, ToastBody, ToastFooter, ToastTitle, ToggleButton, Tooltip,
  useToastController,
} from '@fluentui/react-components';
import { CheckmarkCircle16Filled, CheckmarkCircle16Regular, Circle16Regular, Comment16Regular, CloudArrowUp16Regular, Tag16Regular } from '@fluentui/react-icons';
import { useVirtualizer } from '@tanstack/react-virtual';
import { api, mensagemDe, type Falha } from '../api';
import { DetalheCommit } from '../componentes/DetalheCommit';
import { abrirMenu, useMenuDaTela } from '../menus/base';
import { useMenuCommit } from '../menus/commit';
import type { Git } from '../componentes/Git';
import { ALTURA_LINHA, Grafo, larguraGrafo } from '../componentes/Grafo';
import { JanelaTarefa } from '../componentes/JanelaItem';
import { TarefasLaterais } from '../componentes/TarefasLaterais';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import type { Commit, Historico, Item, Ligacao, Perdido, Referencia, Repo, Revisao, Revisoes } from '../tipos';
import { dataHora, mesmoCommit } from '../util';
import { tx, local } from '../i18n';

const PAGINA = 200;

export function SelosRef({ refs }: { refs: Referencia[] }) {
  return (
    <>
      {refs.map((r) => (
        <Badge
          key={r.tipo + r.nome} size="small" className="selo-ref"
          appearance={r.tipo === 'atual' ? 'filled' : r.tipo === 'remota' ? 'outline' : 'tint'}
          color={r.tipo === 'tag' ? 'success' : r.tipo === 'remota' ? 'informative' : 'brand'}
          icon={r.tipo === 'tag' ? <Tag16Regular /> : undefined}
        >
          <span className="corta" title={r.nome}>{r.nome}</span>
        </Badge>
      ))}
    </>
  );
}

type Arrasto = { tarefa: Item } | { hashes: string[] };

/** Etiqueta que acompanha o ponteiro no lugar da linha inteira. */
function imagemDoArrasto(e: DragEvent, texto: string) {
  const etiqueta = document.createElement('div');
  etiqueta.className = 'etiqueta-arrasto';
  etiqueta.textContent = texto.length > 60 ? `${texto.slice(0, 60)}…` : texto;
  document.querySelector('.app')!.append(etiqueta);
  e.dataTransfer.setDragImage(etiqueta, -12, -8);
  setTimeout(() => etiqueta.remove());
}

const guardada = () => Number(localStorage.getItem('altura-lista')) || 220;

export function Commits({ repo, git, inicial, revisar, ramo }: { repo: Repo; git: Git; inicial?: string; revisar?: boolean; ramo?: string }) {
  const { panorama, revisao, avisar, tentar, atualizar } = useApp();
  const central = useCentral();
  const { dispatchToast, dismissToast } = useToastController('avisos');
  const [branch, setBranch] = useState<string | null>(ramo ?? null);
  useEffect(() => { if (ramo) { setBranch(ramo); setAtivo(null); } }, [ramo]);
  const [pedirComentario, setPedirComentario] = useState<string | null>(null);
  const menuCommit = useMenuCommit(repo, git);
  const [limite, setLimite] = useState(PAGINA);
  const [historico, setHistorico] = useState<Historico | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [texto, setTexto] = useState('');
  const [autor, setAutor] = useState<string | null>(null);
  const [semPush, setSemPush] = useState(false);
  const [semTarefa, setSemTarefa] = useState(false);
  const [naoRevisados, setNaoRevisados] = useState(!!revisar);
  const [revisoes, setRevisoes] = useState<Revisoes | null>(null);
  const [perdidos, setPerdidos] = useState<Perdido[]>([]);
  const [telaCheia, setTelaCheia] = useState(false);
  const [erroRevisoes, setErroRevisoes] = useState('');
  const [ativo, setAtivo] = useState<string | null>(inicial ?? null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [tarefas, setTarefas] = useState<Item[]>([]);
  const [arrastando, setArrastando] = useState<'tarefa' | 'commits' | null>(null);
  const [alvo, setAlvo] = useState<string | null>(null);
  // A janela da tarefa: uma que existe (`arquivo`) ou uma nova, talvez já para ligar a um commit.
  const [janela, setJanela] = useState<{ arquivo: string } | { titulo: string; corpo: string; hash?: string } | null>(null);
  // O conteúdo do arrasto fica aqui: o motor de tela limita o que passa pelo evento.
  const arrasto = useRef<Arrasto | null>(null);
  const ultimoDesfazer = useRef<number | null>(null);
  const [altura, setAltura] = useState(guardada);
  const rolagem = useRef<HTMLDivElement>(null);
  const pedido = useRef(0);

  const filtrando = !!(texto.trim() || autor || semPush || semTarefa || naoRevisados);
  // Com filtro, carrega tudo: procurar só nos primeiros 200 esconderia resultados.
  const pedir = filtrando ? Math.max(limite, historico?.total ?? 0) : limite;
  // Muda quando o repositório ganha commits ou a lista é revarrida.
  const chave = `${repo.commits}:${repo.ultimoCommit}:${repo.semPush}:${panorama.varridoEm}:${repo.branches.map((b) => b.nome + b.ultimoCommit).join()}`;

  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    setCarregando(true);
    try {
      const novo = await api.historico(repo.id, branch, pedir);
      if (meu === pedido.current) setHistorico(novo);
    } catch (e) {
      if (meu !== pedido.current) return;
      avisar(mensagemDe(e), 'error');
      if (branch) setBranch(null);
    }
    if (meu === pedido.current) setCarregando(false);
  }, [repo.id, branch, pedir, avisar]);

  useEffect(() => void carregar(), [carregar, chave]);
  useMenuDaTela(() => [{ nome: tx('Atualizar'), acao: () => void carregar() }], 2);

  const pedidoTarefas = useRef(0);
  const carregarTarefas = useCallback(async () => {
    const meu = ++pedidoTarefas.current;
    await tentar(async () => {
      const novas = await api.itens(repo.id, 'tarefa');
      if (meu === pedidoTarefas.current) setTarefas(novas);
    });
  }, [repo.id, tentar]);
  useEffect(() => void carregarTarefas(), [carregarTarefas, revisao]);

  // Depende das tarefas e do histórico: um rebase muda só o segundo.
  useEffect(() => {
    let vivo = true;
    if (!tarefas.some((t) => t.commits.length)) setPerdidos([]);
    else api.vinculosPerdidos(repo.id).then((p) => vivo && setPerdidos(p), () => {});
    return () => { vivo = false; };
  }, [repo.id, tarefas, chave]);

  const pedidoRevisoes = useRef(0);
  const carregarRevisoes = useCallback(async () => {
    const meu = ++pedidoRevisoes.current;
    try {
      const novas = await api.revisoes(repo.id);
      if (meu !== pedidoRevisoes.current) return;
      setRevisoes(novas);
      setErroRevisoes('');
    } catch (e) {
      if (meu === pedidoRevisoes.current) setErroRevisoes(mensagemDe(e));
    }
  }, [repo.id]);
  useEffect(() => void carregarRevisoes(), [carregarRevisoes, revisao]);

  const revisaoDe = useMemo(() => {
    const mapa = new Map<string, Revisao>();
    const hashes = historico?.commits.map((c) => c.hash) ?? [];
    const completos = new Set(hashes);
    for (const r of revisoes?.lista ?? []) {
      const hash = completos.has(r.hash) ? r.hash : hashes.find((h) => h.startsWith(r.hash));
      if (hash) mapa.set(hash, r);
    }
    return mapa;
  }, [historico, revisoes]);

  /** Só os commits novos (desde que a revisão existe no app) são cobrados. */
  const pendente = useCallback(
    (c: Commit) => !!revisoes && c.registrado >= revisoes.desde && !revisaoDe.get(c.hash)?.revisado,
    [revisoes, revisaoDe],
  );

  /** Tarefas ligadas a cada commit do histórico, pelo hash completo. */
  const porCommit = useMemo(() => {
    const mapa = new Map<string, Item[]>();
    const hashes = historico?.commits.map((c) => c.hash) ?? [];
    const completos = new Set(hashes);
    for (const t of tarefas) {
      for (const v of t.commits) {
        const hash = completos.has(v.hash) ? v.hash : hashes.find((h) => h.startsWith(v.hash));
        if (hash) mapa.set(hash, [...(mapa.get(hash) ?? []), t]);
      }
    }
    return mapa;
  }, [historico, tarefas]);

  const autores = useMemo(() => [...new Set(historico?.commits.map((c) => c.autor) ?? [])].sort((a, b) => a.localeCompare(b, local())), [historico]);

  const lista = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return (historico?.commits ?? []).filter(
      (c) =>
        (!t || c.titulo.toLowerCase().includes(t) || c.autor.toLowerCase().includes(t) || c.hash.startsWith(t)) &&
        (!autor || c.autor === autor) &&
        (!semPush || c.semPush) &&
        (!semTarefa || !porCommit.has(c.hash)) &&
        (!naoRevisados || pendente(c)),
    );
  }, [historico, texto, autor, semPush, semTarefa, porCommit, naoRevisados, pendente]);

  const virtual = useVirtualizer({ count: lista.length, getScrollElement: () => rolagem.current, estimateSize: () => ALTURA_LINHA, overscan: 10 });

  // Abre o primeiro commit quando não há outro escolhido.
  useEffect(() => {
    if (!ativo && lista.length) setAtivo(lista[0].hash);
  }, [ativo, lista]);

  const mostrar = useCallback(
    (hash: string) => {
      const i = lista.findIndex((c) => c.hash.startsWith(hash));
      const escolhido = i >= 0 ? lista[i].hash : hash;
      setAtivo(escolhido);
      setSelecionados(new Set([escolhido]));
      if (i >= 0) virtual.scrollToIndex(i);
    },
    [lista, virtual],
  );

  // Vindo de uma tarefa: rola até o commit, carregando mais se preciso.
  const rolou = useRef(false);
  useEffect(() => {
    if (!inicial || rolou.current || !historico) return;
    const achado = historico.commits.find((c) => c.hash.startsWith(inicial));
    if (achado) {
      rolou.current = true;
      mostrar(achado.hash);
    } else if (historico.commits.length < historico.total) {
      setLimite(historico.total);
    }
  }, [inicial, historico, mostrar]);

  async function marcarRevisado(hashes: string[], revisado: boolean, comentario?: string) {
    // Com o filtro ligado, o commit marcado sai da lista: o foco vai para o vizinho.
    // Vindo do botão direito, o commit em foco pode ainda ser o anterior.
    const i = lista.findIndex((c) => c.hash === (ativo && hashes.includes(ativo) ? ativo : hashes[0]));
    const fica = (c: Commit) => !hashes.includes(c.hash);
    const vizinho = naoRevisados && revisado ? (lista.slice(i + 1).find(fica) ?? lista.slice(0, Math.max(i, 0)).reverse().find(fica)) : undefined;
    const ok = await tentar(async () => {
      await api.revisar(repo.id, hashes, revisado, comentario);
      await carregarRevisoes();
      void atualizar();
    });
    if (ok && revisado && comentario === undefined) encenar({ tipo: 'carimbo' });
    if (ok && vizinho && comentario === undefined) {
      setAtivo(vizinho.hash);
      setSelecionados(new Set([vizinho.hash]));
    }
    return ok;
  }

  function teclas(e: KeyboardEvent) {
    if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && ativo) {
      e.preventDefault();
      void marcarRevisado(escolhidos(ativo), !revisaoDe.get(ativo)?.revisado);
      return;
    }
    const passos: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -Infinity, End: Infinity };
    if (!(e.key in passos) || !lista.length) return;
    e.preventDefault();
    const atual = lista.findIndex((c) => c.hash === ativo);
    const i = Math.max(0, Math.min(lista.length - 1, atual + passos[e.key]));
    if (e.shiftKey) setSelecionados((s) => new Set([...s, ...(ativo ? [ativo] : []), lista[i].hash]));
    else setSelecionados(new Set([lista[i].hash]));
    setAtivo(lista[i].hash);
    virtual.scrollToIndex(i);
  }

  function clicar(e: MouseEvent, c: Commit) {
    if (e.shiftKey && ativo) {
      const [a, b] = [lista.findIndex((x) => x.hash === ativo), lista.findIndex((x) => x.hash === c.hash)].sort((x, y) => x - y);
      setSelecionados(new Set(lista.slice(Math.max(a, 0), b + 1).map((x) => x.hash)));
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      setSelecionados((s) => {
        const novo = new Set(s.size ? s : ativo ? [ativo] : []);
        if (!novo.delete(c.hash)) novo.add(c.hash);
        return novo;
      });
    } else {
      setSelecionados(new Set([c.hash]));
    }
    setAtivo(c.hash);
  }

  const trocarTarefa = (item: Item) => setTarefas((l) => l.map((t) => (t.arquivo === item.arquivo ? item : t)));

  /** Se a tarefa mudou no disco, tenta de novo com a versão atual: ligar não apaga nada. */
  async function comVersaoAtual(tarefa: Item, acao: (versao: string) => Promise<Ligacao>) {
    try {
      return await acao(tarefa.versao);
    } catch (e) {
      const atual = (e as Falha)?.atual;
      if (!atual) throw e;
      return acao(atual.versao);
    }
  }

  async function desfazer(numero: number) {
    if (ultimoDesfazer.current === numero) ultimoDesfazer.current = null;
    await tentar(async () => {
      trocarTarefa(await api.desfazer(numero));
      void atualizar();
    }, tx('Desfeito'));
  }

  function avisarLigacao(titulo: string, texto: string, numero: number, semConcluir?: () => Promise<void>) {
    ultimoDesfazer.current = numero;
    const id = `ligacao-${numero}`;
    const agir = (acao: () => Promise<void>) => () => { dismissToast(id); void acao(); };
    dispatchToast(
      <Toast>
        <ToastTitle>{titulo}</ToastTitle>
        <ToastBody>{texto}</ToastBody>
        <ToastFooter>
          <Link onClick={agir(() => desfazer(numero))}>{tx('Desfazer')}</Link>
          {semConcluir && <Link onClick={agir(semConcluir)}>{tx('Ligar sem concluir')}</Link>}
        </ToastFooter>
      </Toast>,
      { toastId: id, intent: 'success', timeout: 10_000, pauseOnHover: true },
    );
  }

  async function ligar(tarefa: Item, hashes: string[]) {
    await tentar(async () => {
      const { item, desfazer: numero } = await comVersaoAtual(tarefa, (v) => api.ligarCommits(repo.id, tarefa.arquivo, v, hashes, true));
      trocarTarefa(item);
      const concluiu = tarefa.status !== 'feita';
      avisarLigacao(
        concluiu ? tx('Tarefa concluída') : tx('Commit ligado'),
        tx('“{0}” ligada a {1}.', item.titulo, hashes.length > 1 ? `${hashes.length} commits` : `${hashes[0].slice(0, 7)}`),
        numero,
        concluiu
          ? async () => {
              await tentar(async () => {
                const antes = await api.desfazer(numero);
                const nova = await api.ligarCommits(repo.id, antes.arquivo, antes.versao, hashes, false);
                ultimoDesfazer.current = nova.desfazer;
                trocarTarefa(nova.item);
                void atualizar();
              }, tx('Ligada, e continua aberta'));
            }
          : undefined,
      );
      void atualizar();
    });
  }

  async function desligar(tarefa: Item, hash: string) {
    const vinculo = tarefa.commits.find((c) => mesmoCommit(c.hash, hash));
    if (!vinculo) return;
    await tentar(async () => {
      const { item, desfazer: numero } = await comVersaoAtual(tarefa, (v) => api.desligarCommit(repo.id, tarefa.arquivo, v, vinculo.hash));
      trocarTarefa(item);
      avisarLigacao(tx('Commit desligado'), tx(item.status === 'feita' ? '“{0}” continua feita.' : '“{0}” continua aberta.', item.titulo), numero);
    });
  }

  async function religar(p: Perdido) {
    const tarefa = tarefas.find((t) => t.arquivo === p.arquivo);
    if (!tarefa) return;
    await tentar(async () => {
      const acao = (v: string) => p.sugestao ? api.religarCommit(repo.id, p.arquivo, v, p.hash, p.sugestao) : api.desligarCommit(repo.id, p.arquivo, v, p.hash);
      const { item, desfazer: numero } = await comVersaoAtual(tarefa, acao);
      trocarTarefa(item);
      avisarLigacao(p.sugestao ? tx('Commit religado') : tx('Vínculo removido'), p.sugestao ? tx('“{0}” agora aponta para {1}.', item.titulo, p.sugestao.slice(0, 7)) : tx('“{0}” não aponta mais para {1}.', item.titulo, p.hash.slice(0, 7)), numero);
    });
  }

  async function aoSalvarTarefa(salva: Item) {
    const hash = janela && 'hash' in janela ? janela.hash : undefined;
    setTarefas((l) => [...l.filter((t) => t.arquivo !== salva.arquivo), salva]);
    if (hash) await tentar(async () => trocarTarefa((await api.ligarCommits(repo.id, salva.arquivo, salva.versao, [hash], false)).item));
    void carregarTarefas();
  }

  function comecarArrasto(e: DragEvent, conteudo: Arrasto, texto: string) {
    arrasto.current = conteudo;
    // Ligar a um commit, ou escrever no terminal ao lado.
    e.dataTransfer.effectAllowed = 'copyLink';
    // Sem algum texto o WebKit e o Firefox não começam o arrasto.
    e.dataTransfer.setData('text/plain', texto);
    imagemDoArrasto(e, texto);
    const tipo = 'tarefa' in conteudo ? 'tarefa' : 'commits';
    // Depois do evento: mudar a tela durante o dragstart cancela o arrasto em alguns motores.
    setTimeout(() => arrasto.current && setArrastando(tipo));
  }

  function terminarArrasto() {
    arrasto.current = null;
    central.setArrasto(null);
    setArrastando(null);
    setAlvo(null);
  }

  /** A seleção visível, se este commit faz parte dela; senão, só ele. */
  const escolhidos = (hash: string) => {
    const visiveis = lista.filter((c) => selecionados.has(c.hash)).map((c) => c.hash);
    return visiveis.includes(hash) ? visiveis : [hash];
  };

  function arrastarDivisor(e: PointerEvent) {
    const inicio = e.clientY;
    const base = altura;
    const mover = (m: globalThis.PointerEvent) => setAltura(Math.max(96, Math.min(600, base + m.clientY - inicio)));
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  }
  useEffect(() => localStorage.setItem('altura-lista', String(altura)), [altura]);

  const largura = larguraGrafo(historico?.colunas ?? 1);
  const linha = (c: Commit) => (
    <>
      {filtrando ? <span style={{ width: 12 }} /> : <Grafo commit={c} largura={largura} />}
      <span className="titulo-commit">
        <SelosRef refs={c.refs} />
        <span className="corta" title={c.titulo}>{c.titulo}</span>
        {porCommit.get(c.hash)?.map((t) => (
          <Badge
            key={t.arquivo} size="small" className="selo-tarefa" title={t.titulo} appearance="tint" color={t.status === 'feita' ? 'success' : 'informative'}
            icon={t.status === 'feita' ? <CheckmarkCircle16Regular /> : <Circle16Regular />}
          >
            <span className="corta">{t.titulo}</span>
          </Badge>
        ))}
      </span>
      {c.semPush ? (
        <Tooltip content={tx('Ainda não foi enviado (sem push)')} relationship="label"><span className="marca-push"><CloudArrowUp16Regular /></span></Tooltip>
      ) : <span />}
      {(() => {
        const r = revisaoDe.get(c.hash);
        const nome = r?.revisado ? tx('Revisado') : pendente(c) ? tx('A revisar') : tx('Marcar como revisado');
        return (
          <button
            className={`marca-revisao${r?.revisado ? ' feita' : pendente(c) ? ' pendente' : ''}`} tabIndex={-1} title={r?.comentario ? `${nome} · ${r.comentario}` : nome} aria-label={nome}
            onClick={(e) => { e.stopPropagation(); void marcarRevisado([c.hash], !r?.revisado); }}
          >
            {r?.comentario ? <Comment16Regular /> : null}
            {r?.revisado ? <CheckmarkCircle16Filled /> : <Circle16Regular />}
          </button>
        );
      })()}
      <span className="corta fraco autor">{c.autor}</span>
      <span className="fraco">{dataHora(c.data)}</span>
      <code className="hash">{c.hash.slice(0, 7)}</code>
    </>
  );

  const alvos = alvo ? escolhidos(alvo) : [];
  const comTarefa = lista.filter((c) => porCommit.has(c.hash)).length;
  const revisados = lista.filter((c) => revisaoDe.get(c.hash)?.revisado).length;
  const cobrados = revisados + lista.filter(pendente).length;

  return (
    <div
      className={telaCheia ? 'commits tela-cheia' : 'commits'}
      onKeyDown={(e) => {
        // Teclas da janela da tarefa também passam por aqui.
        if (!e.currentTarget.contains(e.target as Node)) return;
        if (e.key === 'Escape' && telaCheia && !e.defaultPrevented) setTelaCheia(false);
        const digitando = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !digitando && ultimoDesfazer.current !== null) {
          e.preventDefault();
          void desfazer(ultimoDesfazer.current);
        }
      }}
    >
      <div className="linha-flex filtros">
        <Dropdown
          aria-label={tx('Branch')} value={branch ?? tx('Todas as branches')} selectedOptions={[branch ?? '']}
          onOptionSelect={(_, d) => { setBranch(d.optionValue || null); setAtivo(null); setLimite(PAGINA); }}
        >
          <Option value="">{tx('Todas as branches')}</Option>
          {repo.branches.map((b) => <Option key={b.nome} value={b.nome}>{b.nome}</Option>)}
        </Dropdown>
        <SearchBox placeholder={tx('Mensagem, autor ou hash')} value={texto} onChange={(_, d) => setTexto(d.value)} />
        <Dropdown aria-label={tx('Autor')} value={autor ?? tx('Todos os autores')} selectedOptions={[autor ?? '']} onOptionSelect={(_, d) => setAutor(d.optionValue || null)}>
          <Option value="">{tx('Todos os autores')}</Option>
          {autores.map((a) => <Option key={a} value={a}>{a}</Option>)}
        </Dropdown>
        <ToggleButton checked={semPush} onClick={() => setSemPush(!semPush)}>{tx('Sem push')}</ToggleButton>
        <ToggleButton checked={semTarefa} onClick={() => setSemTarefa(!semTarefa)}>{tx('Sem tarefa')}</ToggleButton>
        <ToggleButton checked={naoRevisados} onClick={() => setNaoRevisados(!naoRevisados)}>{tx('Não revisados')}</ToggleButton>
        <span style={{ flex: 1 }} />
        {carregando && <Spinner size="tiny" aria-label={tx('Lendo o histórico')} />}
      </div>

      {historico && historico.total > 0 && (
        <div className="progresso">
          <div>
            <span className="linha-progresso">
              <span><b>{comTarefa}</b>{' '}{tx('de {0} commits com tarefa', lista.length)}</span>
              {lista.length < historico.total && <span className="fraco">{tx('mostrando {0} de {1}', lista.length, historico.total)}</span>}
            </span>
            <ProgressBar aria-label={tx('Commits com tarefa')} value={lista.length ? comTarefa / lista.length : 0} />
          </div>
          <div title={revisoes ? tx('Só contam os commits a partir de {0}', dataHora(revisoes.desde)) : undefined}>
            <span>{cobrados ? <><b>{revisados}</b>{' '}{tx('de {0} commits revisados', cobrados)}</> : tx('Nenhum commit novo para revisar')}</span>
            <ProgressBar aria-label={tx('Commits revisados')} color="success" value={cobrados ? revisados / cobrados : 0} />
          </div>
        </div>
      )}

      {erroRevisoes && <MessageBar intent="warning"><MessageBarBody>{tx('{0} As revisões não aparecem nem são gravadas até lá.', erroRevisoes)}</MessageBarBody></MessageBar>}

      {perdidos.slice(0, 2).map((p) => (
        <MessageBar key={p.arquivo + p.hash} intent="warning">
          <MessageBarBody>
            {tx('O commit {0}, ligado a “{1}”, saiu do histórico (rebase ou amend).{2}', p.hash.slice(0, 7), p.tarefa, p.sugestao ? tx(' O {0} tem o mesmo título e a mesma data.', p.sugestao.slice(0, 7)) : tx(' Não achei outro igual.'))}
          </MessageBarBody>
          <MessageBarActions>
            {p.sugestao && <Button size="small" onClick={() => mostrar(p.sugestao!)}>{tx('Ver')}</Button>}
            <Button size="small" onClick={() => void religar(p)}>{p.sugestao ? tx('Religar') : tx('Remover vínculo')}</Button>
          </MessageBarActions>
        </MessageBar>
      ))}

      <div className="commits-corpo">
        <div className="commits-principal">
          <div className="painel commits-lista" style={{ height: altura }}>
            <div
              ref={rolagem} className="commits-rolagem" role="listbox" aria-multiselectable tabIndex={0} aria-label={tx('Commits')}
              aria-activedescendant={ativo ? `commit-${ativo}` : undefined} onKeyDown={teclas}
            >
              <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
                {virtual.getVirtualItems().map((v) => {
                  const c = lista[v.index];
                  return (
                    <div
                      key={c.hash} id={`commit-${c.hash}`} role="option" draggable
                      aria-selected={c.hash === ativo || selecionados.has(c.hash)}
                      className={`commit-linha${c.hash === ativo ? ' ativo' : ''}${alvos.includes(c.hash) ? ' alvo' : ''}`} style={{ transform: `translateY(${v.start}px)` }}
                      onClick={(e) => clicar(e, c)}
                      // Botão direito fora da seleção escolhe só este, como num explorador de arquivos.
                      onContextMenu={(e) => {
                        const hashes = escolhidos(c.hash);
                        if (!selecionados.has(c.hash)) setSelecionados(new Set([c.hash]));
                        setAtivo(c.hash);
                        abrirMenu(e, menuCommit(c, {
                          hashes,
                          revisado: !!revisaoDe.get(c.hash)?.revisado,
                          revisar: (v) => void marcarRevisado(hashes, v),
                          comentar: () => setPedirComentario(c.hash),
                          criarTarefa: () => setJanela({ titulo: tx('Rever: {0}', c.titulo), corpo: revisaoDe.get(c.hash)?.comentario ?? '', hash: c.hash }),
                          tarefas: tarefas.filter((t) => t.status !== 'feita' && !t.aviso && !porCommit.get(c.hash)?.includes(t)),
                          ligar: (t) => void ligar(t, hashes),
                        }));
                      }}
                      onDragStart={(e) => {
                        const hashes = escolhidos(c.hash);
                        comecarArrasto(e, { hashes }, hashes.length > 1 ? `${hashes.length} commits` : c.titulo);
                      }}
                      onDragEnd={terminarArrasto}
                      onDragOver={(e) => {
                        if (!arrasto.current || !('tarefa' in arrasto.current)) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'link';
                        if (alvo !== c.hash) setAlvo(c.hash);
                      }}
                      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setAlvo((a) => (a === c.hash ? null : a)); }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const levado = arrasto.current;
                        terminarArrasto();
                        if (levado && 'tarefa' in levado) {
                          setAtivo(c.hash);
                          void ligar(levado.tarefa, escolhidos(c.hash));
                        }
                      }}
                    >
                      {linha(c)}
                    </div>
                  );
                })}
              </div>
              {historico && historico.commits.length < historico.total && !filtrando && (
                <div className="mais-commits">
                  <Button size="small" onClick={() => setLimite((l) => l + PAGINA)}>{tx('Carregar mais')}</Button>
                </div>
              )}
            </div>
            {historico && lista.length === 0 && <div className="vazio sobre"><CenaVazia cena="lupa" pequena>{historico.total ? tx('Nenhum commit com esse filtro.') : tx('Este repositório ainda não tem commits.')}</CenaVazia></div>}
          </div>

          <div
            className="divisor" role="separator" aria-orientation="horizontal" aria-label={tx('Altura da lista de commits')} tabIndex={0}
            aria-valuenow={altura} aria-valuemin={96} aria-valuemax={600}
            onPointerDown={arrastarDivisor}
            onKeyDown={(e) => {
              const passo = e.key === 'ArrowUp' ? -32 : e.key === 'ArrowDown' ? 32 : 0;
              if (passo) { e.preventDefault(); setAltura((a) => Math.max(96, Math.min(600, a + passo))); }
            }}
          />

          <div className="painel commit-detalhe">
            {ativo ? (
              <DetalheCommit
                projeto={repo.id} hash={ativo} tarefas={tarefas} ligadas={tarefas.filter((t) => t.commits.some((v) => mesmoCommit(v.hash, ativo)))}
                revisao={revisaoDe.get(ativo)} quantos={escolhidos(ativo).length} irParaCommit={mostrar}
                comentarAgora={pedirComentario === ativo} aoAbrirComentario={() => setPedirComentario(null)}
                aoGit={(oque, titulo) => {
                  if (oque === 'branch') git.abrir({ tipo: 'criar', de: ativo, deNome: titulo });
                  if (oque === 'tag') git.abrir({ tipo: 'etiquetar', hash: ativo });
                  if (oque === 'copiar') git.copiar(escolhidos(ativo));
                  if (oque === 'reverter') git.reverter(ativo, titulo);
                }}
                aoLigar={(t) => void ligar(t, escolhidos(ativo))}
                aoDesligar={(t) => void desligar(t, ativo)}
                aoRevisar={(v) => void marcarRevisado(escolhidos(ativo), v)}
              aoComentar={(texto) => marcarRevisado([ativo], !!revisaoDe.get(ativo)?.revisado, texto)}
              telaCheia={telaCheia} aoTelaCheia={() => setTelaCheia(!telaCheia)}
              aoCriarTarefa={(d) => setJanela({ titulo: tx('Rever: {0}', d.titulo), corpo: revisaoDe.get(d.hash)?.comentario ?? '', hash: d.hash })}
              />
            ) : <div className="vazio">{tx('Escolha um commit.')}</div>}
          </div>
        </div>

        <TarefasLaterais
          repo={repo} tarefas={tarefas} recebendo={arrastando === 'commits'} aceita={() => !!arrasto.current && 'hashes' in arrasto.current}
          aoArrastar={(e, t) => {
            comecarArrasto(e, { tarefa: t }, t.titulo);
            // Sem terminal deste projeto à vista, não há onde soltar.
            if (central.atual?.projeto === repo.id) central.setArrasto({ projeto: repo.id, arquivo: t.arquivo, titulo: t.titulo });
          }}
          aoTerminar={terminarArrasto}
          aoSoltar={(t) => {
            const levado = arrasto.current;
            terminarArrasto();
            if (levado && 'hashes' in levado) void ligar(t, levado.hashes);
          }}
          aoAbrir={(t) => setJanela({ arquivo: t.arquivo })}
          aoCriar={() => setJanela({ titulo: '', corpo: '' })}
          aoMudou={() => void carregarTarefas()}
          aoRestaurar={() => void carregarTarefas()}
        />
      </div>

      {janela && (
        <JanelaTarefa
          key={'arquivo' in janela ? janela.arquivo : 'nova'} repo={repo}
          item={'arquivo' in janela ? (tarefas.find((t) => t.arquivo === janela.arquivo) ?? null) : null}
          inicial={'arquivo' in janela ? undefined : { titulo: janela.titulo, corpo: janela.corpo }}
          aoSalvar={(t) => void aoSalvarTarefa(t)} aoFechar={() => setJanela(null)}
          aoVerCommit={(hash) => { setJanela(null); if (hash) mostrar(hash); }}
        />
      )}
    </div>
  );
}
