import { useEffect, useRef, useState } from 'react';
import { Button } from '@fluentui/react-components';
import {
  Add20Regular, ArrowMaximize20Regular, ArrowMinimize20Regular, Dismiss16Regular, Dismiss20Regular, PanelBottom20Regular,
  PanelRight20Regular, Pin16Filled, Pin20Regular, PinOff20Regular, WindowConsole20Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import type { Tela } from '../terminais';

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

/** Os terminais ao lado (ou embaixo) do app. */
export function PainelSessoes() {
  const { panorama } = useApp();
  const central = useCentral();
  const [sobre, setSobre] = useState(false);
  const atual = central.atual;
  const abas = useRef<HTMLDivElement>(null);
  // Sem barra de rolagem, a aba escolhida vem sozinha para a vista.
  useEffect(() => {
    abas.current?.querySelector('.ativa')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [atual?.ref, central.grupo.length]);
  if (!atual) return null;
  const repo = panorama.repos.find((r) => r.id === atual.projeto);
  const cheio = central.cheio === 'terminal';
  const fixo = central.fixado === atual.ref;

  return (
    <section className="painel-sessoes" aria-label="Sessões abertas">
      <div className="barra-sessoes">
        <div ref={abas} role="tablist" aria-label="Terminais" className="abas-terminal" onWheel={(e) => { e.currentTarget.scrollLeft += e.deltaY; }}>
          {central.grupo.map((t) => {
            // A aba mostra a conversa que está rodando nela, se houver.
            const sessao = t.saiu ? undefined : central.painel.sessoes.find((s) => s.viva && s.terminal !== null && s.terminal === t.id);
            const nome = sessao?.nome ?? t.titulo;
            return (
              <div key={t.ref} className={t === atual ? 'aba ativa' : 'aba'}>
                <button role="tab" aria-selected={t === atual} title={nome} onClick={() => central.escolherTela(t)}>
                  {sessao?.situacao === 'esperando' && <span className="ponto" title="Esperando você" />}
                  {central.fixado === t.ref && <Pin16Filled aria-label="Fixado" />}
                  <span className="corta">{nome}{t.saiu ? ' (encerrada)' : ''}</span>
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
          size="small" appearance="subtle" icon={fixo ? <PinOff20Regular /> : <Pin20Regular />} aria-pressed={fixo}
          aria-label={fixo ? 'Soltar o terminal' : 'Fixar este terminal em todas as telas'} title={fixo ? 'Soltar' : 'Fixar em todas as telas'}
          onClick={central.fixar}
        />
        <Button
          size="small" appearance="subtle" icon={central.posicao === 'direita' ? <PanelBottom20Regular /> : <PanelRight20Regular />}
          aria-label={central.posicao === 'direita' ? 'Terminal embaixo' : 'Terminal à direita'} title={central.posicao === 'direita' ? 'Mover para baixo' : 'Mover para a direita'}
          onClick={central.trocarPosicao}
        />
        <Button
          size="small" appearance="subtle" icon={cheio ? <ArrowMinimize20Regular /> : <ArrowMaximize20Regular />}
          aria-label={cheio ? 'Voltar à divisão' : 'Ampliar o terminal'} title={cheio ? 'Voltar à divisão' : 'Ampliar'}
          onClick={() => central.setCheio(cheio ? 'nada' : 'terminal')}
        />
        <Button size="small" appearance="subtle" icon={<Dismiss20Regular />} aria-label="Esconder o painel" title="Esconder (Ctrl+')" onClick={() => central.setCheio('app')} />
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
          if (solta?.documentos) void central.escreverNaSessao(atual, () => api.pedidoDocumentos(solta.projeto, solta.documentos!));
          else if (solta) void central.entregar(atual, solta.projeto, solta.arquivo);
          central.setArrasto(null);
        }}
      >
        <TelaTerminal key={atual.ref} t={atual} />
        {central.arrasto && (
          <div className={sobre ? 'solte sobre' : 'solte'}>Solte para escrever {central.arrasto.documentos ? 'o caminho' : 'o pedido'} de "{central.arrasto.titulo}". Nada é enviado sozinho.</div>
        )}
      </div>
    </section>
  );
}
