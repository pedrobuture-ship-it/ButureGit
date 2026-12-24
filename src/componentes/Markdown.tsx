import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api } from '../api';
import { useApp } from '../contexto';
import { tx } from '../i18n';

const decodificar = (texto: string) => {
  try {
    return decodeURI(texto);
  } catch {
    return texto;
  }
};

function Imagem({ projeto, src, alt }: { projeto: string; src?: string; alt?: string }) {
  const [dados, setDados] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    let vivo = true;
    setDados(null);
    setFalhou(false);
    api.lerAnexo(projeto, src ?? '').then((d) => vivo && setDados(d), () => vivo && setFalhou(true));
    return () => { vivo = false; };
  }, [projeto, src]);
  if (falhou) return <span className="fraco">{tx('[imagem não carregada: {0}]', alt || src)}</span>;
  return dados ? <img src={dados} alt={alt ?? ''} /> : <span className="fraco">{tx('carregando imagem…')}</span>;
}

/** HTML dentro do Markdown não é executado; só imagens da pasta anexos aparecem. */
export function Markdown({ projeto, texto }: { projeto: string; texto: string }) {
  const { tentar } = useApp();
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          img: ({ src, alt }) => <Imagem projeto={projeto} src={typeof src === 'string' ? decodificar(src) : ''} alt={alt} />,
          a: ({ href, children }) => (
            <a href={href} onClick={(e) => { e.preventDefault(); if (href) void tentar(() => api.abrirUrl(href)); }}>{children}</a>
          ),
        }}
      >
        {texto || tx('*Sem descrição.*')}
      </ReactMarkdown>
    </div>
  );
}
