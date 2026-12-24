import { CenaVazia } from '../componentes/CenaVazia';
import { useState } from 'react';
import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Menu, MenuItem, MenuList,
  MenuPopover, MenuTrigger, MessageBar, MessageBarActions, MessageBarBody, Overflow, OverflowItem, Spinner, Tab, TabList, Table, TableBody,
  TableCell, TableHeader, TableHeaderCell, TableRow, useIsOverflowItemVisible, useOverflowMenu,
} from '@fluentui/react-components';
import {
  ArrowDownload20Regular, ArrowUp20Regular, ArrowDown20Regular, Bot20Regular, BranchFork20Regular, Code20Regular,
  Folder20Regular, Globe20Regular, MoreHorizontal20Regular, WindowConsole20Regular, ArrowLeft20Regular, ChevronDown16Regular, Open20Regular,
} from '@fluentui/react-icons';
import { encenar } from '../cenas';
import { reagir } from '../mascote';
import { api, mensagemDe } from '../api';
import { Documentos } from '../componentes/Documentos';
import { Itens } from '../componentes/Itens';
import { Notas } from '../componentes/Notas';
import { SelosIA } from '../componentes/SelosSessao';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { ResumoProjeto } from '../componentes/ResumoProjeto';
import { Alteracoes } from './Alteracoes';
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
            {lista.length === 0 && <div className="vazio"><CenaVazia cena="folga" pequena>Nada aberto.</CenaVazia></div>}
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

/** As abas que não couberam. */
function MaisAbas({ abas, escolher }: { abas: { valor: Aba; nome: string }[]; escolher: (v: Aba) => void }) {
  const { ref, isOverflowing } = useOverflowMenu<HTMLButtonElement>();
  if (!isOverflowing) return null;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <Button ref={ref} appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label="Mais abas" />
      </MenuTrigger>
      <MenuPopover>
        <MenuList>{abas.map((x) => <AbaEscondida key={x.valor} {...x} escolher={escolher} />)}</MenuList>
      </MenuPopover>
    </Menu>
  );
}

function AbaEscondida({ valor, nome, escolher }: { valor: Aba; nome: string; escolher: (v: Aba) => void }) {
  if (useIsOverflowItemVisible(valor)) return null;
  return <MenuItem onClick={() => escolher(valor)}>{nome}</MenuItem>;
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
    const push = titulo === 'Push' ? { tipo: 'push' as const, projeto: repo!.nome } : null;
    if (push) encenar({ ...push, estado: 'indo' });
    try {
      setSaida({ titulo: `${titulo} concluído`, texto: await acao() });
      // O push já é percebido quando os números mudam.
      if (push) encenar({ ...push, estado: 'ok' });
      else reagir('baixou');
    } catch (e) {
      if (push) encenar({ ...push, estado: 'falha', texto: mensagemDe(e).split('\n')[0].slice(0, 120) });
      reagir('erro');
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

  const ferramenta = central.painel.ferramentas.find((f) => f.instalada)?.ferramenta;
  const anteriores = central.anteriores.filter((x) => x.projeto === repo.id);
  const abas: { valor: Aba; nome: string }[] = [
    { valor: 'resumo', nome: 'Resumo' },
    { valor: 'alteracoes', nome: `Alterações (${repo.alteracoes})` },
    { valor: 'commits', nome: `Commits (${repo.commits.toLocaleString('pt-BR')})` },
    { valor: 'tarefas', nome: `Tarefas (${repo.tarefasAbertas})` },
    { valor: 'notas', nome: `Notas (${repo.notas})` },
    { valor: 'documentos', nome: `Documentos (${repo.documentos})` },
    { valor: 'branches', nome: `Branches (${repo.branches.length})` },
    ...(github ? [{ valor: 'github' as Aba, nome: 'GitHub' }] : []),
  ];

  return (
    <div className={aba === 'commits' || aba === 'alteracoes' ? 'pagina cheia' : 'pagina'}>
      <div className="cabecalho projeto">
        <Button appearance="subtle" icon={<ArrowLeft20Regular />} aria-label="Voltar para a Visão geral" onClick={() => ir({ tela: 'geral' })} />
        <h1 className="corta">{repo.nome}</h1>
        <Badge appearance="outline" color="informative">{repo.branch ?? 'HEAD solto'}</Badge>
        <span style={{ flex: 1 }} />
        {ocupado && <Spinner size="tiny" aria-label={`${ocupado}…`} />}
        {repo.remoto && (
          <>
            <Button appearance="subtle" icon={<ArrowDownload20Regular />} aria-label="Fetch" title="Fetch" disabled={!!ocupado} onClick={() => void remoto('Fetch', () => api.fetch(repo.id))} />
            <Button appearance="subtle" icon={<ArrowDown20Regular />} aria-label="Pull" title="Pull" disabled={!!ocupado || !repo.branch} onClick={() => void pull()} />
            <Button appearance="subtle" icon={<ArrowUp20Regular />} aria-label="Push" title="Push" disabled={!!ocupado || !repo.branch || !repo.commits} onClick={() => void push()} />
          </>
        )}
        <span className="linha-flex" data-guia="sessoes">
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button appearance="primary" icon={<Bot20Regular />} aria-label="IA" title="Sessões de IA">
              <span className="rotulo-botao">IA</span> <ChevronDown16Regular />
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => central.setNova({ projeto: repo.id })}>Nova sessão…</MenuItem>
              {ferramenta && <MenuItem onClick={() => void central.retomar(repo.id, repo.nome, ferramenta)}>Retomar a última conversa</MenuItem>}
              <MenuItem onClick={() => void tentar(() => api.copiarParaIa(repo.id), 'Pedido copiado')}>Copiar pedido para IA</MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
        <Button icon={<WindowConsole20Regular />} aria-label="Terminal" title="Terminal dentro do app" onClick={() => void central.abrirShell(repo.id, repo.nome)}>
          <span className="rotulo-botao">Terminal</span>
        </Button>
        </span>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button icon={<Open20Regular />} aria-label="Abrir em" title="Abrir em outro programa">
              <span className="rotulo-botao">Abrir em</span> <ChevronDown16Regular />
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem icon={<Code20Regular />} onClick={() => abrir('editor')}>Editor</MenuItem>
              <MenuItem icon={<Folder20Regular />} onClick={() => abrir('arquivos')}>Pasta</MenuItem>
              <MenuItem icon={<BranchFork20Regular />} onClick={() => abrir('lazygit')}>lazygit</MenuItem>
              <MenuItem icon={<WindowConsole20Regular />} onClick={() => abrir('terminal')}>Terminal do sistema</MenuItem>
              {repo.pagina && <MenuItem icon={<Globe20Regular />} onClick={() => abrir('remoto')}>Site do remoto</MenuItem>}
            </MenuList>
          </MenuPopover>
        </Menu>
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

      <div className="linha-flex selos">
        {repo.alteracoes > 0 && <Badge appearance="tint" color="warning">{repo.alteracoes} alteração(ões) sem commit</Badge>}
        {repo.semPush > 0 && <Badge appearance="tint" color="warning">{repo.semPush} commit(s) sem push</Badge>}
        {repo.atras > 0 && <Badge appearance="tint" color="informative">{repo.atras} atrás do remoto</Badge>}
        {!repo.remoto && <Badge appearance="tint" color="danger">Sem remoto</Badge>}
        <SelosIA projeto={repo.id} />
        {repo.notasProblema && <Badge appearance="tint" color="danger">Problema na ButureGitNotes</Badge>}
      </div>

      {anteriores.length > 0 && (
        <MessageBar layout="multiline">
          <MessageBarBody>Aberto quando o app foi fechado.</MessageBarBody>
          <MessageBarActions>
            {anteriores.map((x, i) => (
              <Button key={i} size="small" onClick={() => void central.reabrir(x, repo.nome)}>
                {x.sessao ? `Retomar "${x.titulo}"` : x.shell ? 'Abrir o terminal' : `Retomar ${x.titulo}`}
              </Button>
            ))}
            <Button size="small" appearance="subtle" onClick={() => central.dispensar(repo.id)}>Dispensar</Button>
          </MessageBarActions>
        </MessageBar>
      )}

      <Overflow minimumVisible={2}>
        <TabList data-guia="abas" className="abas-projeto" selectedValue={aba} onTabSelect={(_, d) => ir({ tela: 'projeto', id, aba: d.value as Aba })}>
          {abas.map((x) => (
            <OverflowItem key={x.valor} id={x.valor} priority={x.valor === aba ? 2 : 1}>
              <Tab value={x.valor} data-guia={`aba-${x.valor}`}>{x.nome}</Tab>
            </OverflowItem>
          ))}
          <MaisAbas abas={abas} escolher={(v) => void ir({ tela: 'projeto', id, aba: v })} />
        </TabList>
      </Overflow>

      {aba === 'resumo' && <Notas repo={repo} />}
      {aba === 'resumo' && <ResumoProjeto key={repo.id} repo={repo} />}
      {aba === 'alteracoes' && <Alteracoes key={repo.id} repo={repo} aoPush={() => void push()} />}
      {aba === 'commits' && <Commits repo={repo} inicial={commit} revisar={revisar} />}
      {aba === 'tarefas' && <Itens key="tarefa" repo={repo} tipo="tarefa" abrir={arquivo} />}
      {aba === 'notas' && <Itens key="nota" repo={repo} tipo="nota" abrir={arquivo} />}
      {aba === 'documentos' && <Documentos key={repo.id} repo={repo} />}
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
