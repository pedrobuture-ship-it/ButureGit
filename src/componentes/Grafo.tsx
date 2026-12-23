import type { Commit } from '../tipos';

export const ALTURA_LINHA = 32;
const PASSO = 14;
const MAXIMO = 12;

export const larguraGrafo = (colunas: number) => Math.min(Math.max(colunas, 1), MAXIMO) * PASSO + 8;

const x = (coluna: number) => Math.min(coluna, MAXIMO - 1) * PASSO + 11;
const cor = (coluna: number) => `var(--coluna-${coluna % 8})`;

/** O pedaço do gráfico de branches que passa por uma linha da lista. */
export function Grafo({ commit, largura }: { commit: Commit; largura: number }) {
  const meio = ALTURA_LINHA / 2;
  return (
    <svg width={largura} height={ALTURA_LINHA} aria-hidden="true" className="grafo">
      {commit.tracos.map((t, i) => {
        const [y1, y2] = t.parte === 'cima' ? [0, meio] : t.parte === 'baixo' ? [meio, ALTURA_LINHA] : [0, ALTURA_LINHA];
        const curva = (y1 + y2) / 2;
        return (
          <path
            key={i} fill="none" strokeWidth={2}
            stroke={cor(t.parte === 'baixo' ? t.para : t.de)}
            d={`M ${x(t.de)} ${y1} C ${x(t.de)} ${curva}, ${x(t.para)} ${curva}, ${x(t.para)} ${y2}`}
          />
        );
      })}
      <circle cx={x(commit.coluna)} cy={meio} r={commit.pais.length > 1 ? 3.5 : 4.5} fill={commit.pais.length > 1 ? 'var(--colorNeutralBackground1)' : cor(commit.coluna)} stroke={cor(commit.coluna)} strokeWidth={2} />
    </svg>
  );
}
