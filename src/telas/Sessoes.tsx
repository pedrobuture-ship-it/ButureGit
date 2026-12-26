import { CenaVazia } from '../componentes/CenaVazia';
import { SalaReuniao } from '../componentes/SalaReuniao';
import { useState } from 'react';
import { Button, MessageBar, MessageBarActions, MessageBarBody, SearchBox, Select, Spinner, Tab, TabList } from '@fluentui/react-components';
import { Add16Regular, Add20Regular, Pin16Filled, Pin16Regular } from '@fluentui/react-icons';
import { SEM_FILTROS, useCentral, type FiltrosSessoes } from '../central';
import { FaixaFixados } from '../componentes/FaixaFixados';
import { SeloSituacao } from '../componentes/SelosSessao';
import { useApp } from '../contexto';
import { abrirMenu, useMenuDaTela } from '../menus/base';
import { useMenuProjeto } from '../menus/projeto';
import { useMenuSessao } from '../menus/sessao';
import type { Ferramenta, Sessao } from '../tipos';
import { haQuanto, semAcento } from '../util';
import { tx, local } from '../i18n';

const POR_VEZ = 10;

function Alfinete({ sessao, nome, fixada }: { sessao: string; nome: string; fixada: boolean }) {
  const central = useCentral();
  return (
    <Button
      size="small" appearance="subtle" icon={fixada ? <Pin16Filled /> : <Pin16Regular />} aria-pressed={fixada}
      aria-label={tx('Fixar a conversa {0}', nome)} title={fixada ? tx('Desafixar a conversa') : tx('Fixar a conversa')}
      onClick={() => void central.mudarLateral({ acao: 'fixarConversa', sessao, fixar: !fixada })}
    />
  );
}

function Cartao({ s, repoCaminho }: { s: Sessao; repoCaminho?: string }) {
  const central = useCentral();
  const sub = repoCaminho && s.pasta.startsWith(repoCaminho) ? s.pasta.slice(repoCaminho.length + 1) : s.pasta;
  const nome = s.nome ?? s.ferramentaNome;
  const aberta = s.terminal !== null && central.atual?.id === s.terminal;
  const abrir = s.conectavel || s.terminal !== null;
  const trazer = !abrir && s.viva && (s.sessaoId !== null || s.projeto !== null);
  const esperandoSair = central.trazendo?.chave === s.chave;
  const guardada = central.lateral.conversas.find((c) => c.sessao === s.sessaoId && c.nome);
  const menuSessao = useMenuSessao();
  return (
    <article className={aberta ? 'sessao escolhida' : 'sessao'} aria-label={nome} aria-current={aberta || undefined} onContextMenu={(e) => abrirMenu(e, menuSessao.aberta(s))}>
      <div className="linha-flex">
        {abrir
          ? <button className="nome-sessao" onClick={() => void central.conectar(s)}>{nome}</button>
          : <strong>{nome}</strong>}
        <SeloSituacao situacao={s.situacao} />
        <span style={{ flex: 1 }} />
        {guardada && <Alfinete sessao={guardada.sessao} nome={nome} fixada={guardada.fixada} />}
        {abrir && <Button size="small" appearance="primary" onClick={() => void central.conectar(s)}>{tx('Abrir')}</Button>}
        {trazer && !esperandoSair && <Button size="small" onClick={() => central.setTrazendo(s)}>{tx('Trazer para cá')}</Button>}
      </div>
      <div className="fraco">
        {s.ferramentaNome}
        {s.inicio ? ` · ${haQuanto(s.inicio / 1000)}` : ''}
        {sub ? ` · ${sub}` : ''}
      </div>
      {s.esperando && <div>{tx('Esperando: {0}', s.esperando)}</div>}
      {s.copias > 1 && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>{tx('Aberta em {0} lugares. Uma janela não vê o que a outra faz: feche uma delas.', s.copias)}</MessageBarBody>
        </MessageBar>
      )}
      {esperandoSair ? (
        <MessageBar layout="multiline">
          <MessageBarBody><Spinner size="extra-tiny" />{' '}{tx('Saia dela no outro terminal (/exit). Assim que sair, ela abre aqui.')}</MessageBarBody>
          <MessageBarActions><Button size="small" onClick={() => central.setTrazendo(null)}>{tx('Cancelar')}</Button></MessageBarActions>
        </MessageBar>
      ) : (
        !abrir && s.instrucao && s.viva && <div className="fraco">{tx('Aberta em outro terminal.')}</div>
      )}
    </article>
  );
}

export function Sessoes() {
  const { panorama } = useApp();
  const central = useCentral();
  const menuSessao = useMenuSessao();
  const menuProjeto = useMenuProjeto();
  useMenuDaTela(() => [
    { nome: tx('Nova sessão'), desligado: !panorama.repos.length, acao: () => central.setNova({}) },
  ]);
  const [quantas, setQuantas] = useState(POR_VEZ);
  const { sessoes, apps, aviso } = central.painel;
  const filtros = central.filtrosSessoes;
  const mudar = (parte: Partial<FiltrosSessoes>) => central.setFiltrosSessoes((f) => ({ ...f, ...parte }));
  const repoDe = (id: string | null) => panorama.repos.find((r) => r.id === id);

  const busca = semAcento(filtros.busca.trim());
  /** A busca, o projeto e a ferramenta valem para as abertas e para as recentes. */
  const passa = (nome: string, projeto: string | null, pasta: string, ferramenta: Ferramenta) =>
    (!filtros.projeto || projeto === filtros.projeto)
    && (!filtros.ferramenta || ferramenta === filtros.ferramenta)
    && (!busca || [nome, repoDe(projeto)?.nome ?? '', pasta].some((x) => semAcento(x).includes(busca)));
  const achadas = sessoes.filter((s) => passa(s.nome ?? s.ferramentaNome, s.projeto, s.pasta, s.ferramenta));
  const visiveis = achadas.filter((s) => filtros.situacao === 'todas' || s.situacao === filtros.situacao);

  // Projetos com quem espera a pessoa primeiro (a lista já vem nessa ordem).
  const grupos = new Map<string, Sessao[]>();
  for (const s of visiveis) {
    const chave = s.projeto ?? '';
    grupos.set(chave, [...(grupos.get(chave) ?? []), s]);
  }
  // Conversas que já não estão abertas em lugar nenhum. As fixadas primeiro.
  const fechadas = central.lateral.conversas.filter((c) => c.nome && !sessoes.some((s) => s.sessaoId === c.sessao));
  const encerradas = fechadas
    .filter((c) => passa(c.nome, c.projeto, c.pasta, 'claude'))
    .sort((a, b) => Number(b.fixada) - Number(a.fixada));
  const mostrarRecentes = filtros.situacao === 'todas' && encerradas.length > 0;

  // Só dá para escolher o que aparece em alguma sessão ou conversa.
  const projetos = panorama.repos
    .filter((r) => r.id === filtros.projeto || sessoes.some((s) => s.projeto === r.id) || fechadas.some((c) => c.projeto === r.id))
    .sort((a, b) => a.nome.localeCompare(b.nome, local()));
  const ferramentas = new Map<Ferramenta, string>(sessoes.map((s) => [s.ferramenta, s.ferramentaNome]));
  if (fechadas.length) ferramentas.set('claude', 'Claude Code');
  const filtrando = JSON.stringify(filtros) !== JSON.stringify(SEM_FILTROS);

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho">
        <h1>{tx('Sessões')}</h1>
        <Button appearance="primary" icon={<Add20Regular />} disabled={!panorama.repos.length} onClick={() => central.setNova({})}>{tx('Nova sessão')}</Button>
      </div>
      <FaixaFixados />
      <div className="filtros-sessoes">
        <SearchBox aria-label={tx('Buscar nas conversas')} placeholder={tx('Buscar conversa, projeto ou pasta')} value={filtros.busca} onChange={(_, d) => mudar({ busca: d.value })} />
        <Select aria-label={tx('Filtrar por projeto')} value={filtros.projeto} onChange={(_, d) => mudar({ projeto: d.value })}>
          <option value="">{tx('Todos os projetos')}</option>
          {projetos.map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
        </Select>
        <Select aria-label={tx('Filtrar por ferramenta')} value={filtros.ferramenta} onChange={(_, d) => mudar({ ferramenta: d.value as Ferramenta | '' })}>
          <option value="">{tx('Todas as ferramentas')}</option>
          {[...ferramentas].map(([f, nome]) => <option key={f} value={f}>{nome}</option>)}
        </Select>
        {filtrando && <Button appearance="subtle" onClick={() => central.setFiltrosSessoes(SEM_FILTROS)}>{tx('Limpar filtros')}</Button>}
      </div>
      <TabList selectedValue={filtros.situacao} onTabSelect={(_, d) => mudar({ situacao: d.value as FiltrosSessoes['situacao'] })} aria-label={tx('Filtrar sessões')}>
        <Tab value="todas">{tx('Todas ({0})', achadas.length)}</Tab>
        <Tab value="esperando">{tx('Esperando você ({0})', achadas.filter((s) => s.situacao === 'esperando').length)}</Tab>
        <Tab value="trabalhando">{tx('Trabalhando ({0})', achadas.filter((s) => s.situacao === 'trabalhando').length)}</Tab>
      </TabList>
      {aviso && <MessageBar intent="warning"><MessageBarBody>{aviso}</MessageBarBody></MessageBar>}
      {apps.length > 0 && <div className="fraco">{tx('Aplicativos de IA abertos (sem como saber o projeto): {0}.', apps.join(', '))}</div>}
      {visiveis.some((s) => s.viva) && <SalaReuniao sessoes={visiveis.filter((s) => s.viva)} />}
      {visiveis.length === 0 && (
        <div className="painel vazio">
          <CenaVazia cena={filtrando ? 'lupa' : 'folga'}>
            {filtros.situacao !== 'todas' ? tx('Nenhuma sessão nesta situação.') : filtrando ? tx('Nenhuma sessão aberta com esses filtros.') : tx('Nenhuma sessão de IA aberta agora.')}
          </CenaVazia>
        </div>
      )}
      {[...grupos].map(([id, lista]) => {
        const repo = repoDe(id);
        const fixado = central.lateral.fixados.includes(id);
        return (
          <section key={id} className="grupo-sessoes">
            <div className="linha-flex titulo-grupo" onContextMenu={(e) => repo && abrirMenu(e, menuProjeto(repo))}>
              <h2>{repo?.nome ?? tx('Outras pastas')} <span className="fraco">{lista.length}</span></h2>
              {repo && (
                <>
                  <Button
                    size="small" appearance="subtle" icon={fixado ? <Pin16Filled /> : <Pin16Regular />} aria-pressed={fixado}
                    aria-label={tx('Fixar o projeto {0}', repo.nome)} title={fixado ? tx('Desafixar o projeto') : tx('Fixar o projeto')}
                    onClick={() => void central.mudarLateral({ acao: 'fixar', projeto: repo.id, fixar: !fixado })}
                  />
                  <Button
                    size="small" appearance="subtle" icon={<Add16Regular />} aria-label={tx('Outra sessão em {0}', repo.nome)} title={tx('Nova sessão neste projeto')}
                    onClick={() => void central.novaRapida(repo.id, repo.nome)}
                  />
                </>
              )}
            </div>
            <div className="painel">{lista.map((s) => <Cartao key={s.chave} s={s} repoCaminho={repo?.caminho} />)}</div>
          </section>
        );
      })}
      {mostrarRecentes && (
        <section className="grupo-sessoes" aria-label={tx('Conversas recentes')}>
          <h2>{tx('Recentes')}</h2>
          <div className="painel">
            {encerradas.slice(0, quantas).map((c) => (
              <article key={c.sessao} className="sessao" aria-label={c.nome} onContextMenu={(e) => abrirMenu(e, menuSessao.encerrada(c))}>
                <div className="linha-flex">
                  <strong>{c.nome}</strong>
                  <span style={{ flex: 1 }} />
                  <Alfinete sessao={c.sessao} nome={c.nome} fixada={c.fixada} />
                  <Button size="small" onClick={() => void central.retomarConversa(c.sessao, c.nome, c.projeto)}>{tx('Retomar')}</Button>
                </div>
                <div className="fraco">{tx('Claude Code · {0} · {1}', haQuanto(c.visto / 1000), repoDe(c.projeto)?.nome ?? c.pasta)}</div>
              </article>
            ))}
          </div>
          {encerradas.length > quantas && <Button appearance="subtle" onClick={() => setQuantas((q) => q + POR_VEZ)}>{tx('Mostrar mais')}</Button>}
        </section>
      )}
    </div>
  );
}
