import { Button, MessageBar, MessageBarBody } from '@fluentui/react-components';
import { Add20Regular } from '@fluentui/react-icons';
import { useCentral } from '../central';
import { SeloSituacao } from '../componentes/SelosSessao';
import { useApp } from '../contexto';
import type { Sessao } from '../tipos';
import { haQuanto } from '../util';

function Cartao({ s, repoCaminho }: { s: Sessao; repoCaminho?: string }) {
  const central = useCentral();
  const sub = repoCaminho && s.pasta.startsWith(repoCaminho) ? s.pasta.slice(repoCaminho.length + 1) : s.pasta;
  return (
    <article className="sessao" aria-label={s.nome ?? s.ferramentaNome}>
      <div className="linha-flex">
        <strong>{s.nome ?? s.ferramentaNome}</strong>
        <SeloSituacao situacao={s.situacao} />
        <span style={{ flex: 1 }} />
        {(s.conectavel || s.terminal !== null) && (
          <Button size="small" appearance="primary" onClick={() => void central.conectar(s)}>Abrir</Button>
        )}
      </div>
      <div className="fraco">
        {s.ferramentaNome}
        {s.inicio ? ` · ${haQuanto(s.inicio / 1000)}` : ''}
        {sub ? ` · ${sub}` : ''}
      </div>
      {s.esperando && <div>Esperando: {s.esperando}</div>}
      {s.instrucao && s.viva && <div className="fraco">{s.instrucao}</div>}
    </article>
  );
}

export function Sessoes() {
  const { panorama } = useApp();
  const central = useCentral();
  const { sessoes, apps, aviso } = central.painel;

  // Projetos com quem espera a pessoa primeiro (a lista já vem nessa ordem).
  const grupos = new Map<string, Sessao[]>();
  for (const s of sessoes) {
    const chave = s.projeto ?? '';
    grupos.set(chave, [...(grupos.get(chave) ?? []), s]);
  }

  return (
    <div className="pagina">
      <div className="cabecalho">
        <h1>Sessões</h1>
        <Button appearance="primary" icon={<Add20Regular />} disabled={!panorama.repos.length} onClick={() => central.setNova({})}>Nova sessão</Button>
      </div>
      {aviso && <MessageBar intent="warning"><MessageBarBody>{aviso}</MessageBarBody></MessageBar>}
      {apps.length > 0 && <div className="fraco">Aplicativos de IA abertos (sem como saber o projeto): {apps.join(', ')}.</div>}
      {sessoes.length === 0 && <div className="painel vazio">Nenhuma sessão de IA aberta agora.</div>}
      {[...grupos].map(([id, lista]) => {
        const repo = panorama.repos.find((r) => r.id === id);
        return (
          <section key={id} className="grupo-sessoes">
            <h2>{repo?.nome ?? 'Outras pastas'} <span className="fraco">{lista.length}</span></h2>
            <div className="painel">{lista.map((s) => <Cartao key={s.chave} s={s} repoCaminho={repo?.caminho} />)}</div>
          </section>
        );
      })}
    </div>
  );
}
