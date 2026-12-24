import { useState } from 'react';
import { Button, MessageBar, MessageBarActions, MessageBarBody, Spinner, Tab, TabList } from '@fluentui/react-components';
import { Add20Regular } from '@fluentui/react-icons';
import { useCentral } from '../central';
import { SeloSituacao } from '../componentes/SelosSessao';
import { useApp } from '../contexto';
import type { Sessao } from '../tipos';
import { haQuanto } from '../util';

type Filtro = 'todas' | 'esperando' | 'trabalhando';

function Cartao({ s, repoCaminho }: { s: Sessao; repoCaminho?: string }) {
  const central = useCentral();
  const sub = repoCaminho && s.pasta.startsWith(repoCaminho) ? s.pasta.slice(repoCaminho.length + 1) : s.pasta;
  const nome = s.nome ?? s.ferramentaNome;
  const aberta = s.terminal !== null && central.atual?.id === s.terminal;
  const abrir = s.conectavel || s.terminal !== null;
  const trazer = !abrir && s.viva && (s.sessaoId !== null || s.projeto !== null);
  const esperandoSair = central.trazendo?.chave === s.chave;
  return (
    <article className={aberta ? 'sessao escolhida' : 'sessao'} aria-label={nome} aria-current={aberta || undefined}>
      <div className="linha-flex">
        {abrir
          ? <button className="nome-sessao" onClick={() => void central.conectar(s)}>{nome}</button>
          : <strong>{nome}</strong>}
        <SeloSituacao situacao={s.situacao} />
        <span style={{ flex: 1 }} />
        {abrir && <Button size="small" appearance="primary" onClick={() => void central.conectar(s)}>Abrir</Button>}
        {trazer && !esperandoSair && <Button size="small" onClick={() => central.setTrazendo(s)}>Trazer para cá</Button>}
      </div>
      <div className="fraco">
        {s.ferramentaNome}
        {s.inicio ? ` · ${haQuanto(s.inicio / 1000)}` : ''}
        {sub ? ` · ${sub}` : ''}
      </div>
      {s.esperando && <div>Esperando: {s.esperando}</div>}
      {s.copias > 1 && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>Aberta em {s.copias} lugares. Uma janela não vê o que a outra faz: feche uma delas.</MessageBarBody>
        </MessageBar>
      )}
      {esperandoSair ? (
        <MessageBar layout="multiline">
          <MessageBarBody><Spinner size="extra-tiny" /> Saia dela no outro terminal (/exit). Assim que sair, ela abre aqui.</MessageBarBody>
          <MessageBarActions><Button size="small" onClick={() => central.setTrazendo(null)}>Cancelar</Button></MessageBarActions>
        </MessageBar>
      ) : (
        !abrir && s.instrucao && s.viva && <div className="fraco">Aberta em outro terminal.</div>
      )}
    </article>
  );
}

export function Sessoes() {
  const { panorama } = useApp();
  const central = useCentral();
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const { sessoes, apps, aviso } = central.painel;
  const visiveis = sessoes.filter((s) => filtro === 'todas' || s.situacao === filtro);
  const nomeDe = (id: string | null) => panorama.repos.find((r) => r.id === id)?.nome;

  // Projetos com quem espera a pessoa primeiro (a lista já vem nessa ordem).
  const grupos = new Map<string, Sessao[]>();
  for (const s of visiveis) {
    const chave = s.projeto ?? '';
    grupos.set(chave, [...(grupos.get(chave) ?? []), s]);
  }
  // Conversas que já não estão abertas em lugar nenhum.
  const encerradas = central.lateral.conversas
    .filter((c) => c.nome && !sessoes.some((s) => s.sessaoId === c.sessao))
    .slice(0, 10);

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho">
        <h1>Sessões</h1>
        <Button appearance="primary" icon={<Add20Regular />} disabled={!panorama.repos.length} onClick={() => central.setNova({})}>Nova sessão</Button>
      </div>
      <TabList selectedValue={filtro} onTabSelect={(_, d) => setFiltro(d.value as Filtro)} aria-label="Filtrar sessões">
        <Tab value="todas">Todas ({sessoes.length})</Tab>
        <Tab value="esperando">Esperando você ({sessoes.filter((s) => s.situacao === 'esperando').length})</Tab>
        <Tab value="trabalhando">Trabalhando ({sessoes.filter((s) => s.situacao === 'trabalhando').length})</Tab>
      </TabList>
      {aviso && <MessageBar intent="warning"><MessageBarBody>{aviso}</MessageBarBody></MessageBar>}
      {apps.length > 0 && <div className="fraco">Aplicativos de IA abertos (sem como saber o projeto): {apps.join(', ')}.</div>}
      {visiveis.length === 0 && <div className="painel vazio">{filtro === 'todas' ? 'Nenhuma sessão de IA aberta agora.' : 'Nenhuma sessão nesta situação.'}</div>}
      {[...grupos].map(([id, lista]) => {
        const repo = panorama.repos.find((r) => r.id === id);
        return (
          <section key={id} className="grupo-sessoes">
            <h2>{repo?.nome ?? 'Outras pastas'} <span className="fraco">{lista.length}</span></h2>
            <div className="painel">{lista.map((s) => <Cartao key={s.chave} s={s} repoCaminho={repo?.caminho} />)}</div>
          </section>
        );
      })}
      {filtro === 'todas' && encerradas.length > 0 && (
        <section className="grupo-sessoes" aria-label="Conversas recentes">
          <h2>Recentes</h2>
          <div className="painel">
            {encerradas.map((c) => (
              <article key={c.sessao} className="sessao" aria-label={c.nome}>
                <div className="linha-flex">
                  <strong>{c.nome}</strong>
                  <span style={{ flex: 1 }} />
                  <Button size="small" onClick={() => void central.retomarConversa(c.sessao, c.nome, c.projeto)}>Retomar</Button>
                </div>
                <div className="fraco">Claude Code · {haQuanto(c.visto / 1000)} · {nomeDe(c.projeto) ?? c.pasta}</div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
