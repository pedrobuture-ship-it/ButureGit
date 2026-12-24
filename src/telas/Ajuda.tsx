/** A tela de ajuda: uma tirinha por assunto. O texto fica fora do desenho, para dar para ler e buscar. */
import { useState, type ReactNode } from 'react';
import { Button, SearchBox } from '@fluentui/react-components';
import { Mascote } from '../componentes/Mascote';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { passosDaTela, passosDoTour } from '../guia/passos';
import type { Estado } from '../lemure/animacao';
import type { Aba, Rota } from '../tipos';
import { semAcento } from '../util';
import { tx } from '../i18n';

interface Quadrinho { estado: Estado; cena: ReactNode; fala: string }
interface Tirinha { titulo: string; quadrinhos: Quadrinho[]; aba: Aba }

const Caixa = ({ children }: { children: ReactNode }) => <span className="cena-caixa">{children}</span>;
const Botao = ({ children }: { children: ReactNode }) => <span className="cena-botao">{children}</span>;
const Codigo = ({ children }: { children: ReactNode }) => <span className="cena-codigo">{children}</span>;

const tirinhas = (): Tirinha[] => [
  {
    get titulo() { return tx('Tarefas: da ideia ao commit'); }, aba: 'commits',
    quadrinhos: [
      { estado: 'falando', cena: <Caixa>{tx('☐ Corrigir o login')}</Caixa>, get fala() { return tx('Teve uma ideia ou achou um problema? Crie uma tarefa no projeto.'); } },
      { estado: 'codando', cena: <Codigo>{tx('$ git commit')}</Codigo>, get fala() { return tx('Trabalhe como sempre, com ou sem IA.'); } },
      { estado: 'feliz', cena: <Caixa>{tx('☑ Corrigir o login ← a1b2c3d')}</Caixa>, get fala() { return tx('Arraste a tarefa até o commit: fica feita e ligada a ele.'); } },
    ],
  },
  {
    get titulo() { return tx('Commit e push: por que são dois botões'); }, aba: 'alteracoes',
    quadrinhos: [
      { estado: 'caderno', cena: <><Caixa>{tx('☑ login.ts')}</Caixa><Caixa>{tx('☐ rascunho.md')}</Caixa></>, get fala() { return tx('Em Alterações, marque só o que vai neste commit.'); } },
      { estado: 'falando', cena: <Botao>{tx('Commit')}</Botao>, get fala() { return tx('O commit guarda no seu computador. Ninguém mais vê ainda.'); } },
      { estado: 'apontaLado', cena: <><Botao>{tx('Push ↑')}</Botao><Caixa>{tx('Enviar 1 commit?')}</Caixa></>, get fala() { return tx('O push envia, e sempre pergunta antes.'); } },
    ],
  },
  {
    get titulo() { return tx('Sessões de IA: deixe trabalhando'); }, aba: 'resumo',
    quadrinhos: [
      { estado: 'apontaCima', cena: <><Botao>{tx('IA')}</Botao><Botao>{tx('Terminal')}</Botao></>, get fala() { return tx('Abra uma sessão ao lado do projeto.'); } },
      { estado: 'codando', cena: <Codigo>{tx('> arrume o rodapé ▌')}</Codigo>, get fala() { return tx('Enquanto ela trabalha, eu codo junto.'); } },
      { estado: 'chamando', cena: <Caixa>{tx('● esperando você')}</Caixa>, get fala() { return tx('Se ela precisar de você, eu aceno. Clique em mim e eu te levo.'); } },
    ],
  },
  {
    get titulo() { return tx('ButureGitNotes: notas em uma branch só delas'); }, aba: 'resumo',
    quadrinhos: [
      { estado: 'caderno', cena: <Caixa>{tx('ButureGitNotes/')}</Caixa>, get fala() { return tx('Se você quiser, as tarefas e notas passam a morar dentro do repositório.'); } },
      { estado: 'apontaBaixo', cena: <><Caixa>main</Caixa><Caixa>buturegit-notes</Caixa></>, get fala() { return tx('Numa branch separada: a sua branch e os seus arquivos não são tocados.'); } },
      { estado: 'falando', cena: <Botao>{tx('Enviar notas')}</Botao>, get fala() { return tx('Só saem do computador quando você mandar.'); } },
    ],
  },
  {
    get titulo() { return tx('Lixeira: apagou sem querer'); }, aba: 'tarefas',
    quadrinhos: [
      { estado: 'surpreso', cena: <Caixa>{tx('🗑 Corrigir o login')}</Caixa>, get fala() { return tx('Excluiu a tarefa errada?'); } },
      { estado: 'apontaLado', cena: <Botao>{tx('Lixeira')}</Botao>, get fala() { return tx('Ela foi para a lixeira do sistema. Abra a Lixeira na própria aba.'); } },
      { estado: 'feliz', cena: <><Botao>{tx('Restaurar')}</Botao><Caixa>{tx('☐ Corrigir o login')}</Caixa></>, get fala() { return tx('Restaurou, voltou. Nada é apagado de vez pelo app.'); } },
    ],
  },
];

const atalhos = (): [string, string][] => [
  ['F1', tx('Esta ajuda')],
  ['Ctrl+P', tx('Ir para um projeto, sessão ou tarefa')],
  ['Ctrl+Shift+P', tx('O mesmo, de dentro do terminal')],
  ["Ctrl+'", tx('Mostrar ou esconder o terminal')],
  ['Ctrl+Tab', tx('Voltar ao projeto anterior com terminal')],
  [tx('Ctrl+Shift+C e V'), tx('Copiar e colar no terminal')],
  ['Ctrl+Z', tx('Desfazer a ligação de uma tarefa a um commit')],
  ['R', tx('Marcar o commit como revisado')],
];


export function Ajuda() {
  const { panorama, guiar } = useApp();
  const central = useCentral();
  const [busca, setBusca] = useState('');
  const projeto = central.lateral.recentes.find((id) => panorama.repos.some((r) => r.id === id)) ?? panorama.repos[0]?.id ?? null;
  const procurado = semAcento(busca.trim());
  const achadas = tirinhas().filter((t) => !procurado || semAcento([t.titulo, ...t.quadrinhos.map((q) => q.fala)].join(' ')).includes(procurado));
  const mostrar = (aba: Aba) => {
    const rota: Rota = projeto ? { tela: 'projeto', id: projeto, aba } : { tela: 'geral' };
    guiar(passosDaTela(rota));
  };

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho">
        <h1>{tx('Ajuda')}</h1>
        <SearchBox placeholder={tx('Procurar na ajuda')} aria-label={tx('Procurar na ajuda')} value={busca} onChange={(_, d) => setBusca(d.value)} />
        <span style={{ flex: 1 }} />
        <Button appearance="primary" onClick={() => guiar(passosDoTour(projeto))}>{tx('Fazer o tour')}</Button>
      </div>

      {achadas.map((t) => (
        <section key={t.titulo} className="painel tirinha" aria-label={t.titulo}>
          <div className="linha-flex">
            <h2>{t.titulo}</h2>
            <span style={{ flex: 1 }} />
            <Button size="small" disabled={!projeto} onClick={() => mostrar(t.aba)}>{tx('Me mostra')}</Button>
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
      {achadas.length === 0 && <span className="fraco">{tx('Nada na ajuda sobre isso.')}</span>}

      {!procurado && (
        <section className="painel formulario">
          <h2>{tx('Atalhos')}</h2>
          <dl className="atalhos">
            {atalhos().map(([tecla, o]) => (
              <div key={tecla}><dt><kbd>{tecla}</kbd></dt><dd>{o}</dd></div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
