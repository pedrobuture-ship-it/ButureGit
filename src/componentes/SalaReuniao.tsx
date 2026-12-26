import { abrirMenu } from '../menus/base';
import { useMenuSessao } from '../menus/sessao';
/** As sessões abertas em volta de uma mesa: quem espera a pessoa levanta a mão. */
import { useState, type CSSProperties } from 'react';
import digitando from '../cenas/digitando.png';
import digitandoRoupa from '../cenas/digitando-roupa.png';
import janelaManha from '../cenas/janela-manha.png';
import janelaNoite from '../cenas/janela-noite.png';
import janelaTarde from '../cenas/janela-tarde.png';
import mao from '../cenas/mao.png';
import maoRoupa from '../cenas/mao-roupa.png';
import mesa from '../cenas/mesa.png';
import sentado from '../cenas/sentado.png';
import sentadoRoupa from '../cenas/sentado-roupa.png';
import { usePeriodo } from '../cenas';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { corDoProjeto, usePintado } from '../escritorio/pintar';
import type { Sessao } from '../tipos';
import { tx } from '../i18n';

const LUGARES = 8;
const JANELAS = { manha: janelaManha, tarde: janelaTarde, noite: janelaNoite };
const POSES: Record<'esperando' | 'trabalhando' | 'parada', [string, string][]> = {
  esperando: [[sentado, sentadoRoupa], [mao, maoRoupa]],
  trabalhando: [[digitando, digitandoRoupa]],
  parada: [[sentado, sentadoRoupa]],
};

function Lugar({ s }: { s: Sessao }) {
  const menuSessao = useMenuSessao();
  const { panorama } = useApp();
  const central = useCentral();
  const repo = panorama.repos.find((r) => r.id === s.projeto);
  const pose = s.situacao === 'esperando' ? 'esperando' : s.situacao === 'trabalhando' ? 'trabalhando' : 'parada';
  const quadros = usePintado(POSES[pose], repo ? corDoProjeto(panorama.repos, repo.id) : null);
  const nome = s.nome ?? s.ferramentaNome;
  const onde = repo?.nome ?? tx('Outra pasta');
  const abre = s.conectavel || s.terminal !== null;
  const traz = !abre && (s.sessaoId !== null || s.projeto !== null);
  const situacao = pose === 'esperando' ? tx('esperando você') : pose === 'trabalhando' ? tx('trabalhando') : tx('aberta');
  return (
    <button
      className={`lugar ${pose}`} aria-label={tx('Na reunião: {0} em {1}, {2}', nome, onde, situacao)} title={`${nome} · ${onde}`}
      onContextMenu={(e) => abrirMenu(e, menuSessao.aberta(s))}
      disabled={!abre && !traz} onClick={() => (abre ? void central.conectar(s) : central.setTrazendo(s))}
    >
      <span className="ator">{quadros.map((src, i) => <img key={i} className={`quadro-${i}`} src={src} alt="" draggable={false} />)}</span>
      <span className="cracha corta">{onde}</span>
    </button>
  );
}

export function SalaReuniao({ sessoes }: { sessoes: Sessao[] }) {
  const { config } = useApp();
  const periodo = usePeriodo();
  const [todos, setTodos] = useState(false);
  const lugares = todos ? sessoes : sessoes.slice(0, LUGARES);
  const classes = `reuniao${config.mascote === 'animado' || !config.mascote ? '' : ' quieta'}`;
  return (
    <section className={classes} aria-label={tx('Sala de reunião')}>
      <img className="janela-reuniao" src={JANELAS[periodo]} alt="" draggable={false} />
      <div className="cadeiras" style={{ '--mesa': `url(${mesa})` } as CSSProperties}>
        {lugares.map((s) => <Lugar key={s.chave} s={s} />)}
        <span className="tampo-reuniao" aria-hidden="true" />
      </div>
      {sessoes.length > LUGARES && !todos && <button className="mais-lugares" onClick={() => setTodos(true)}>+{sessoes.length - LUGARES}</button>}
    </section>
  );
}
