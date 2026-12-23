import { useEffect, useRef, useState } from 'react';
import { Button } from '@fluentui/react-components';
import {
  Add20Regular, ArrowMaximize20Regular, ArrowMinimize20Regular, Dismiss16Regular, Dismiss20Regular, WindowConsole20Regular,
} from '@fluentui/react-icons';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { telas, type Tela } from '../terminais';

function TelaTerminal({ t }: { t: Tela }) {
  const hospede = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = hospede.current!;
    el.appendChild(t.caixa);
    if (!t.aberto) {
      t.xterm.open(t.caixa);
      t.aberto = true;
    }
    const ajustar = () => el.clientWidth > 0 && el.clientHeight > 0 && t.ajuste.fit();
    ajustar();
    const observador = new ResizeObserver(ajustar);
    observador.observe(el);
    t.xterm.focus();
    return () => {
      observador.disconnect();
      t.caixa.remove();
    };
  }, [t]);
  return <div className="terminal" ref={hospede} />;
}

/** A metade da direita: os terminais do workspace ativo. */
export function PainelSessoes() {
  const { panorama } = useApp();
  const central = useCentral();
  const [sobre, setSobre] = useState(false);
  const espaco = central.espacos.find((e) => e.projeto === central.ativo);
  if (!espaco) return null;
  const suas = telas().filter((t) => (t.projeto ?? '') === espaco.projeto);
  const atual = suas.find((t) => t.ref === espaco.tela) ?? suas[0];
  if (!atual) return null;
  const repo = panorama.repos.find((r) => r.id === espaco.projeto);
  const cheio = central.cheio === 'terminal';

  return (
    <section className="painel-sessoes" aria-label="Sessões abertas">
      <div className="barra-sessoes">
        <div role="tablist" aria-label="Terminais" className="abas-terminal">
          {suas.map((t) => {
            // A aba mostra a conversa que está rodando nela, se houver.
            const sessao = t.saiu ? undefined : central.painel.sessoes.find((s) => s.viva && s.terminal !== null && s.terminal === t.id);
            const nome = sessao?.nome ?? t.titulo;
            return (
              <div key={t.ref} className={t === atual ? 'aba ativa' : 'aba'}>
                <button role="tab" aria-selected={t === atual} title={t.titulo} onClick={() => central.escolherTela(espaco.projeto, t.ref)}>
                  {sessao?.situacao === 'esperando' && <span className="ponto" title="Esperando você" />}
                  {nome}{t.saiu ? ' (encerrada)' : ''}
                </button>
                <button aria-label={`Fechar ${nome}`} title="Fechar" onClick={() => void central.fecharTerminal(t)}><Dismiss16Regular /></button>
              </div>
            );
          })}
        </div>
        <span style={{ flex: 1 }} />
        {repo && <Button size="small" appearance="subtle" icon={<WindowConsole20Regular />} aria-label="Novo terminal neste projeto" title="Novo terminal" onClick={() => void central.abrirShell(repo.id, repo.nome)} />}
        {repo && <Button size="small" appearance="subtle" icon={<Add20Regular />} aria-label="Nova sessão neste projeto" title="Nova sessão" onClick={() => central.setNova({ projeto: repo.id })} />}
        <Button
          size="small" appearance="subtle" icon={cheio ? <ArrowMinimize20Regular /> : <ArrowMaximize20Regular />}
          aria-label={cheio ? 'Voltar à divisão' : 'Ampliar o terminal'} title={cheio ? 'Voltar à divisão' : 'Ampliar'}
          onClick={() => central.setCheio(cheio ? 'nada' : 'terminal')}
        />
        <Button size="small" appearance="subtle" icon={<Dismiss20Regular />} aria-label="Esconder o painel" title="Esconder" onClick={() => central.setCheio('app')} />
      </div>
      <div
        className="area-terminal"
        onDragOver={(e) => {
          if (!central.arrastoRef.current) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setSobre(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          const solta = central.arrastoRef.current;
          if (solta) void central.entregar(atual, solta.projeto, solta.arquivo);
          central.setArrasto(null);
        }}
      >
        <TelaTerminal key={atual.ref} t={atual} />
        {central.arrasto && (
          <div className={sobre ? 'solte sobre' : 'solte'}>Solte para escrever o pedido de "{central.arrasto.titulo}". Nada é enviado sozinho.</div>
        )}
      </div>
    </section>
  );
}

export function Workspaces() {
  const { panorama } = useApp();
  const central = useCentral();
  if (central.espacos.length === 0) return null;
  return (
    <div className="workspaces" role="tablist" aria-label="Workspaces">
      {central.espacos.map((e) => {
        const nome = panorama.repos.find((r) => r.id === e.projeto)?.nome ?? 'Outras pastas';
        const esperando = central.painel.sessoes.some((s) => (s.projeto ?? '') === e.projeto && s.situacao === 'esperando');
        const ativo = e.projeto === central.ativo;
        return (
          <div key={e.projeto} className={ativo ? 'aba ativa' : 'aba'}>
            <button role="tab" aria-selected={ativo} onClick={() => void central.selecionar(e.projeto)}>
              {esperando && <span className="ponto" title="Uma sessão espera você" />}
              {nome}
            </button>
            <button aria-label={`Fechar o workspace ${nome}`} title="Fechar" onClick={() => void central.fecharEspaco(e.projeto)}><Dismiss16Regular /></button>
          </div>
        );
      })}
      {central.cheio === 'app' && <Button size="small" appearance="subtle" onClick={() => central.setCheio('nada')}>Mostrar terminal</Button>}
      <span className="fraco atalho">Ctrl+Tab alterna</span>
    </div>
  );
}
