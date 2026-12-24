/** O palco onde passam as cenas curtas. Não recebe cliques: o trabalho continua por baixo. */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import arquivistaA from '../cenas/arquivista-a.png';
import arquivistaB from '../cenas/arquivista-b.png';
import levando1 from '../cenas/levando-1.png';
import levando2 from '../cenas/levando-2.png';
import levando3 from '../cenas/levando-3.png';
import levando4 from '../cenas/levando-4.png';
import revisorA from '../cenas/revisor-a.png';
import revisorB from '../cenas/revisor-b.png';
import voltando1 from '../cenas/voltando-1.png';
import voltando2 from '../cenas/voltando-2.png';
import voltando3 from '../cenas/voltando-3.png';
import voltando4 from '../cenas/voltando-4.png';
import { ouvirCenas, type Cena } from '../cenas';
import type { Modo } from '../mascote';
import { tx } from '../i18n';

const LEVANDO = [levando1, levando2, levando3, levando4];
const VOLTANDO = [voltando1, voltando2, voltando3, voltando4];

const DURA: Record<Cena['tipo'], number> = { push: 3500, chegou: 4000, carimbo: 2200, arquivo: 3000 };
/** Uma falha fica mais tempo, para dar para ler. */
const DURA_FALHA = 8000;

function desenho(c: Cena): { quadros: string[]; frase: string; anda?: 'vai' | 'volta' } {
  switch (c.tipo) {
    case 'push':
      if (c.estado === 'indo') return { quadros: LEVANDO, frase: tx('Levando o push de {0}…', c.projeto), anda: 'vai' };
      if (c.estado === 'ok') return { quadros: VOLTANDO, frase: tx('Entregue: {0} está no remoto', c.projeto), anda: 'volta' };
      return { quadros: LEVANDO, frase: tx('O push de {0} voltou. {1}', c.projeto, c.texto ?? ''), anda: 'volta' };
    case 'chegou':
      return { quadros: LEVANDO, frase: tx('Chegou coisa nova em {0}', c.projeto), anda: 'volta' };
    case 'carimbo':
      return { quadros: [revisorA, revisorB], frase: tx('Revisado!') };
    case 'arquivo':
      return { quadros: [arquivistaA, arquivistaB], frase: tx('Guardando…') };
  }
}

export function Palco({ modo }: { modo: Modo }) {
  const [cena, setCena] = useState<{ c: Cena; vez: number } | null>(null);
  const vez = useRef(0);

  useEffect(() => {
    if (modo === 'desligado') return setCena(null);
    let relogio = 0;
    const parar = ouvirCenas((c) => {
      // No calmo, só a entrega do push, que diz se deu certo.
      if (modo === 'calmo' && c.tipo !== 'push') return;
      window.clearTimeout(relogio);
      setCena((atual) => {
        // Uma cena pequena não passa por cima da entrega em andamento.
        if (atual?.c.tipo === 'push' && atual.c.estado === 'indo' && c.tipo !== 'push') return atual;
        return { c, vez: ++vez.current };
      });
      // A entrega indo só acaba quando vier o resultado.
      if (c.tipo === 'push' && c.estado === 'indo') return;
      relogio = window.setTimeout(() => setCena(null), c.tipo === 'push' && c.estado === 'falha' ? DURA_FALHA : DURA[c.tipo]);
    });
    return () => {
      window.clearTimeout(relogio);
      parar();
    };
  }, [modo]);

  // Na camada de cima do navegador: a janela com o resultado do push não escurece a cena.
  const palco = useRef<HTMLDivElement>(null);
  useEffect(() => palco.current?.showPopover?.(), []);

  return <div ref={palco} className="palco" role="status" popover="manual">{cena && <Passagem key={cena.vez} c={cena.c} quieta={modo === 'calmo'} />}</div>;
}

function Passagem({ c, quieta }: { c: Cena; quieta: boolean }) {
  const { quadros, frase, anda } = desenho(c);
  const falhou = c.tipo === 'push' && c.estado === 'falha';
  return (
    <div className={`passagem passagem-${c.tipo}${anda ? ` ${anda}` : ''}${falhou ? ' falhou' : ''}${quieta ? ' quieta' : ''}`}>
      <span className="balao-cena">{frase}</span>
      <span className={`ator${quadros.length > 2 ? ' corrida' : ''}`}>
        {quadros.map((src, i) => <img key={i} className={`quadro-${i}`} style={{ '--passo': i } as CSSProperties} src={src} alt="" draggable={false} />)}
      </span>
    </div>
  );
}
