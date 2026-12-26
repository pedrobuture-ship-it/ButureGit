import { useEffect, useRef, useState } from 'react';
import { Button } from '@fluentui/react-components';
import {
  Add20Regular, ArrowMaximize20Regular, ArrowMinimize20Regular, Dismiss16Regular, Dismiss20Regular, Grid20Filled, Grid20Regular, PanelBottom20Regular,
  PanelRight20Regular, Pin16Filled, Pin20Regular, PinOff20Regular, WindowConsole20Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { guardar, ler, useCentral } from '../central';
import { useApp } from '../contexto';
import { telas, type Tela } from '../terminais';
import { abrirMenu } from '../menus/base';
import { useMenuTerminal } from '../menus/terminal';
import { tx } from '../i18n';

function TelaTerminal({ t, focar = true }: { t: Tela; focar?: boolean }) {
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
    if (focar) t.xterm.focus();
    return () => {
      observador.disconnect();
      t.caixa.remove();
    };
  }, [t]);
  return <div className="terminal" ref={hospede} />;
}

const MAXIMO_NA_GRADE = 4;

/** Os terminais ao lado (ou embaixo) do app. */
export function PainelSessoes() {
  const { panorama } = useApp();
  const central = useCentral();
  const menuTerminal = useMenuTerminal();
  /** O terminal que está debaixo do que se arrasta. */
  const [sobre, setSobre] = useState<number | null>(null);
  const [quadro, setQuadro] = useState(() => ler('lado-a-lado', false));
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
  // Lado a lado entram os terminais de qualquer projeto: o atual e os abertos por último, na ordem em que foram abertos.
  const abertos = telas();
  const juntos = [atual, ...abertos.filter((t) => t !== atual).reverse()].slice(0, MAXIMO_NA_GRADE).sort((a, b) => a.ref - b.ref);
  const grade = quadro && juntos.length > 1;
  const colunas = !grade ? 1 : cheio || central.posicao === 'baixo' ? 2 : 1;
  const trocarQuadro = (ligado: boolean) => {
    setQuadro(ligado);
    guardar('lado-a-lado', ligado);
    // Lado a lado precisa de largura: o terminal ocupa a janela, e volta à divisão ao desligar.
    central.setCheio(ligado ? 'terminal' : 'nada');
  };
  const nomeDe = (t: Tela) => (t.saiu ? undefined : central.painel.sessoes.find((s) => s.viva && s.terminal !== null && s.terminal === t.id));
  /** Onde a tarefa ou os documentos arrastados podem ser soltos. */
  const alvo = (t: Tela) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!central.arrastoRef.current) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setSobre(t.ref);
    },
    onDragLeave: (e: React.DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node) && setSobre(null),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setSobre(null);
      const solta = central.arrastoRef.current;
      if (solta?.documentos) void central.escreverNaSessao(t, () => api.pedidoDocumentos(solta.projeto, solta.documentos!));
      else if (solta) void central.entregar(t, solta.projeto, solta.arquivo);
      central.setArrasto(null);
    },
  });
  const aviso = (t: Tela) => central.arrasto && (
    <div className={sobre === t.ref ? 'solte sobre' : 'solte'}>{tx('Solte para escrever {0} de "{1}". Nada é enviado sozinho.', central.arrasto.documentos ? tx('o caminho') : tx('o pedido'), central.arrasto.titulo)}</div>
  );

  return (
    <section className="painel-sessoes" aria-label={tx('Sessões abertas')}>
      <div className="barra-sessoes">
        <div ref={abas} role="tablist" aria-label={tx('Terminais')} className="abas-terminal" onWheel={(e) => { e.currentTarget.scrollLeft += e.deltaY; }}>
          {central.grupo.map((t) => {
            // A aba mostra a conversa que está rodando nela, se houver.
            const sessao = nomeDe(t);
            const nome = sessao?.nome ?? t.titulo;
            return (
              <div key={t.ref} className={t === atual ? 'aba ativa' : 'aba'} onContextMenu={(e) => abrirMenu(e, menuTerminal.aba(t, central.grupo))}>
                <button role="tab" aria-selected={t === atual} title={nome} onClick={() => central.escolherTela(t)}>
                  {sessao?.situacao === 'esperando' && <span className="ponto" title={tx('Esperando você')} />}
                  {central.fixado === t.ref && <Pin16Filled aria-label={tx('Fixado')} />}
                  <span className="corta">{nome}{t.saiu ? tx(' (encerrada)') : ''}</span>
                </button>
                <button aria-label={tx('Fechar {0}', nome)} title={tx('Fechar')} onClick={() => void central.fecharTerminal(t)}><Dismiss16Regular /></button>
              </div>
            );
          })}
        </div>
        <span style={{ flex: 1 }} />
        {repo && <Button size="small" appearance="subtle" icon={<WindowConsole20Regular />} aria-label={tx('Novo terminal neste projeto')} title={tx('Novo terminal')} onClick={() => void central.abrirShell(repo.id, repo.nome)} />}
        {repo && <Button size="small" appearance="subtle" icon={<Add20Regular />} aria-label={tx('Nova sessão neste projeto')} title={tx('Nova sessão')} onClick={() => central.setNova({ projeto: repo.id })} />}
        {abertos.length > 1 && (
          <Button
            size="small" appearance="subtle" icon={quadro ? <Grid20Filled /> : <Grid20Regular />} aria-pressed={quadro}
            aria-label={quadro ? tx('Uma sessão de cada vez') : tx('Ver sessões lado a lado')} title={quadro ? tx('Uma sessão de cada vez') : tx('Ver sessões lado a lado')}
            onClick={() => trocarQuadro(!quadro)}
          />
        )}
        <Button
          size="small" appearance="subtle" icon={fixo ? <PinOff20Regular /> : <Pin20Regular />} aria-pressed={fixo}
          aria-label={fixo ? tx('Soltar o terminal') : tx('Fixar este terminal em todas as telas')} title={fixo ? tx('Soltar') : tx('Fixar em todas as telas')}
          onClick={central.fixar}
        />
        <Button
          size="small" appearance="subtle" icon={central.posicao === 'direita' ? <PanelBottom20Regular /> : <PanelRight20Regular />}
          aria-label={central.posicao === 'direita' ? tx('Terminal embaixo') : tx('Terminal à direita')} title={central.posicao === 'direita' ? tx('Mover para baixo') : tx('Mover para a direita')}
          onClick={central.trocarPosicao}
        />
        <Button
          size="small" appearance="subtle" icon={cheio ? <ArrowMinimize20Regular /> : <ArrowMaximize20Regular />}
          aria-label={cheio ? tx('Voltar à divisão') : tx('Ampliar o terminal')} title={cheio ? tx('Voltar à divisão') : tx('Ampliar')}
          onClick={() => central.setCheio(cheio ? 'nada' : 'terminal')}
        />
        <Button size="small" appearance="subtle" icon={<Dismiss20Regular />} aria-label={tx('Esconder o painel')} title={tx('Esconder (Ctrl+\')')} onClick={() => central.setCheio('app')} />
      </div>
      {grade ? (
        <div className="area-terminal grade" style={{ gridTemplateColumns: `repeat(${colunas}, minmax(0, 1fr))` }}>
          {juntos.map((t) => {
            const sessao = nomeDe(t);
            const nome = sessao?.nome ?? t.titulo;
            const projeto = panorama.repos.find((r) => r.id === t.projeto)?.nome;
            return (
              <div key={t.ref} className={t === atual ? 'celula atual' : 'celula'} role="group" aria-label={nome} {...alvo(t)}>
                <div className="celula-topo">
                  {sessao?.situacao === 'esperando' && <span className="ponto" title={tx('Esperando você')} />}
                  <span className="corta">{projeto && projeto !== nome ? `${projeto} · ${nome}` : nome}{t.saiu ? tx(' (encerrada)') : ''}</span>
                  <Button size="small" appearance="subtle" icon={<ArrowMaximize20Regular />} aria-label={tx('Ver só {0}', nome)} title={tx('Ver só este')}
                    onClick={() => { setQuadro(false); guardar('lado-a-lado', false); void central.mostrar(t); }} />
                  <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} aria-label={tx('Fechar {0}', nome)} title={tx('Fechar')} onClick={() => void central.fecharTerminal(t)} />
                </div>
                <div className="celula-tela" onContextMenu={(e) => abrirMenu(e, menuTerminal.dentro(t))}><TelaTerminal t={t} focar={t === atual} />{aviso(t)}</div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="area-terminal" {...alvo(atual)} onContextMenu={(e) => abrirMenu(e, menuTerminal.dentro(atual))}>
          <TelaTerminal key={atual.ref} t={atual} />
          {aviso(atual)}
        </div>
      )}
    </section>
  );
}
