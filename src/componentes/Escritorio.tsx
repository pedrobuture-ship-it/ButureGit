/** A Visão geral como um escritório: cada mesa é um projeto, e tudo o que aparece nela vem de um dado dele. */
import { useEffect, useState, type CSSProperties } from 'react';
import { Button } from '@fluentui/react-components';
import { Star16Filled } from '@fluentui/react-icons';
import { useCentral } from '../central';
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
import placa from '../escritorio/placa.png';
import postIt from '../escritorio/post-it.png';
import sala from '../escritorio/sala.png';
import tomada from '../escritorio/tomada.png';
import { CORES, pintar } from '../escritorio/pintar';
import { IconeProjeto } from '../icones';
import type { Aba, Repo, Sessao } from '../tipos';
import { estaParado, haQuanto } from '../util';

/** Medidas da sala, em pontos do desenho. */
const LARGURA = 1136;
const ALTURA = 338;
const MESAS = 4;
const PRIMEIRA = 200;
const PASSO = 212;

type Estado = 'acenando' | 'codando' | 'normal' | 'dormindo';
/** Os desenhos de cada estado, com a máscara da roupa. Dois quadros quando se mexe. */
const DESENHOS: Record<Estado, [string, string][]> = {
  acenando: [[acenandoA, acenandoARoupa], [acenandoB, acenandoBRoupa]],
  codando: [[codandoA, codandoARoupa], [codandoB, codandoBRoupa]],
  normal: [[normal, normalRoupa]],
  dormindo: [[dormindo, dormindoRoupa]],
};

interface Projeto {
  r: Repo;
  estado: Estado;
  /** A sessão que o clique no lêmure abre. */
  sessao: Sessao | undefined;
  cor: string;
}

/** Posição de uma peça, em porcentagem da sala: a cena inteira cresce e encolhe junto. */
const em = (x: number, y: number, w: number, h?: number): CSSProperties => ({
  left: `${(x / LARGURA) * 100}%`, top: `${(y / ALTURA) * 100}%`, width: `${(w / LARGURA) * 100}%`,
  height: h === undefined ? undefined : `${(h / ALTURA) * 100}%`,
});

const Peca = ({ src, x, y, w }: { src: string; x: number; y: number; w: number }) => (
  <img className="peca" src={src} alt="" draggable={false} style={em(x, y, w)} />
);

function Lemure({ estado, cor, x }: { estado: Estado; cor: string; x: number }) {
  const [quadros, setQuadros] = useState<string[] | null>(null);
  useEffect(() => {
    let vale = true;
    // Sem pintura (canvas negado, por exemplo), fica a roupa original.
    void Promise.all(DESENHOS[estado].map(([base, roupa]) => pintar(base, roupa, cor).catch(() => base)))
      .then((q) => vale && setQuadros(q));
    return () => { vale = false; };
  }, [estado, cor]);
  const mostrados = quadros ?? DESENHOS[estado].map(([base]) => base);
  return (
    <span className={`lemure-mesa ${estado}`} style={em(x, 104, 220, 212)} data-estado={estado}>
      {mostrados.map((src, i) => <img key={i} className={`quadro-${i}`} src={src} alt="" draggable={false} />)}
    </span>
  );
}

function selo({ r, estado, sessao }: Projeto) {
  const partes: string[] = [];
  if (estado === 'acenando') partes.push('IA espera você');
  else if (estado === 'codando') partes.push('IA codando');
  else if (sessao) partes.push('IA aberta');
  if (r.erro) partes.push('Erro');
  else if (r.commits === 0) partes.push('Nenhum commit');
  if (r.alteracoes) partes.push(`${r.alteracoes} sem commit`);
  if (r.semPush) partes.push(`${r.semPush} sem push`);
  if (!r.remoto && !r.erro) partes.push('Sem remoto');
  if (estado === 'dormindo') partes.push(`Parado ${haQuanto(r.ultimoCommit)}`);
  return partes.join(' · ') || 'Em dia';
}

function Mesa({ p, lugar, apagada }: { p: Projeto; lugar: number; apagada: boolean }) {
  const { ir } = useApp();
  const central = useCentral();
  const { r, estado, sessao } = p;
  const x = PRIMEIRA + lugar * PASSO;
  const abrir = (aba: Aba) => void ir({ tela: 'projeto', id: r.id, aba });
  const resumo = `${r.nome}: ${r.commits} commits, ${r.alteracoes} sem commit, ${r.semPush} sem push, ${r.tarefasAbertas} tarefas abertas, último commit ${haQuanto(r.ultimoCommit)}`;
  const caixas = r.semPush >= 5 ? { src: caixa3, x: x + 140, w: 74, h: 57 } : r.semPush > 1 ? { src: caixa2, x: x + 168, w: 40, h: 55 } : { src: caixa1, x: x + 168, w: 40, h: 36 };

  return (
    <div role="group" aria-label={`Mesa de ${r.nome}`} className={apagada ? 'mesa apagada' : 'mesa'}>
      {estado === 'dormindo' && <span className="penumbra" style={em(x - 6, 28, 224, 310)} />}
      <button className="alvo mesa-toda" style={em(x + 4, 28, 204, 310)} aria-label={`Abrir ${r.nome}`} title={resumo} onClick={() => abrir('resumo')} />
      <img className="peca" src={placa} alt="" draggable={false} style={em(x + 28, 34, 160, 29)} />
      <span className="nome-mesa" style={em(x + 38, 34, 140, 29)}>
        <IconeProjeto nome={central.lateral.icones[r.id]} />
        <span className="corta">{r.nome}</span>
        {r.favorito && <Star16Filled className="estrela" aria-label="Favorito" />}
      </span>
      <button
        className="alvo" style={em(x + 122, 70, 86, 44)} aria-label={`Tarefas de ${r.nome}: ${r.tarefasAbertas}`}
        title={`${r.tarefasAbertas} tarefas abertas`} onClick={() => abrir('tarefas')}
      />
      <Peca src={mural} x={x + 122} y={70} w={86} />
      {Array.from({ length: Math.min(r.tarefasAbertas, 8) }, (_, i) => <Peca key={i} src={postIt} x={x + 131 + (i % 4) * 18} y={75 + Math.floor(i / 4) * 19} w={15} />)}
      {!r.remoto && !r.erro && <Peca src={tomada} x={x + 34} y={76} w={28} />}
      <Lemure estado={estado} cor={p.cor} x={x} />
      {sessao && (
        <button
          className="alvo" style={em(x + 76, 108, 90, 100)} aria-label={`Abrir a sessão de IA de ${r.nome}`}
          title={estado === 'acenando' ? 'A IA espera você' : 'Abrir a sessão'} onClick={() => void central.conectar(sessao)}
        />
      )}
      {r.alteracoes > 0 && (
        <>
          <Peca src={pilha} x={x + 132} y={188} w={36} />
          <Peca src={folhas} x={x + 30} y={288} w={96} />
          <button className="alvo" style={em(x + 30, 286, 96, 31)} aria-label={`Alterações de ${r.nome}: ${r.alteracoes}`} title={`${r.alteracoes} sem commit`} onClick={() => abrir('alteracoes')} />
        </>
      )}
      {r.semPush > 0 && (
        <>
          <Peca src={caixas.src} x={caixas.x} y={316 - caixas.h} w={caixas.w} />
          <button className="alvo" style={em(caixas.x, 316 - caixas.h, caixas.w, caixas.h)} aria-label={`Sem push em ${r.nome}: ${r.semPush}`} title={`${r.semPush} sem push`} onClick={() => abrir('commits')} />
        </>
      )}
      <span className="lugar-selo" style={em(x + 4, 316, 204, 22)}>
        <span className={estado === 'acenando' ? 'selo-mesa esperando' : 'selo-mesa'} title={resumo}>{selo(p)}</span>
      </span>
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
  const { config } = useApp();
  const { painel } = useCentral();
  const [todos, setTodos] = useState(false);

  // A cor segue a posição do projeto na lista por pasta: vizinhos não repetem e ela não muda com o estado.
  const porPasta = [...repos].sort((a, b) => a.caminho.localeCompare(b.caminho)).map((r) => r.id);
  const projetos = repos.map((r): Projeto => {
    const vivas = painel.sessoes.filter((s) => s.viva && s.projeto === r.id);
    const esperando = vivas.find((s) => s.situacao === 'esperando');
    const codando = vivas.find((s) => s.situacao === 'trabalhando');
    const estado = esperando ? 'acenando' : codando ? 'codando' : !vivas.length && estaParado(r, config.diasParado) ? 'dormindo' : 'normal';
    return { r, estado, sessao: esperando ?? codando ?? vivas[0], cor: CORES[porPasta.indexOf(r.id) % CORES.length] };
  });
  projetos.sort((a, b) => peso(a) - peso(b) || (b.r.ultimoCommit ?? 0) - (a.r.ultimoCommit ?? 0) || a.r.nome.localeCompare(b.r.nome, 'pt-BR'));
  // Com filtro, quem combina sobe e o resto fica no escuro.
  if (filtrando) projetos.sort((a, b) => Number(combina(b.r)) - Number(combina(a.r)));

  // Dos parados aparecem só os que completam o andar (ou um andar, se não sobrar lugar).
  const ativos = projetos.filter((p) => p.estado !== 'dormindo').length;
  const limite = filtrando || todos ? projetos.length : ativos + ((MESAS - (ativos % MESAS)) % MESAS || MESAS);
  const visiveis = projetos.slice(0, limite);
  const andares = Array.from({ length: Math.ceil(visiveis.length / MESAS) }, (_, i) => visiveis.slice(i * MESAS, (i + 1) * MESAS));
  const escondidos = projetos.length - visiveis.length;

  return (
    <div className={config.mascote === 'desligado' ? 'escritorio quieto' : 'escritorio'} role="region" aria-label="Escritório">
      {andares.map((andar, i) => (
        <div className="andar" key={i}>
          <img className="sala" src={sala} alt="" draggable={false} />
          {andar.map((p, lugar) => <Mesa key={p.r.id} p={p} lugar={lugar} apagada={filtrando && !combina(p.r)} />)}
        </div>
      ))}
      {!filtrando && (escondidos > 0 || todos) && (
        <Button appearance="subtle" onClick={() => setTodos(!todos)}>
          {todos ? 'Recolher os parados' : `Mostrar mais ${escondidos} parado${escondidos === 1 ? '' : 's'}`}
        </Button>
      )}
      {repos.length === 0 && <div className="painel vazio">Nenhum repositório encontrado. Confira as pastas em Configurações.</div>}
    </div>
  );
}
