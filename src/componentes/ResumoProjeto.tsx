import { abrirMenu, itemCopiar } from '../menus/base';
import { useMenuSessao } from '../menus/sessao';
import { useApp } from '../contexto';
import { useEffect, useState } from 'react';
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, Button, SearchBox, Spinner } from '@fluentui/react-components';
import { api, mensagemDe } from '../api';
import { useCentral } from '../central';
import type { Antiga, Repo } from '../tipos';
import { haQuanto } from '../util';
import { tx, local } from '../i18n';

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
  const menuSessao = useMenuSessao();
  const { avisar } = useApp();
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
  if (!lista) return <Spinner size="tiny" label={tx('Procurando conversas…')} />;
  if (!lista.length) return <div className="fraco">{tx('Nenhuma conversa guardada neste computador para este projeto.')}</div>;

  const termo = busca.trim().toLowerCase();
  const achadas = lista.filter((c) => !termo || `${c.titulo} ${c.ferramentaNome}`.toLowerCase().includes(termo));
  const visiveis = todas || termo ? achadas : achadas.slice(0, PRIMEIRAS);
  const sub = (pasta: string) => (pasta.length > repo.caminho.length && pasta.startsWith(repo.caminho) ? pasta.slice(repo.caminho.length + 1) : '');

  return (
    <div className="conversas">
      {lista.length > PRIMEIRAS && <SearchBox aria-label={tx('Procurar conversa')} placeholder={tx('Procurar conversa')} value={busca} onChange={(_, d) => setBusca(d.value)} />}
      <ul>
        {visiveis.map((c) => {
          const viva = vivas.find((s) => s.sessaoId === c.id);
          return (
            <li
              key={`${c.ferramenta}:${c.id}`}
              onContextMenu={(e) => abrirMenu(e, viva ? menuSessao.aberta(viva) : [
                { nome: tx('Retomar'), acao: () => void central.retomarAntiga(c, repo.id) },
                '-',
                itemCopiar(tx('Copiar o nome'), c.titulo, avisar),
              ])}
            >
              <div className="corta">
                <div className="corta" title={c.titulo}>{c.titulo}</div>
                <div className="fraco corta">{c.ferramentaNome} · {haQuanto(c.quando / 1000)}{sub(c.pasta) && ` · ${sub(c.pasta)}`}</div>
              </div>
              {viva ? (
                viva.terminal !== null || viva.conectavel
                  ? <Button size="small" onClick={() => void central.conectar(viva)}>{tx('Abrir')}</Button>
                  : <span className="fraco">{tx('aberta em outro terminal')}</span>
              ) : (
                <Button size="small" aria-label={tx('Retomar {0}', c.titulo)} onClick={() => void central.retomarAntiga(c, repo.id)}>{tx('Retomar')}</Button>
              )}
            </li>
          );
        })}
      </ul>
      {!achadas.length && <div className="fraco">{tx('Nada com “{0}”.', busca)}</div>}
      {visiveis.length < achadas.length && <Button size="small" appearance="subtle" onClick={() => setTodas(true)}>{tx('Mostrar todas ({0})', achadas.length)}</Button>}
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
        <AccordionHeader expandIconPosition="end">{tx('Informações do repositório')}</AccordionHeader>
        <AccordionPanel>
          <dl className="resumo">
            {repo.erro && <><dt>{tx('Erro do git')}</dt><dd>{repo.erro}</dd></>}
            <dt>{tx('Caminho')}</dt><dd>{repo.caminho}</dd>
            <dt>{tx('Remoto')}</dt><dd>{repo.remoto ?? tx('nenhum')}</dd>
            <dt>{tx('Commits')}</dt><dd>{repo.commits.toLocaleString(local())}</dd>
            <dt>{tx('Último commit')}</dt><dd>{haQuanto(repo.ultimoCommit)}</dd>
            <dt>{tx('Último fetch')}</dt><dd>{repo.ultimoFetch ? haQuanto(repo.ultimoFetch) : tx('nunca')} <span className="fraco">{tx('("sem push" é comparado com ele)')}</span></dd>
            <dt>{tx('Tarefas')}</dt><dd>{tx('{0} abertas de {1}', repo.tarefasAbertas, repo.tarefasTotal)}</dd>
            {repo.worktrees.length > 0 && <><dt>{tx('Worktrees')}</dt><dd>{repo.worktrees.map((w) => <div key={w}>{w}</div>)}</dd></>}
            <dt>{tx('Tarefas e notas')}</dt><dd>{repo.notasNoRepo ? `${repo.caminho}/ButureGitNotes/` : `dados/${repo.id}/`}</dd>
          </dl>
        </AccordionPanel>
      </AccordionItem>
      <AccordionItem value="conversas" className="painel">
        <AccordionHeader expandIconPosition="end">{tx('Conversas com IA')}</AccordionHeader>
        <AccordionPanel>{abertos.includes('conversas') && <Conversas repo={repo} />}</AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
}
