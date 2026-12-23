import { useEffect, useState } from 'react';
import { Button, Spinner, Tooltip } from '@fluentui/react-components';
import { Copy16Regular } from '@fluentui/react-icons';
import { api, mensagemDe } from '../api';
import { useApp } from '../contexto';
import type { Arquivo, Detalhe } from '../tipos';
import { dataHora } from '../util';
import { Diff } from './Diff';

const SITUACOES: Record<string, string> = { A: 'adicionado', M: 'alterado', D: 'removido', R: 'renomeado', C: 'copiado', T: 'tipo alterado' };
const MAXIMO = 300;

function Arquivos({ arquivos, aberto, abrir }: { arquivos: Arquivo[]; aberto: number; abrir: (i: number) => void }) {
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? arquivos : arquivos.slice(0, MAXIMO);
  const soma = (f: (a: Arquivo) => number | null) => arquivos.reduce((s, a) => s + (f(a) ?? 0), 0);
  return (
    <div className="arquivos">
      <div className="fraco">
        {arquivos.length} arquivo(s) <span className="soma-mais">+{soma((a) => a.mais)}</span> <span className="soma-menos">−{soma((a) => a.menos)}</span>
      </div>
      {visiveis.map((a, i) => {
        const corte = a.caminho.lastIndexOf('/') + 1;
        return (
          <button key={a.caminho} className="arquivo" aria-current={i === aberto} title={a.antigo ? `${a.antigo} → ${a.caminho}` : a.caminho} onClick={() => abrir(i)}>
            <span className={`situacao situacao-${a.situacao}`} role="img" aria-label={SITUACOES[a.situacao] ?? a.situacao}>{a.situacao}</span>
            <span className="corta"><span>{a.caminho.slice(corte)}</span> <span className="fraco">{a.caminho.slice(0, corte)}</span></span>
            {a.mais === null ? <span className="fraco">bin</span> : <span className="numeros"><span className="soma-mais">+{a.mais}</span> <span className="soma-menos">−{a.menos}</span></span>}
          </button>
        );
      })}
      {visiveis.length < arquivos.length && <Button size="small" onClick={() => setTodos(true)}>Mostrar todos ({arquivos.length})</Button>}
    </div>
  );
}

export function DetalheCommit({ projeto, hash, irParaCommit }: { projeto: string; hash: string; irParaCommit: (hash: string) => void }) {
  const { avisar } = useApp();
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(0);

  useEffect(() => {
    let vivo = true;
    setErro('');
    api.commit(projeto, hash).then(
      (d) => { if (vivo) { setDetalhe(d); setAberto(0); } },
      (e) => vivo && setErro(mensagemDe(e)),
    );
    return () => { vivo = false; };
  }, [projeto, hash]);

  if (erro) return <div className="vazio">{erro}</div>;
  // Enquanto o próximo não chega, não mostra o anterior com o título trocado.
  if (!detalhe || !detalhe.hash.startsWith(hash)) return <div className="vazio"><Spinner size="tiny" /></div>;
  const arquivo = detalhe.arquivos[aberto];
  const corpo = detalhe.mensagem.slice(detalhe.titulo.length).trim();

  return (
    <div className="detalhe">
      <div className="detalhe-lado">
        <h2 title={detalhe.titulo}>{detalhe.titulo}</h2>
        <div className="linha-flex">
          <code className="hash">{detalhe.hash.slice(0, 8)}</code>
          <Tooltip content="Copiar o hash completo" relationship="label">
            <Button size="small" appearance="subtle" icon={<Copy16Regular />} onClick={() => void navigator.clipboard.writeText(detalhe.hash).then(() => avisar('Hash copiado', 'success'), () => avisar('Não consegui copiar', 'error'))} />
          </Tooltip>
        </div>
        <div className="fraco">{detalhe.autor} · {dataHora(detalhe.data)}</div>
        {detalhe.pais.length > 0 && (
          <div className="fraco">
            {detalhe.pais.length > 1 ? 'Merge de ' : 'Pai '}
            {detalhe.pais.map((p) => <button key={p} className="ligacao" onClick={() => irParaCommit(p)}>{p.slice(0, 8)}</button>)}
          </div>
        )}
        {corpo && <pre className="mensagem">{corpo}</pre>}
        <Arquivos arquivos={detalhe.arquivos} aberto={aberto} abrir={setAberto} />
      </div>
      <div className="detalhe-diff">
        {arquivo ? (
          <>
            <div className="diff-titulo"><span className="corta">{arquivo.caminho}</span></div>
            <Diff key={`${detalhe.hash}:${arquivo.caminho}`} projeto={projeto} hash={detalhe.hash} arquivo={arquivo} />
          </>
        ) : (
          <div className="vazio">{detalhe.pais.length > 1 ? 'Este merge não mudou arquivos em relação ao primeiro pai.' : 'Este commit não tem arquivos.'}</div>
        )}
      </div>
    </div>
  );
}
