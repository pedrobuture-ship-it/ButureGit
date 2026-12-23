import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Badge, Button, Dropdown, Option, SearchBox, Spinner, ToggleButton, Tooltip } from '@fluentui/react-components';
import { CloudArrowUp16Regular, Tag16Regular } from '@fluentui/react-icons';
import { useVirtualizer } from '@tanstack/react-virtual';
import { api, mensagemDe } from '../api';
import { DetalheCommit } from '../componentes/DetalheCommit';
import { ALTURA_LINHA, Grafo, larguraGrafo } from '../componentes/Grafo';
import { useApp } from '../contexto';
import type { Commit, Historico, Referencia, Repo } from '../tipos';
import { dataHora } from '../util';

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
          {r.nome}
        </Badge>
      ))}
    </>
  );
}

const guardada = () => Number(localStorage.getItem('altura-lista')) || 220;

export function Commits({ repo, inicial }: { repo: Repo; inicial?: string }) {
  const { panorama, avisar } = useApp();
  const [branch, setBranch] = useState<string | null>(null);
  const [limite, setLimite] = useState(PAGINA);
  const [historico, setHistorico] = useState<Historico | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [texto, setTexto] = useState('');
  const [autor, setAutor] = useState<string | null>(null);
  const [semPush, setSemPush] = useState(false);
  const [ativo, setAtivo] = useState<string | null>(inicial ?? null);
  const [altura, setAltura] = useState(guardada);
  const rolagem = useRef<HTMLDivElement>(null);
  const pedido = useRef(0);

  const filtrando = !!(texto.trim() || autor || semPush);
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

  const autores = useMemo(() => [...new Set(historico?.commits.map((c) => c.autor) ?? [])].sort((a, b) => a.localeCompare(b, 'pt-BR')), [historico]);

  const lista = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return (historico?.commits ?? []).filter(
      (c) =>
        (!t || c.titulo.toLowerCase().includes(t) || c.autor.toLowerCase().includes(t) || c.hash.startsWith(t)) &&
        (!autor || c.autor === autor) &&
        (!semPush || c.semPush),
    );
  }, [historico, texto, autor, semPush]);

  const virtual = useVirtualizer({ count: lista.length, getScrollElement: () => rolagem.current, estimateSize: () => ALTURA_LINHA, overscan: 10 });

  // Abre o primeiro commit quando não há outro escolhido.
  useEffect(() => {
    if (!ativo && lista.length) setAtivo(lista[0].hash);
  }, [ativo, lista]);

  const mostrar = useCallback(
    (hash: string) => {
      const i = lista.findIndex((c) => c.hash.startsWith(hash));
      setAtivo(i >= 0 ? lista[i].hash : hash);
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

  function teclas(e: KeyboardEvent) {
    const passos: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -Infinity, End: Infinity };
    if (!(e.key in passos) || !lista.length) return;
    e.preventDefault();
    const atual = lista.findIndex((c) => c.hash === ativo);
    const i = Math.max(0, Math.min(lista.length - 1, atual + passos[e.key]));
    setAtivo(lista[i].hash);
    virtual.scrollToIndex(i);
  }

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
      </span>
      {c.semPush ? (
        <Tooltip content="Ainda não foi enviado (sem push)" relationship="label"><span className="marca-push"><CloudArrowUp16Regular /></span></Tooltip>
      ) : <span />}
      <span className="corta fraco">{c.autor}</span>
      <span className="fraco">{dataHora(c.data)}</span>
      <code className="hash">{c.hash.slice(0, 7)}</code>
    </>
  );

  return (
    <div className="commits">
      <div className="linha-flex filtros">
        <Dropdown
          aria-label="Branch" value={branch ?? 'Todas as branches'} selectedOptions={[branch ?? '']}
          onOptionSelect={(_, d) => { setBranch(d.optionValue || null); setAtivo(null); setLimite(PAGINA); }}
        >
          <Option value="">Todas as branches</Option>
          {repo.branches.map((b) => <Option key={b.nome} value={b.nome}>{b.nome}</Option>)}
        </Dropdown>
        <SearchBox placeholder="Mensagem, autor ou hash" value={texto} onChange={(_, d) => setTexto(d.value)} />
        <Dropdown aria-label="Autor" value={autor ?? 'Todos os autores'} selectedOptions={[autor ?? '']} onOptionSelect={(_, d) => setAutor(d.optionValue || null)}>
          <Option value="">Todos os autores</Option>
          {autores.map((a) => <Option key={a} value={a}>{a}</Option>)}
        </Dropdown>
        <ToggleButton checked={semPush} onClick={() => setSemPush(!semPush)}>Sem push</ToggleButton>
        <span style={{ flex: 1 }} />
        {carregando && <Spinner size="tiny" aria-label="Lendo o histórico" />}
        {historico && <span className="fraco">{lista.length} de {historico.total} commit(s)</span>}
      </div>

      <div className="commits-principal">
        <div className="painel commits-lista" style={{ height: altura }}>
          <div
            ref={rolagem} className="commits-rolagem" role="listbox" tabIndex={0} aria-label="Commits"
            aria-activedescendant={ativo ? `commit-${ativo}` : undefined} onKeyDown={teclas}
          >
            <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
              {virtual.getVirtualItems().map((v) => {
                const c = lista[v.index];
                return (
                  <div
                    key={c.hash} id={`commit-${c.hash}`} role="option" aria-selected={c.hash === ativo}
                    className="commit-linha" style={{ transform: `translateY(${v.start}px)` }}
                    onClick={() => setAtivo(c.hash)}
                  >
                    {linha(c)}
                  </div>
                );
              })}
            </div>
            {historico && historico.commits.length < historico.total && !filtrando && (
              <div className="mais-commits">
                <Button size="small" onClick={() => setLimite((l) => l + PAGINA)}>Carregar mais</Button>
              </div>
            )}
          </div>
          {historico && lista.length === 0 && <div className="vazio sobre">{historico.total ? 'Nenhum commit com esse filtro.' : 'Este repositório ainda não tem commits.'}</div>}
        </div>

        <div
          className="divisor" role="separator" aria-orientation="horizontal" aria-label="Altura da lista de commits" tabIndex={0}
          aria-valuenow={altura} aria-valuemin={96} aria-valuemax={600}
          onPointerDown={arrastarDivisor}
          onKeyDown={(e) => {
            const passo = e.key === 'ArrowUp' ? -32 : e.key === 'ArrowDown' ? 32 : 0;
            if (passo) { e.preventDefault(); setAltura((a) => Math.max(96, Math.min(600, a + passo))); }
          }}
        />

        <div className="painel commit-detalhe">
          {ativo ? <DetalheCommit projeto={repo.id} hash={ativo} irParaCommit={mostrar} /> : <div className="vazio">Escolha um commit.</div>}
        </div>
      </div>
    </div>
  );
}
