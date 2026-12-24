import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Spinner } from '@fluentui/react-components';
import { useVirtualizer } from '@tanstack/react-virtual';
import { mensagemDe } from '../api';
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

function Corpo({ diff, linguagem, lados }: { diff: DiffArquivo; linguagem: string | null; lados: boolean }) {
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
              <div key={v.index} ref={virtual.measureElement} data-index={v.index} className="diff-linha par" style={estilo}>
                <Metade linha={item.esquerda} lado="antes" linguagem={linguagem} />
                <Metade linha={item.direita} lado="depois" linguagem={linguagem} />
              </div>
            );
          }
          const l = item.linha;
          return (
            <div key={v.index} className={`diff-linha ${l.tipo === '+' ? 'mais' : l.tipo === '-' ? 'menos' : ''}`} style={estilo}>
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
export function Diff({ arquivo, lados, versao, carregar }: {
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
  if (arquivo.submodulo) return <Corpo key={String(lados)} diff={diff} linguagem={null} lados={lados} />;
  if (diff.binario) return <div className="vazio">{tx('Arquivo binário: não há texto para comparar.')}</div>;
  if (!diff.blocos.length) return <div className="vazio">{arquivo.antigo ? tx('Só foi renomeado (antes: {0}).', arquivo.antigo) : tx('Sem mudança no conteúdo (só permissões ou arquivo vazio).')}</div>;
  return <Corpo key={String(lados)} diff={diff} linguagem={linguagemDe(arquivo.caminho)} lados={lados} />;
}
