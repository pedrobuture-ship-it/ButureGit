/** A Visão geral como um escritório de baias: cada baia é um projeto, e tudo o que aparece nela vem de um dado dele. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Button } from '@fluentui/react-components';
import { Star16Filled } from '@fluentui/react-icons';
import { api } from '../api';
import arrancou from '../cenas/arrancou.png';
import arrancouRoupa from '../cenas/arrancou-roupa.png';
import guardando from '../cenas/guardando.png';
import guardandoRoupa from '../cenas/guardando-roupa.png';
import janelaManha from '../cenas/janela-manha.png';
import janelaNoite from '../cenas/janela-noite.png';
import janelaTarde from '../cenas/janela-tarde.png';
import { ouvirFeitos, pegarFeito, usePeriodo, type Feito, type Periodo } from '../cenas';
import { useCentral } from '../central';
import { abrirMenu, itemCopiar } from '../menus/base';
import { useMenuProjeto } from '../menus/projeto';
import { useMenuSessao } from '../menus/sessao';
import { useMenuItem } from '../menus/tarefa';
import { useApp } from '../contexto';
import acenandoA from '../escritorio/acenando-a.png';
import acenandoARoupa from '../escritorio/acenando-a-roupa.png';
import acenandoB from '../escritorio/acenando-b.png';
import acenandoBRoupa from '../escritorio/acenando-b-roupa.png';
import caixa1 from '../escritorio/caixa-1.png';
import caixa2 from '../escritorio/caixa-2.png';
import caixa3 from '../escritorio/caixa-3.png';
import codandoA from '../escritorio/codando-a.png';
import codandoARoupa from '../escritorio/codando-a-roupa.png';
import codandoB from '../escritorio/codando-b.png';
import codandoBRoupa from '../escritorio/codando-b-roupa.png';
import dormindo from '../escritorio/dormindo.png';
import dormindoRoupa from '../escritorio/dormindo-roupa.png';
import folhas from '../escritorio/folhas.png';
import mural from '../escritorio/mural.png';
import normal from '../escritorio/normal.png';
import normalRoupa from '../escritorio/normal-roupa.png';
import pilha from '../escritorio/pilha.png';
import sala from '../escritorio/sala.png';
import tomada from '../escritorio/tomada.png';
import { corDoProjeto, usePintado } from '../escritorio/pintar';
import { IconeProjeto } from '../icones';
import { tocar } from '../sons';
import type { Aba, Commit, Item, Repo, Sessao } from '../tipos';
import { estaParado, haQuanto, ordenarTarefas } from '../util';
import { tx, local } from '../i18n';

/** Medidas de uma baia, em pontos do desenho. */
const LARGURA = 380;
const ALTURA = 272;
const BAIAS = 3;
const JANELAS = { manha: janelaManha, tarde: janelaTarde, noite: janelaNoite };
/** Trechos do desenho da sala (1136×338) que servem de fundo: parede lisa e café. */
const SALA = { largura: 1136, altura: 338, topo: 64 };
const FUNDOS = { parede: 500, cafe: 756 };

type Estado = 'acenando' | 'codando' | 'normal' | 'dormindo' | Feito;
/** Os desenhos de cada estado, com a máscara da roupa. Dois quadros quando se mexe. */
const DESENHOS: Record<Estado, [string, string][]> = {
  acenando: [[acenandoA, acenandoARoupa], [acenandoB, acenandoBRoupa]],
  codando: [[codandoA, codandoARoupa], [codandoB, codandoBRoupa]],
  normal: [[normal, normalRoupa]],
  dormindo: [[dormindo, dormindoRoupa]],
  guardando: [[guardando, guardandoRoupa]],
  arrancou: [[arrancou, arrancouRoupa]],
};

interface Projeto {
  r: Repo;
  estado: Estado;
  /** A sessão que o clique no lêmure abre. */
  sessao: Sessao | undefined;
  cor: string;
}

/** Posição de uma peça, em porcentagem da baia: a cena inteira cresce e encolhe junto. */
const em = (x: number, y: number, w: number, h?: number): CSSProperties => ({
  left: `${(x / LARGURA) * 100}%`, top: `${(y / ALTURA) * 100}%`, width: `${(w / LARGURA) * 100}%`,
  height: h === undefined ? undefined : `${(h / ALTURA) * 100}%`,
});

const Peca = ({ src, x, y, w }: { src: string; x: number; y: number; w: number }) => (
  <img className="peca" src={src} alt="" draggable={false} style={em(x, y, w)} />
);

const Fundo = ({ de }: { de: keyof typeof FUNDOS }) => (
  <img
    className="sala" src={sala} alt="" draggable={false}
    style={{ ...em(-FUNDOS[de], -SALA.topo, SALA.largura, SALA.altura) }}
  />
);

function Lemure({ estado, cor }: { estado: Estado; cor: string }) {
  const mostrados = usePintado(DESENHOS[estado], cor);
  return (
    <span className={`lemure-mesa ${estado}`} style={em(6, 40, 220, 212)} data-estado={estado}>
      {mostrados.map((src, i) => <img key={i} className={`quadro-${i}`} src={src} alt="" draggable={false} />)}
    </span>
  );
}

/** Depois de um commit ou de uma tarefa feita, o lêmure comemora por uns segundos quando a baia aparece. */
function useFeito(projeto: string, baia: React.RefObject<HTMLDivElement | null>) {
  const { config } = useApp();
  const modo = config.mascote ?? 'animado';
  const [feito, setFeito] = useState<Feito | null>(null);
  useEffect(() => {
    if (modo === 'desligado') return;
    let relogio = 0;
    let visivel = false;
    const olhar = () => {
      if (!visivel) return;
      const f = pegarFeito(projeto);
      // No calmo, só a tarefa concluída.
      if (!f || (modo === 'calmo' && f !== 'arrancou')) return;
      setFeito(f);
      tocar(f === 'arrancou' ? 'rasgo' : 'papeis');
      window.clearTimeout(relogio);
      relogio = window.setTimeout(() => setFeito(null), 4000);
    };
    const olho = new IntersectionObserver(([e]) => {
      visivel = e.isIntersecting;
      olhar();
    });
    olho.observe(baia.current!);
    const parar = ouvirFeitos(olhar);
    return () => {
      window.clearTimeout(relogio);
      olho.disconnect();
      parar();
    };
  }, [projeto, modo, baia]);
  return feito;
}

/** O que o andar tem a dizer, em etiquetas. A cor só repete o texto. */
function avisos({ r, estado, sessao }: Projeto): [string, string][] {
  const lista: [string, string][] = [];
  if (estado === 'acenando') lista.push([tx('IA espera você'), 'espera']);
  else if (estado === 'codando') lista.push([tx('IA codando'), 'ia']);
  else if (sessao) lista.push([tx('IA aberta'), 'ia']);
  if (r.erro) lista.push([tx('Erro'), 'grave']);
  else if (r.commits === 0) lista.push([tx('Nenhum commit'), 'atencao']);
  if (r.alteracoes) lista.push([tx('{0} sem commit', r.alteracoes), 'atencao']);
  if (r.semPush) lista.push([tx('{0} sem push', r.semPush), 'atencao']);
  if (!r.remoto && !r.erro) lista.push([tx('Sem remoto'), 'grave']);
  if (estado === 'dormindo') lista.push([tx('Parado {0}', haQuanto(r.ultimoCommit)), '']);
  return lista.length ? lista : [[tx('Em dia'), 'certo']];
}

/** O último commit, lido só quando a baia aparece na tela: são muitos projetos. */
function UltimoCommit({ r, abrir }: { r: Repo; abrir: (commit?: string) => void }) {
  const papel = useRef<HTMLButtonElement>(null);
  const { avisar } = useApp();
  const [commit, setCommit] = useState<Commit | null>(null);
  useEffect(() => {
    let vale = true;
    const olho = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      olho.disconnect();
      // Se a leitura falhar, o papel fica só com a data, sem aviso de erro.
      void api.historico(r.id, null, 1).then((h) => vale && setCommit(h.commits[0] ?? null), () => {});
    });
    olho.observe(papel.current!);
    return () => { vale = false; olho.disconnect(); };
  }, [r.id, r.commits, r.ultimoCommit]);
  return (
    <button
      ref={papel} className="papel" title={commit ? `${commit.titulo} · ${commit.autor}` : undefined} onClick={() => abrir(commit?.hash)}
      onContextMenu={(e) => {
        if (!commit) return;
        e.stopPropagation();
        abrirMenu(e, [
          { nome: tx('Abrir'), acao: () => abrir(commit.hash) },
          '-',
          itemCopiar(tx('Copiar o hash'), commit.hash, avisar, tx('Hash copiado')),
          itemCopiar(tx('Copiar o título'), commit.titulo, avisar, tx('Título copiado')),
        ]);
      }}
    >
      <small>{tx('Último commit')}</small>
      <span className="titulo-papel">{r.commits === 0 ? tx('Nenhum ainda') : commit?.titulo}</span>
      {r.commits > 0 && <small>{haQuanto(r.ultimoCommit)}</small>}
    </button>
  );
}

/** O quadro de cortiça: até duas tarefas abertas ou, sem nenhuma, o último commit. */
function Quadro({ r, tarefas, abrir, verCommit }: { r: Repo; tarefas: Item[]; abrir: (aba: Aba, arquivo?: string) => void; verCommit: (commit?: string) => void }) {
  const menuItem = useMenuItem();
  return (
    <div className="quadro" role="group" aria-label={tx('Quadro de {0}', r.nome)} style={{ ...em(212, 46, 155, 146), borderImageSource: `url(${mural})` }}>
      {tarefas.length === 0 ? <UltimoCommit r={r} abrir={verCommit} /> : tarefas.slice(0, 2).map((t) => (
        <button key={t.arquivo} className={t.prioridade === 'urgente' || t.prioridade === 'alta' ? 'post-it urgente' : 'post-it'} title={t.titulo} onClick={() => abrir('tarefas', t.arquivo)}
          onContextMenu={(e) => { e.stopPropagation(); abrirMenu(e, menuItem(t)); }}>
          <span>{t.titulo}</span>
        </button>
      ))}
      <div className="rodape-quadro">
        <button className="ficha corta" title={tx('Branch: {0}', r.branch ?? tx('HEAD solto'))} onClick={() => abrir('branches')}>{r.branch ?? tx('HEAD solto')}</button>
        {tarefas.length > 2 && (
          <button className="ficha mais" aria-label={tx('Mais {0} tarefas de {1}', tarefas.length - 2, r.nome)} onClick={() => abrir('tarefas')}>+{tarefas.length - 2}</button>
        )}
      </div>
    </div>
  );
}

function Baia({ p, parede, periodo, tarefas, apagada }: { p: Projeto; parede: number; periodo: Periodo; tarefas: Item[]; apagada: boolean }) {
  const { ir } = useApp();
  const central = useCentral();
  const { r, estado, sessao } = p;
  const menuProjeto = useMenuProjeto();
  const menuSessao = useMenuSessao();
  const baia = useRef<HTMLDivElement>(null);
  const feito = useFeito(r.id, baia);
  const abrir = (aba: Aba, arquivo?: string) => void ir({ tela: 'projeto', id: r.id, aba, arquivo });
  const caixas = r.semPush >= 5 ? { src: caixa3, w: 74, h: 57 } : r.semPush > 1 ? { src: caixa2, w: 40, h: 55 } : { src: caixa1, w: 40, h: 36 };
  const lista = avisos(p);
  const resumo = `${r.nome}: ${r.commits} commits, ${r.notas} notas, ${r.documentos} documentos, ${lista.map(([texto]) => texto).join(', ')}`;

  return (
    <div
      ref={baia} role="group" aria-label={tx('Baia de {0}', r.nome)} className={`baia parede-${parede}${apagada ? ' apagada' : ''}`}
      onContextMenu={(e) => abrirMenu(e, menuProjeto(r))}
    >
      <Fundo de="parede" />
      <span className="tinta" />
      <Peca src={JANELAS[periodo]} x={10} y={10} w={54} />
      {estado === 'dormindo' && <span className="penumbra" />}
      <button className="alvo baia-toda" style={em(0, 0, LARGURA, ALTURA)} aria-label={tx('Abrir {0}', r.nome)} title={resumo} onClick={() => abrir('resumo')} />
      <span className="placa-baia">
        <IconeProjeto nome={central.lateral.icones[r.id]} />
        <span className="corta">{r.nome}</span>
        {r.favorito && <Star16Filled className="estrela" aria-label={tx('Favorito')} />}
      </span>
      <Quadro r={r} tarefas={tarefas} abrir={abrir} verCommit={(commit) => void ir({ tela: 'projeto', id: r.id, aba: 'commits', commit })} />
      {!r.remoto && !r.erro && <Peca src={tomada} x={336} y={204} w={28} />}
      <Lemure estado={feito ?? estado} cor={p.cor} />
      {periodo === 'noite' && estado !== 'dormindo' && <span className="luz" style={em(14, 44, 100, 100)} />}
      {sessao && (
        <button
          className="alvo" style={em(82, 44, 90, 100)} aria-label={tx('Abrir a sessão de IA de {0}', r.nome)}
          title={estado === 'acenando' ? tx('A IA espera você') : tx('Abrir a sessão')} onClick={() => void central.conectar(sessao)}
          onContextMenu={(e) => { e.stopPropagation(); abrirMenu(e, menuSessao.aberta(sessao)); }}
        />
      )}
      {r.alteracoes > 0 && (
        <>
          <Peca src={pilha} x={184} y={127} w={36} />
          <Peca src={folhas} x={26} y={232} w={96} />
          <button className="alvo" style={em(26, 230, 96, 31)} aria-label={tx('Alterações de {0}: {1}', r.nome, r.alteracoes)} title={tx('{0} sem commit', r.alteracoes)} onClick={() => abrir('alteracoes')} />
        </>
      )}
      {r.semPush > 0 && (
        <>
          <Peca src={caixas.src} x={232} y={254 - caixas.h} w={caixas.w} />
          <button className="alvo" style={em(232, 254 - caixas.h, caixas.w, caixas.h)} aria-label={tx('Sem push em {0}: {1}', r.nome, r.semPush)} title={tx('{0} sem push', r.semPush)} onClick={() => abrir('commits')} />
        </>
      )}
      <span className="avisos" title={resumo}>{lista.map(([texto, tipo]) => <span key={texto} className={`aviso ${tipo}`}>{texto}</span>)}</span>
    </div>
  );
}

/** Quem precisa de você em cima, quem está parado embaixo. */
function peso({ r, estado, sessao }: Projeto) {
  if (estado === 'acenando') return 0;
  if (estado === 'codando') return 1;
  if (sessao) return 2;
  if (estado === 'dormindo') return 5;
  return r.alteracoes || r.semPush ? 3 : 4;
}

export function Escritorio({ repos, combina, filtrando }: { repos: Repo[]; combina: (r: Repo) => boolean; filtrando: boolean }) {
  const periodo = usePeriodo();
  const { config, revisao, tentar } = useApp();
  const { painel } = useCentral();
  const [todos, setTodos] = useState(false);
  const [abertas, setAbertas] = useState<Record<string, Item[]>>({});

  useEffect(() => {
    let vale = true;
    void tentar(async () => {
      const { tarefas } = await api.todasTarefas();
      if (!vale) return;
      const porProjeto: Record<string, Item[]> = {};
      for (const t of tarefas.filter((t) => t.status !== 'feita').sort(ordenarTarefas)) (porProjeto[t.projeto] ??= []).push(t);
      setAbertas(porProjeto);
    });
    return () => { vale = false; };
  }, [revisao, tentar]);

  const projetos = repos.map((r): Projeto => {
    const vivas = painel.sessoes.filter((s) => s.viva && s.projeto === r.id);
    const esperando = vivas.find((s) => s.situacao === 'esperando');
    const codando = vivas.find((s) => s.situacao === 'trabalhando');
    const estado = esperando ? 'acenando' : codando ? 'codando' : !vivas.length && estaParado(r, config.diasParado) ? 'dormindo' : 'normal';
    return { r, estado, sessao: esperando ?? codando ?? vivas[0], cor: corDoProjeto(repos, r.id) };
  });
  projetos.sort((a, b) => peso(a) - peso(b) || (b.r.ultimoCommit ?? 0) - (a.r.ultimoCommit ?? 0) || a.r.nome.localeCompare(b.r.nome, local()));
  // Com filtro, quem combina sobe e o resto fica no escuro.
  if (filtrando) projetos.sort((a, b) => Number(combina(b.r)) - Number(combina(a.r)));

  // Todos os ativos aparecem; dos parados, só os que completam a fileira (ou uma fileira) até a pessoa pedir.
  const ativos = projetos.filter((p) => p.estado !== 'dormindo').length;
  const limite = ativos + ((BAIAS - (ativos % BAIAS)) % BAIAS || BAIAS);
  const visiveis = projetos.slice(0, filtrando || todos ? projetos.length : limite);
  const escondidos = projetos.length - visiveis.length;

  return (
    <div className={config.mascote === 'desligado' ? 'escritorio quieto' : 'escritorio'} role="region" aria-label={tx('Escritório')}>
      {visiveis.length > 0 && (
        <div className="predio">
          {/* A parede alterna de cor, para o olho separar os vizinhos. */}
          {visiveis.map((p, i) => <Baia key={p.r.id} p={p} periodo={periodo} parede={(i + Math.floor(i / BAIAS)) % 3} tarefas={abertas[p.r.id] ?? []} apagada={filtrando && !combina(p.r)} />)}
          {/* Lugar que sobra na última fileira vira janela ou canto do café. */}
          {Array.from({ length: (BAIAS - (visiveis.length % BAIAS)) % BAIAS }, (_, i) => (
            <div className="baia vaga" key={`vaga-${i}`} aria-hidden="true">
              <Fundo de={i === 0 ? 'cafe' : 'parede'} />
              {i > 0 && <Peca src={JANELAS[periodo]} x={98} y={26} w={184} />}
            </div>
          ))}
        </div>
      )}
      {!filtrando && (escondidos > 0 || todos) && (
        <Button appearance="subtle" onClick={() => setTodos(!todos)}>
          {todos ? tx('Recolher os parados') : tx('Mostrar mais {0} parado{1}', escondidos, escondidos === 1 ? '' : 's')}
        </Button>
      )}
      {repos.length === 0 && <div className="painel vazio">{tx('Nenhum repositório encontrado. Confira as pastas em Configurações.')}</div>}
    </div>
  );
}
