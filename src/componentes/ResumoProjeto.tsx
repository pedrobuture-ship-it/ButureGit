import { useEffect, useState } from 'react';
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, Button, SearchBox, Spinner } from '@fluentui/react-components';
import { api, mensagemDe } from '../api';
import { useCentral } from '../central';
import type { Antiga, Repo } from '../tipos';
import { haQuanto } from '../util';

const PRIMEIRAS = 10;

function guardadas(): string[] {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem('resumo-abertos') ?? '');
    return Array.isArray(lista) ? lista.map(String) : ['info', 'conversas'];
  } catch {
    return ['info', 'conversas'];
  }
}

function Conversas({ repo }: { repo: Repo }) {
  const central = useCentral();
  const [lista, setLista] = useState<Antiga[] | null>(null);
  const [erro, setErro] = useState('');
  const [busca, setBusca] = useState('');
  const [todas, setTodas] = useState(false);
  // Uma sessão que abre ou fecha muda a lista.
  const vivas = central.painel.sessoes.filter((s) => s.viva && s.projeto === repo.id);
  const marca = vivas.map((s) => s.chave).join();

  useEffect(() => {
    let vivo = true;
    api.conversas(repo.id).then(
      (l) => { if (vivo) { setLista(l); setErro(''); } },
      (e) => vivo && setErro(mensagemDe(e)),
    );
    return () => { vivo = false; };
  }, [repo.id, marca]);

  if (erro) return <div className="fraco">{erro}</div>;
  if (!lista) return <Spinner size="tiny" label="Procurando conversas…" />;
  if (!lista.length) return <div className="fraco">Nenhuma conversa guardada neste computador para este projeto.</div>;

  const termo = busca.trim().toLowerCase();
  const achadas = lista.filter((c) => !termo || `${c.titulo} ${c.ferramentaNome}`.toLowerCase().includes(termo));
  const visiveis = todas || termo ? achadas : achadas.slice(0, PRIMEIRAS);
  const sub = (pasta: string) => (pasta.length > repo.caminho.length && pasta.startsWith(repo.caminho) ? pasta.slice(repo.caminho.length + 1) : '');

  return (
    <div className="conversas">
      {lista.length > PRIMEIRAS && <SearchBox aria-label="Procurar conversa" placeholder="Procurar conversa" value={busca} onChange={(_, d) => setBusca(d.value)} />}
      <ul>
        {visiveis.map((c) => {
          const viva = vivas.find((s) => s.sessaoId === c.id);
          return (
            <li key={`${c.ferramenta}:${c.id}`}>
              <div className="corta">
                <div className="corta" title={c.titulo}>{c.titulo}</div>
                <div className="fraco corta">{c.ferramentaNome} · {haQuanto(c.quando / 1000)}{sub(c.pasta) && ` · ${sub(c.pasta)}`}</div>
              </div>
              {viva ? (
                viva.terminal !== null || viva.conectavel
                  ? <Button size="small" onClick={() => void central.conectar(viva)}>Abrir</Button>
                  : <span className="fraco">aberta em outro terminal</span>
              ) : (
                <Button size="small" aria-label={`Retomar ${c.titulo}`} onClick={() => void central.retomarAntiga(c, repo.id)}>Retomar</Button>
              )}
            </li>
          );
        })}
      </ul>
      {!achadas.length && <div className="fraco">Nada com “{busca}”.</div>}
      {visiveis.length < achadas.length && <Button size="small" appearance="subtle" onClick={() => setTodas(true)}>Mostrar todas ({achadas.length})</Button>}
    </div>
  );
}

export function ResumoProjeto({ repo }: { repo: Repo }) {
  const [abertos, setAbertos] = useState(guardadas);
  return (
    <Accordion
      multiple collapsible className="resumo-secoes" openItems={abertos}
      onToggle={(_, d) => {
        const novos = d.openItems as string[];
        setAbertos(novos);
        localStorage.setItem('resumo-abertos', JSON.stringify(novos));
      }}
    >
      <AccordionItem value="info" className="painel">
        <AccordionHeader expandIconPosition="end">Informações do repositório</AccordionHeader>
        <AccordionPanel>
          <dl className="resumo">
            {repo.erro && <><dt>Erro do git</dt><dd>{repo.erro}</dd></>}
            <dt>Caminho</dt><dd>{repo.caminho}</dd>
            <dt>Remoto</dt><dd>{repo.remoto ?? 'nenhum'}</dd>
            <dt>Commits</dt><dd>{repo.commits.toLocaleString('pt-BR')}</dd>
            <dt>Último commit</dt><dd>{haQuanto(repo.ultimoCommit)}</dd>
            <dt>Último fetch</dt><dd>{repo.ultimoFetch ? haQuanto(repo.ultimoFetch) : 'nunca'} <span className="fraco">("sem push" é comparado com ele)</span></dd>
            <dt>Tarefas</dt><dd>{repo.tarefasAbertas} abertas de {repo.tarefasTotal}</dd>
            {repo.worktrees.length > 0 && <><dt>Worktrees</dt><dd>{repo.worktrees.map((w) => <div key={w}>{w}</div>)}</dd></>}
            <dt>Tarefas e notas</dt><dd>{repo.notasNoRepo ? `${repo.caminho}/ButureGitNotes/` : `dados/${repo.id}/`}</dd>
          </dl>
        </AccordionPanel>
      </AccordionItem>
      <AccordionItem value="conversas" className="painel">
        <AccordionHeader expandIconPosition="end">Conversas com IA</AccordionHeader>
        <AccordionPanel>{abertos.includes('conversas') && <Conversas repo={repo} />}</AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
}
