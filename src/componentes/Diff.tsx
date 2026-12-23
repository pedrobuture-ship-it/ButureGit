import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Spinner } from '@fluentui/react-components';
import { useVirtualizer } from '@tanstack/react-virtual';
import { api, mensagemDe } from '../api';
import { linguagemDe, realcar } from '../realce';
import type { Arquivo, DiffArquivo, LinhaDiff } from '../tipos';

const ALTURA = 20;

type Item = { bloco: string } | { linha: LinhaDiff };

function Codigo({ texto, linguagem }: { texto: string; linguagem: string | null }) {
  const html = realcar(texto, linguagem);
  return html === null ? <code>{texto}</code> : <code dangerouslySetInnerHTML={{ __html: html }} />;
}

function Corpo({ diff, linguagem }: { diff: DiffArquivo; linguagem: string | null }) {
  const rolagem = useRef<HTMLDivElement>(null);
  const itens = useMemo<Item[]>(
    () => diff.blocos.flatMap((b) => [{ bloco: b.cabecalho }, ...b.linhas.map((linha) => ({ linha }))]),
    [diff],
  );
  const largura = useMemo(
    () => itens.reduce((m, i) => Math.max(m, 'linha' in i ? i.linha.texto.replaceAll('\t', '    ').length : i.bloco.length), 0),
    [itens],
  );
  const virtual = useVirtualizer({ count: itens.length, getScrollElement: () => rolagem.current, estimateSize: () => ALTURA, overscan: 20 });

  return (
    <div className="diff-rolagem" ref={rolagem}>
      <div className="diff-corpo" style={{ height: virtual.getTotalSize(), minWidth: `calc(${largura}ch + 120px)` }}>
        {virtual.getVirtualItems().map((v) => {
          const item = itens[v.index];
          const estilo = { transform: `translateY(${v.start}px)` };
          if ('bloco' in item) return <div key={v.index} className="diff-linha bloco" style={estilo}>{item.bloco}</div>;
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

/** O que mudou em um arquivo de um commit. */
export function Diff({ projeto, hash, arquivo }: { projeto: string; hash: string; arquivo: Arquivo }) {
  const [diff, setDiff] = useState<DiffArquivo | null>(null);
  const [erro, setErro] = useState('');
  const [completo, setCompleto] = useState(false);

  useEffect(() => {
    let vivo = true;
    setDiff(null);
    setErro('');
    api.diff(projeto, hash, arquivo.caminho, arquivo.antigo, completo).then(
      (d) => vivo && setDiff(d),
      (e) => vivo && setErro(mensagemDe(e)),
    );
    return () => { vivo = false; };
  }, [projeto, hash, arquivo.caminho, arquivo.antigo, completo]);

  if (erro) return <div className="vazio">{erro}</div>;
  if (!diff) return <div className="vazio"><Spinner size="tiny" label="Lendo as mudanças…" /></div>;
  if (diff.cortado) {
    return (
      <div className="vazio">
        <p>Arquivo grande: {diff.totalLinhas.toLocaleString('pt-BR')} linhas no diff.</p>
        <Button onClick={() => setCompleto(true)}>Mostrar mesmo assim</Button>
      </div>
    );
  }
  if (arquivo.submodulo) return <Corpo diff={diff} linguagem={null} />;
  if (diff.binario) return <div className="vazio">Arquivo binário: não há texto para comparar.</div>;
  if (!diff.blocos.length) return <div className="vazio">{arquivo.antigo ? `Só foi renomeado (antes: ${arquivo.antigo}).` : 'Sem mudança no conteúdo (só permissões ou arquivo vazio).'}</div>;
  return <Corpo diff={diff} linguagem={linguagemDe(arquivo.caminho)} />;
}
