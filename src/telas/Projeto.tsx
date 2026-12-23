import { useState } from 'react';
import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Menu, MenuItem, MenuList,
  MenuPopover, MenuTrigger, Spinner, Tab, TabList, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow,
} from '@fluentui/react-components';
import {
  ArrowDownload20Regular, ArrowUp20Regular, ArrowDown20Regular, Bot20Regular, BranchFork20Regular, Code20Regular,
  Folder20Regular, Globe20Regular, MoreHorizontal20Regular, WindowConsole20Regular, ArrowLeft20Regular,
} from '@fluentui/react-icons';
import { api, mensagemDe } from '../api';
import { Itens } from '../componentes/Itens';
import { Notas } from '../componentes/Notas';
import { SelosIA } from '../componentes/SelosSessao';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { Commits } from './Commits';
import type { Aba, EntradaGitHub, Repo } from '../tipos';
import { haQuanto } from '../util';

function GitHub({ repo }: { repo: Repo }) {
  const { tentar } = useApp();
  const [dados, setDados] = useState<{ issues: EntradaGitHub[]; prs: EntradaGitHub[] } | null>(null);
  const [carregando, setCarregando] = useState(false);
  const carregar = async () => {
    setCarregando(true);
    await tentar(async () => setDados(await api.github(repo.id)));
    setCarregando(false);
  };
  return (
    <>
      <div className="linha-flex">
        <Button appearance="primary" disabled={carregando} onClick={() => void carregar()}>{dados ? 'Atualizar' : 'Carregar issues e PRs'}</Button>
        {carregando && <Spinner size="tiny" />}
        <span className="fraco">Usa o GitHub CLI (gh) e o login que você já tem nele.</span>
      </div>
      {dados && ([['Pull requests abertos', dados.prs], ['Issues abertas', dados.issues]] as const).map(([nome, lista]) => (
        <section key={nome}>
          <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{nome} <span className="fraco">{lista.length}</span></h2>
          <div className="painel lista">
            {lista.length === 0 && <div className="vazio">Nada aberto.</div>}
            {lista.map((e) => (
              <button key={e.number} className="item" onClick={() => void tentar(() => api.abrirUrl(e.url))}>
                <span>#{e.number} {e.title}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

export function Projeto({ id, aba, arquivo, commit, revisar }: { id: string; aba: Aba; arquivo?: string; commit?: string; revisar?: boolean }) {
  const { panorama, ir, tentar, atualizar, perguntar } = useApp();
  const [ocupado, setOcupado] = useState('');
  const central = useCentral();
  const [saida, setSaida] = useState<{ titulo: string; texto: string } | null>(null);
  const repo = panorama.repos.find((r) => r.id === id);

  if (!repo) {
    return (
      <div className="pagina">
        <div className="painel vazio">Este repositório não está mais na lista. <Button onClick={() => ir({ tela: 'geral' })}>Voltar</Button></div>
      </div>
    );
  }

  const abrir = (destino: string) => void tentar(() => api.abrir(repo.id, destino));

  async function remoto(titulo: string, acao: () => Promise<string>) {
    setOcupado(titulo);
    try {
      setSaida({ titulo: `${titulo} concluído`, texto: await acao() });
    } catch (e) {
      setSaida({ titulo: `${titulo} falhou`, texto: mensagemDe(e) });
    }
    setOcupado('');
    await atualizar();
  }

  async function pull() {
    const ok = await perguntar({
      titulo: 'Fazer pull?',
      texto: `Atualiza a branch ${repo!.branch} em ${repo!.nome}. Só avança se não houver commits divergentes (--ff-only).`,
      confirmar: 'Pull',
    });
    if (ok) await remoto('Pull', () => api.pull(repo!.id));
  }

  async function push() {
    await tentar(async () => {
      const plano = await api.planejarPush(repo!.id);
      const ok = await perguntar({
        titulo: 'Fazer push?',
        texto: `Enviar ${plano.commits} commit(s) da branch ${plano.branch} para ${plano.remoto}/${plano.destino}.${plano.criaUpstream ? ' A branch passará a acompanhar esse destino.' : ''}`,
        confirmar: 'Push',
      });
      if (ok) await remoto('Push', () => api.push(repo!.id, plano));
    });
  }

  const github = repo.pagina?.startsWith('https://github.com/');

  return (
    <div className={aba === 'commits' ? 'pagina cheia' : 'pagina'}>
      <div className="cabecalho">
        <Button appearance="subtle" icon={<ArrowLeft20Regular />} aria-label="Voltar para a Visão geral" onClick={() => ir({ tela: 'geral' })} />
        <h1>{repo.nome}</h1>
        <Button icon={<Code20Regular />} onClick={() => abrir('editor')}>Editor</Button>
        <Button icon={<WindowConsole20Regular />} onClick={() => abrir('terminal')}>Terminal</Button>
        <Button icon={<Folder20Regular />} onClick={() => abrir('arquivos')}>Pasta</Button>
        <Button icon={<BranchFork20Regular />} onClick={() => abrir('lazygit')}>lazygit</Button>
        {repo.pagina && <Button icon={<Globe20Regular />} onClick={() => abrir('remoto')}>Remoto</Button>}
        <Menu>
          <MenuTrigger disableButtonEnhancement><Button appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="Mais ações" /></MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => void tentar(async () => { await api.marcar(repo.id, 'favorito', !repo.favorito); await atualizar(); })}>
                {repo.favorito ? 'Tirar dos favoritos' : 'Favoritar'}
              </MenuItem>
              <MenuItem onClick={() => void tentar(async () => { await api.marcar(repo.id, 'oculto', true); ir({ tela: 'geral' }); await atualizar(); }, 'Oculto. Dá para mostrar de novo nas Configurações.')}>
                Ocultar da lista
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>

      <div className="linha-flex">
        <Badge appearance="outline" color="informative">{repo.branch ?? 'HEAD solto'}</Badge>
        {repo.alteracoes > 0 && <Badge appearance="tint" color="warning">{repo.alteracoes} alteração(ões) sem commit</Badge>}
        {repo.semPush > 0 && <Badge appearance="tint" color="warning">{repo.semPush} commit(s) sem push</Badge>}
        {repo.atras > 0 && <Badge appearance="tint" color="informative">{repo.atras} atrás do remoto</Badge>}
        {!repo.remoto && <Badge appearance="tint" color="danger">Sem remoto</Badge>}
        <SelosIA projeto={repo.id} />
        {repo.notasProblema && <Badge appearance="tint" color="danger">Problema na ButureGitNotes</Badge>}
        <span style={{ flex: 1 }} />
        {ocupado && <Spinner size="tiny" label={`${ocupado}…`} />}
        {repo.remoto && (
          <>
            <Button size="small" icon={<ArrowDownload20Regular />} disabled={!!ocupado} onClick={() => void remoto('Fetch', () => api.fetch(repo.id))}>Fetch</Button>
            <Button size="small" icon={<ArrowDown20Regular />} disabled={!!ocupado || !repo.branch} onClick={() => void pull()}>Pull</Button>
            <Button size="small" icon={<ArrowUp20Regular />} disabled={!!ocupado || !repo.branch || !repo.commits} onClick={() => void push()}>Push</Button>
          </>
        )}
        <Button size="small" icon={<Bot20Regular />} onClick={() => void tentar(() => api.copiarParaIa(repo.id), 'Pedido copiado')}>Copiar para IA</Button>
        <Button size="small" icon={<WindowConsole20Regular />} onClick={() => void central.abrirShell(repo.id, repo.nome)}>Terminal no app</Button>
        <Button size="small" appearance="primary" onClick={() => central.setNova({ projeto: repo.id })}>Nova sessão</Button>
      </div>

      <TabList selectedValue={aba} onTabSelect={(_, d) => ir({ tela: 'projeto', id, aba: d.value as Aba })}>
        <Tab value="resumo">Resumo</Tab>
        <Tab value="commits">Commits ({repo.commits.toLocaleString('pt-BR')})</Tab>
        <Tab value="tarefas">Tarefas ({repo.tarefasAbertas})</Tab>
        <Tab value="notas">Notas ({repo.notas})</Tab>
        <Tab value="branches">Branches ({repo.branches.length})</Tab>
        {github && <Tab value="github">GitHub</Tab>}
      </TabList>

      {aba === 'resumo' && <Notas repo={repo} />}
      {aba === 'resumo' && (
        <dl className="painel resumo">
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
      )}
      {aba === 'commits' && <Commits repo={repo} inicial={commit} revisar={revisar} />}
      {aba === 'tarefas' && <Itens key="tarefa" repo={repo} tipo="tarefa" abrir={arquivo} />}
      {aba === 'notas' && <Itens key="nota" repo={repo} tipo="nota" abrir={arquivo} />}
      {aba === 'branches' && (
        <div className="painel tabela">
          <Table aria-label="Branches">
            <TableHeader>
              <TableRow>
                <TableHeaderCell>Branch</TableHeaderCell>
                <TableHeaderCell>Último commit</TableHeaderCell>
                <TableHeaderCell>Acompanha</TableHeaderCell>
                <TableHeaderCell>Situação</TableHeaderCell>
              </TableRow>
            </TableHeader>
            <TableBody>
              {repo.branches.map((b) => (
                <TableRow key={b.nome}>
                  <TableCell>{b.nome} {b.nome === repo.branch && <Badge appearance="tint">atual</Badge>}</TableCell>
                  <TableCell>{haQuanto(b.ultimoCommit)}</TableCell>
                  <TableCell>{b.upstream ?? '—'}</TableCell>
                  <TableCell>{!b.upstream ? 'só local' : b.situacao.replace('ahead', 'à frente').replace('behind', 'atrás').replace('gone', 'removida no remoto') || 'em dia'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {repo.branches.length === 0 && <div className="vazio">Nenhum commit ainda, então não há branches.</div>}
        </div>
      )}
      {aba === 'github' && github && <GitHub repo={repo} />}

      <Dialog open={!!saida} onOpenChange={(_, d) => !d.open && setSaida(null)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{saida?.titulo}</DialogTitle>
            <DialogContent><pre className="saida">{saida?.texto}</pre></DialogContent>
            <DialogActions><Button appearance="primary" onClick={() => setSaida(null)}>Fechar</Button></DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
