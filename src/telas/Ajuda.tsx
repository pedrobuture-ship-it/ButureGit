/** A tela de ajuda: uma tirinha por assunto. O texto fica fora do desenho, para dar para ler e buscar. */
import { useState, type ReactNode } from 'react';
import { Button, SearchBox } from '@fluentui/react-components';
import { Mascote } from '../componentes/Mascote';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { passosDaTela, passosDoTour } from '../guia/passos';
import type { Estado } from '../lemure/animacao';
import type { Aba, Rota } from '../tipos';

interface Quadrinho { estado: Estado; cena: ReactNode; fala: string }
interface Tirinha { titulo: string; quadrinhos: Quadrinho[]; aba: Aba }

const Caixa = ({ children }: { children: ReactNode }) => <span className="cena-caixa">{children}</span>;
const Botao = ({ children }: { children: ReactNode }) => <span className="cena-botao">{children}</span>;
const Codigo = ({ children }: { children: ReactNode }) => <span className="cena-codigo">{children}</span>;

const TIRINHAS: Tirinha[] = [
  {
    titulo: 'Tarefas: da ideia ao commit', aba: 'commits',
    quadrinhos: [
      { estado: 'falando', cena: <Caixa>☐ Corrigir o login</Caixa>, fala: 'Teve uma ideia ou achou um problema? Crie uma tarefa no projeto.' },
      { estado: 'codando', cena: <Codigo>$ git commit</Codigo>, fala: 'Trabalhe como sempre, com ou sem IA.' },
      { estado: 'feliz', cena: <Caixa>☑ Corrigir o login ← a1b2c3d</Caixa>, fala: 'Arraste a tarefa até o commit: fica feita e ligada a ele.' },
    ],
  },
  {
    titulo: 'Commit e push: por que são dois botões', aba: 'alteracoes',
    quadrinhos: [
      { estado: 'caderno', cena: <><Caixa>☑ login.ts</Caixa><Caixa>☐ rascunho.md</Caixa></>, fala: 'Em Alterações, marque só o que vai neste commit.' },
      { estado: 'falando', cena: <Botao>Commit</Botao>, fala: 'O commit guarda no seu computador. Ninguém mais vê ainda.' },
      { estado: 'apontaLado', cena: <><Botao>Push ↑</Botao><Caixa>Enviar 1 commit?</Caixa></>, fala: 'O push envia, e sempre pergunta antes.' },
    ],
  },
  {
    titulo: 'Sessões de IA: deixe trabalhando', aba: 'resumo',
    quadrinhos: [
      { estado: 'apontaCima', cena: <><Botao>IA</Botao><Botao>Terminal</Botao></>, fala: 'Abra uma sessão ao lado do projeto.' },
      { estado: 'codando', cena: <Codigo>&gt; arrume o rodapé ▌</Codigo>, fala: 'Enquanto ela trabalha, eu codo junto.' },
      { estado: 'chamando', cena: <Caixa>● esperando você</Caixa>, fala: 'Se ela precisar de você, eu aceno. Clique em mim e eu te levo.' },
    ],
  },
  {
    titulo: 'ButureGitNotes: notas em uma branch só delas', aba: 'resumo',
    quadrinhos: [
      { estado: 'caderno', cena: <Caixa>ButureGitNotes/</Caixa>, fala: 'Se você quiser, as tarefas e notas passam a morar dentro do repositório.' },
      { estado: 'apontaBaixo', cena: <><Caixa>main</Caixa><Caixa>buturegit-notes</Caixa></>, fala: 'Numa branch separada: a sua branch e os seus arquivos não são tocados.' },
      { estado: 'falando', cena: <Botao>Enviar notas</Botao>, fala: 'Só saem do computador quando você mandar.' },
    ],
  },
  {
    titulo: 'Lixeira: apagou sem querer', aba: 'tarefas',
    quadrinhos: [
      { estado: 'surpreso', cena: <Caixa>🗑 Corrigir o login</Caixa>, fala: 'Excluiu a tarefa errada?' },
      { estado: 'apontaLado', cena: <Botao>Lixeira</Botao>, fala: 'Ela foi para a lixeira do sistema. Abra a Lixeira na própria aba.' },
      { estado: 'feliz', cena: <><Botao>Restaurar</Botao><Caixa>☐ Corrigir o login</Caixa></>, fala: 'Restaurou, voltou. Nada é apagado de vez pelo app.' },
    ],
  },
];

const ATALHOS: [string, string][] = [
  ['F1', 'Esta ajuda'],
  ['Ctrl+P', 'Ir para um projeto, sessão ou tarefa'],
  ['Ctrl+Shift+P', 'O mesmo, de dentro do terminal'],
  ["Ctrl+'", 'Mostrar ou esconder o terminal'],
  ['Ctrl+Tab', 'Voltar ao projeto anterior com terminal'],
  ['Ctrl+Shift+C e V', 'Copiar e colar no terminal'],
  ['Ctrl+Z', 'Desfazer a ligação de uma tarefa a um commit'],
  ['R', 'Marcar o commit como revisado'],
];

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function Ajuda() {
  const { panorama, guiar } = useApp();
  const central = useCentral();
  const [busca, setBusca] = useState('');
  const projeto = central.lateral.recentes.find((id) => panorama.repos.some((r) => r.id === id)) ?? panorama.repos[0]?.id ?? null;
  const procurado = semAcento(busca.trim());
  const achadas = TIRINHAS.filter((t) => !procurado || semAcento([t.titulo, ...t.quadrinhos.map((q) => q.fala)].join(' ')).includes(procurado));
  const mostrar = (aba: Aba) => {
    const rota: Rota = projeto ? { tela: 'projeto', id: projeto, aba } : { tela: 'geral' };
    guiar(passosDaTela(rota));
  };

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho">
        <h1>Ajuda</h1>
        <SearchBox placeholder="Procurar na ajuda" aria-label="Procurar na ajuda" value={busca} onChange={(_, d) => setBusca(d.value)} />
        <span style={{ flex: 1 }} />
        <Button appearance="primary" onClick={() => guiar(passosDoTour(projeto))}>Fazer o tour</Button>
      </div>

      {achadas.map((t) => (
        <section key={t.titulo} className="painel tirinha" aria-label={t.titulo}>
          <div className="linha-flex">
            <h2>{t.titulo}</h2>
            <span style={{ flex: 1 }} />
            <Button size="small" disabled={!projeto} onClick={() => mostrar(t.aba)}>Me mostra</Button>
          </div>
          <ol>
            {t.quadrinhos.map((q, i) => (
              <li key={i}>
                <div className="desenho">
                  <Mascote humor="deBoas" estado={q.estado} modo="desligado" tamanho={96} />
                  <div className="cena" aria-hidden>{q.cena}</div>
                </div>
                <p>{q.fala}</p>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {achadas.length === 0 && <span className="fraco">Nada na ajuda sobre isso.</span>}

      {!procurado && (
        <section className="painel formulario">
          <h2>Atalhos</h2>
          <dl className="atalhos">
            {ATALHOS.map(([tecla, o]) => (
              <div key={tecla}><dt><kbd>{tecla}</kbd></dt><dd>{o}</dd></div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
