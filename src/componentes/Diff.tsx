import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Spinner } from '@fluentui/react-components';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Copy20Regular, Open20Regular } from '@fluentui/react-icons';
import { api, mensagemDe } from '../api';
import { useApp } from '../contexto';
import { abrirMenu, copiar } from '../menus/base';
import { linguagemDe, realcar } from '../realce';
import type { Arquivo, DiffArquivo, LinhaDiff } from '../tipos';
import { tx, local } from '../i18n';

const ALTURA = 20;

type Item = { bloco: string } | { linha: LinhaDiff } | { esquerda?: LinhaDiff; direita?: LinhaDiff };

/** Emparelha as linhas removidas com as adicionadas que vêm logo depois. */
export function emparelhar(linhas: LinhaDiff[]): { esquerda?: LinhaDiff; direita?: LinhaDiff }[] {
  const pares: { esquerda?: LinhaDiff; direita?: LinhaDiff }[] = [];
  let menos: LinhaDiff[] = [];
  let mais: LinhaDiff[] = [];
  const despejar = () => {
    for (let i = 0; i < Math.max(menos.length, mais.length); i++) pares.push({ esquerda: menos[i], direita: mais[i] });
    menos = [];
    mais = [];
  };
  for (const l of linhas) {
    if (l.tipo === '-') {
      if (mais.length) despejar();
      menos.push(l);
    } else if (l.tipo === '+') {
      mais.push(l);
    } else {
      despejar();
      pares.push({ esquerda: l, direita: l });
    }
  }
  despejar();
  return pares;
}

function Metade({ linha, lado, linguagem }: { linha?: LinhaDiff; lado: 'antes' | 'depois'; linguagem: string | null }) {
  if (!linha) return <div className="metade vazia" />;
  return (
    <div className={`metade ${linha.tipo === '+' ? 'mais' : linha.tipo === '-' ? 'menos' : ''}`}>
      <span className="num-linha">{linha[lado]}</span>
      <span className="sinal">{linha.tipo}</span>
      <Codigo texto={linha.texto} linguagem={linguagem} />
    </div>
  );
}

function Codigo({ texto, linguagem }: { texto: string; linguagem: string | null }) {
  const html = realcar(texto, linguagem);
  return html === null ? <code>{texto}</code> : <code dangerouslySetInnerHTML={{ __html: html }} />;
}

interface Extras {
  /** Com ele, o botão direito oferece abrir o arquivo no editor. */
  projeto?: string;
  aoTrocarModo?: () => void;
}

function Corpo({ diff, linguagem, lados, caminho, projeto, aoTrocarModo }: Extras & { diff: DiffArquivo; linguagem: string | null; lados: boolean; caminho: string }) {
  const { tentar } = useApp();
  const menu = (e: React.MouseEvent, linha?: string, trecho?: string) => {
    const selecao = window.getSelection()?.toString();
    abrirMenu(e, [
      !!selecao && { nome: tx('Copiar a seleção'), icone: <Copy20Regular />, atalho: 'Ctrl+C', acao: () => void copiar(selecao) },
      linha !== undefined && { nome: tx('Copiar a linha'), icone: <Copy20Regular />, acao: () => void copiar(linha) },
      trecho !== undefined && { nome: tx('Copiar o trecho'), acao: () => void copiar(trecho) },
      '-',
      !!aoTrocarModo && { nome: lados ? tx('Ver unificado') : tx('Ver lado a lado'), acao: aoTrocarModo },
      !!projeto && { nome: tx('Abrir no editor'), icone: <Open20Regular />, acao: () => void tentar(() => api.abrirArquivo(projeto, caminho, 'editor')) },
    ]);
  };
  /** As linhas do bloco em que a linha `i` está, como ficaram depois da mudança. */
  const trechoDe = (i: number) => {
    let inicio = i;
    while (inicio >= 0 && !('bloco' in itens[inicio])) inicio--;
    const linhas: string[] = [];
    for (const item of itens.slice(inicio + 1)) {
      if ('bloco' in item) break;
      const l = 'linha' in item ? item.linha : item.direita;
      if (l && l.tipo !== '-') linhas.push(l.texto);
    }
    return linhas.join('\n');
  };
  const rolagem = useRef<HTMLDivElement>(null);
  const itens = useMemo<Item[]>(
    () => diff.blocos.flatMap((b): Item[] => [{ bloco: b.cabecalho }, ...(lados ? emparelhar(b.linhas) : b.linhas.map((linha) => ({ linha })))]),
    [diff, lados],
  );
  const largura = useMemo(
    () => itens.reduce((m, i) => Math.max(m, 'linha' in i ? i.linha.texto.replaceAll('\t', '    ').length : 0), 0),
    [itens],
  );
  const virtual = useVirtualizer({ count: itens.length, getScrollElement: () => rolagem.current, estimateSize: () => ALTURA, overscan: 20 });

  return (
    <div className="diff-rolagem" ref={rolagem}>
      <div className="diff-corpo" style={{ height: virtual.getTotalSize(), minWidth: lados ? undefined : `calc(${largura}ch + 120px)` }}>
        {virtual.getVirtualItems().map((v) => {
          const item = itens[v.index];
          const estilo = { transform: `translateY(${v.start}px)` };
          if ('bloco' in item) return <div key={v.index} className="diff-linha bloco" style={estilo}>{item.bloco}</div>;
          if (!('linha' in item)) {
            // Aqui as linhas longas quebram, então a altura é medida.
            return (
              <div
                key={v.index} ref={virtual.measureElement} data-index={v.index} className="diff-linha par" style={estilo}
                onContextMenu={(e) => menu(e, (item.direita ?? item.esquerda)?.texto, trechoDe(v.index))}
              >
                <Metade linha={item.esquerda} lado="antes" linguagem={linguagem} />
                <Metade linha={item.direita} lado="depois" linguagem={linguagem} />
              </div>
            );
          }
          const l = item.linha;
          return (
            <div key={v.index} className={`diff-linha ${l.tipo === '+' ? 'mais' : l.tipo === '-' ? 'menos' : ''}`} style={estilo} onContextMenu={(e) => menu(e, l.texto, trechoDe(v.index))}>
              <span className="num-linha">{l.antes}</span>
              <span className="num-linha">{l.depois}</span>
              <span className="sinal">{l.tipo}</span>
              <Codigo texto={l.texto} linguagem={linguagem} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** O que mudou em um arquivo. `versao` diz quando ler de novo. */
export function Diff({ arquivo, lados, versao, carregar, projeto, aoTrocarModo }: Extras & {
  arquivo: Pick<Arquivo, 'caminho' | 'antigo' | 'submodulo'>;
  lados: boolean;
  versao: string;
  carregar: (completo: boolean) => Promise<DiffArquivo>;
}) {
  const [diff, setDiff] = useState<DiffArquivo | null>(null);
  const [erro, setErro] = useState('');
  const [completo, setCompleto] = useState(false);
  const ler = useRef(carregar);
  ler.current = carregar;

  useEffect(() => {
    let vivo = true;
    ler.current(completo).then(
      (d) => { if (vivo) { setDiff(d); setErro(''); } },
      (e) => vivo && setErro(mensagemDe(e)),
    );
    return () => { vivo = false; };
  }, [versao, completo]);

  if (erro) return <div className="vazio">{erro}</div>;
  if (!diff) return <div className="vazio"><Spinner size="tiny" label={tx('Lendo as mudanças…')} /></div>;
  if (diff.cortado) {
    return (
      <div className="vazio">
        <p>{tx('Arquivo grande: {0} linhas no diff.', diff.totalLinhas.toLocaleString(local()))}</p>
        <Button onClick={() => setCompleto(true)}>{tx('Mostrar mesmo assim')}</Button>
      </div>
    );
  }
  // Trocar de modo recria a lista: as alturas medidas de um não servem para o outro.
  const extras = { caminho: arquivo.caminho, projeto, aoTrocarModo };
  if (arquivo.submodulo) return <Corpo key={String(lados)} {...extras} diff={diff} linguagem={null} lados={lados} />;
  if (diff.binario) return <div className="vazio">{tx('Arquivo binário: não há texto para comparar.')}</div>;
  if (!diff.blocos.length) return <div className="vazio">{arquivo.antigo ? tx('Só foi renomeado (antes: {0}).', arquivo.antigo) : tx('Sem mudança no conteúdo (só permissões ou arquivo vazio).')}</div>;
  return <Corpo key={String(lados)} {...extras} diff={diff} linguagem={linguagemDe(arquivo.caminho)} lados={lados} />;
}
