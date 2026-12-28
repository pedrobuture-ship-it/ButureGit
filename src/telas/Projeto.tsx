import { CenaVazia } from '../componentes/CenaVazia';
import { useEffect, useRef, useState } from 'react';
import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Menu, MenuItem, MenuList,
  MenuPopover, MenuTrigger, MessageBar, MessageBarActions, MessageBarBody, Overflow, OverflowItem, Spinner, Tab, TabList, useIsOverflowItemVisible, useOverflowMenu, MenuDivider,
} from '@fluentui/react-components';
import {
  ArrowDownload20Regular, ArrowUp20Regular, ArrowDown20Regular, Bot20Regular, BranchFork20Regular, Code20Regular,
  Folder20Regular, Globe20Regular, MoreHorizontal20Regular, WindowConsole20Regular, ArrowLeft20Regular, ChevronDown16Regular, Open20Regular, TaskListAdd20Regular,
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
import { abrirMenu, itemCopiar, useMenuDaTela } from '../menus/base';
import { useMenuProjeto } from '../menus/projeto';
import { HistoricoDoArquivo } from '../menus/arquivo';
import { ResumoProjeto } from '../componentes/ResumoProjeto';
import { Alteracoes } from './Alteracoes';
import { Commits } from './Commits';
import { Ramos } from './Ramos';
import { riscoDaIa, useGit } from '../componentes/Git';
import { FaixaOperacao } from '../componentes/FaixaOperacao';
import type { Aba, EntradaGitHub, Repo } from '../tipos';
import { tx, local } from '../i18n';

function GitHub({ repo }: { repo: Repo }) {
  const { tentar, atualizar, avisar } = useApp();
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
        <Button appearance="primary" disabled={carregando} onClick={() => void carregar()}>{dados ? tx('Atualizar') : tx('Carregar issues e PRs')}</Button>
        {carregando && <Spinner size="tiny" />}
        <span className="fraco">{tx('Usa o GitHub CLI (gh) e o login que você já tem nele.')}</span>
      </div>
      {dados && ([[tx('Pull requests abertos'), dados.prs], [tx('Issues abertas'), dados.issues]] as const).map(([nome, lista]) => (
        <section key={nome}>
          <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{nome} <span className="fraco">{lista.length}</span></h2>
          <div className="painel lista">
            {lista.length === 0 && <div className="vazio"><CenaVazia cena="folga" pequena>{tx('Nada aberto.')}</CenaVazia></div>}
            {lista.map((e) => (
              <button
                key={e.number} className="item" onClick={() => void tentar(() => api.abrirUrl(e.url))}
                onContextMenu={(ev) => abrirMenu(ev, [
                  { nome: tx('Abrir no navegador'), icone: <Globe20Regular />, acao: () => void tentar(() => api.abrirUrl(e.url)) },
                  {
                    nome: tx('Criar tarefa'), icone: <TaskListAdd20Regular />,
                    acao: () => void tentar(async () => {
                      await api.criar(repo.id, 'tarefa', { titulo: e.title, prioridade: 'media', status: 'a-fazer', prazo: null, branch: null, corpo: `#${e.number}: ${e.url}` });
                      await atualizar();
                    }, tx('Tarefa criada')),
                  },
                  '-',
                  itemCopiar(tx('Copiar o link'), e.url, avisar, tx('Link copiado')),
                  itemCopiar(tx('Copiar o número'), `#${e.number}`, avisar),
                ])}
              >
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
        <Button ref={ref} appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label={tx('Mais abas')} />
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

export function Projeto({ id, aba, arquivo, commit, revisar, ramo, fazer }: { id: string; aba: Aba; arquivo?: string; commit?: string; revisar?: boolean; ramo?: string; fazer?: 'pull' | 'push' }) {
  const { panorama, ir, tentar, atualizar, perguntar } = useApp();
  const [ocupado, setOcupado] = useState('');
  const central = useCentral();
  const [saida, setSaida] = useState<{ titulo: string; texto: string } | null>(null);
  const repo = panorama.repos.find((r) => r.id === id);
  const git = useGit(repo);
  const menuProjeto = useMenuProjeto();
  useMenuDaTela(() => (repo ? menuProjeto(repo, { semAbrir: true }) : []));

  // Pull ou push pedido pelo botão direito em outra tela: segue com a mesma pergunta dos botões.
  const feito = useRef(false);
  useEffect(() => {
    if (!fazer || !repo || feito.current) return;
    feito.current = true;
    // A rota deixa de pedir, para não repetir ao voltar.
    void ir({ tela: 'projeto', id, aba }).then(() => (fazer === 'pull' ? pull() : push()));
  });
  useEffect(() => { if (!fazer) feito.current = false; }, [fazer]);

  if (!repo) {
    return (
      <div className="pagina">
        <div className="painel vazio">{tx('Este repositório não está mais na lista.')}{' '}<Button onClick={() => ir({ tela: 'geral' })}>{tx('Voltar')}</Button></div>
      </div>
    );
  }

  const abrir = (destino: string) => void tentar(() => api.abrir(repo.id, destino));

  async function remoto(titulo: string, acao: () => Promise<string>) {
    setOcupado(titulo);
    const push = titulo === 'Push' ? { tipo: 'push' as const, projeto: repo!.nome } : null;
    if (push) encenar({ ...push, estado: 'indo' });
    try {
      setSaida({ titulo: tx('{0} concluído', titulo), texto: await acao() });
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
      titulo: tx('Fazer pull?'),
      texto: tx('Atualiza a branch {0} em {1}. Só avança se não houver commits divergentes (--ff-only).', repo!.branch, repo!.nome),
      confirmar: tx('Pull'),
    });
    if (!ok) return;
    // O pull também muda os arquivos da pasta.
    const risco = riscoDaIa(central.painel.sessoes, repo!.id);
    if (risco && !(await perguntar({ ...risco, confirmar: tx('Fazer mesmo assim') }))) return;
    await remoto(tx('Pull'), () => api.pull(repo!.id));
  }

  async function push() {
    await tentar(async () => {
      const plano = await api.planejarPush(repo!.id);
      const ok = await perguntar({
        titulo: tx('Fazer push?'),
        texto: tx('Enviar {0} commit(s) da branch {1} para {2}/{3}.{4}', plano.commits, plano.branch, plano.remoto, plano.destino, plano.criaUpstream ? tx(' A branch passará a acompanhar esse destino.') : ''),
        confirmar: tx('Push'),
      });
      if (ok) await remoto(tx('Push'), () => api.push(repo!.id, plano));
    });
  }

  const github = repo.pagina?.startsWith('https://github.com/');

  const ferramenta = central.painel.ferramentas.find((f) => f.instalada)?.ferramenta;
  const anteriores = central.anteriores.filter((x) => x.projeto === repo.id);
  const abas: { valor: Aba; nome: string }[] = [
    { valor: 'resumo', nome: tx('Resumo') },
    { valor: 'alteracoes', nome: tx('Alterações ({0})', repo.alteracoes) },
    { valor: 'commits', nome: tx('Commits ({0})', repo.commits.toLocaleString(local())) },
    { valor: 'tarefas', nome: tx('Tarefas ({0})', repo.tarefasAbertas) },
    { valor: 'notas', nome: tx('Notas ({0})', repo.notas) },
    { valor: 'documentos', nome: tx('Documentos ({0})', repo.documentos) },
    { valor: 'branches', nome: tx('Branches ({0})', repo.branches.length) },
    ...(github ? [{ valor: 'github' as Aba, nome: 'GitHub' }] : []),
  ];

  return (
    <div className={aba === 'commits' || aba === 'alteracoes' ? 'pagina cheia' : 'pagina'}>
      <div className="cabecalho projeto">
        <Button appearance="subtle" icon={<ArrowLeft20Regular />} aria-label={tx('Voltar para a Visão geral')} onClick={() => ir({ tela: 'geral' })} />
        <h1 className="corta" tabIndex={0} onContextMenu={(e) => abrirMenu(e, menuProjeto(repo, { semAbrir: true }))}>{repo.nome}</h1>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <button className="selo-branch" aria-label={tx('Branch: {0}', repo.branch ?? tx('HEAD solto'))} title={tx('Trocar de branch')}>
              <Badge appearance="outline" color="informative" icon={<ChevronDown16Regular />} iconPosition="after">{repo.branch ?? tx('HEAD solto')}</Badge>
            </button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              {git.ramos?.locais.filter((r) => r.nome !== repo.branch).slice(0, 12).map((r) => (
                <MenuItem key={r.nome} disabled={git.ocupado || !!git.ramos?.operacao || !!r.outraPasta} onClick={() => git.trocar(r.nome)}>{r.nome}</MenuItem>
              ))}
              <MenuDivider />
              <MenuItem disabled={!repo.commits || !!git.ramos?.operacao} onClick={() => git.abrir({ tipo: 'criar' })}>{tx('Nova branch…')}</MenuItem>
              <MenuItem onClick={() => void ir({ tela: 'projeto', id, aba: 'branches' })}>{tx('Ver todas as branches')}</MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
        <span style={{ flex: 1 }} />
        {ocupado && <Spinner size="tiny" aria-label={`${ocupado}…`} />}
        {repo.remoto && (
          <>
            <Button appearance="subtle" icon={<ArrowDownload20Regular />} aria-label={tx('Fetch')} title={tx('Fetch')} disabled={!!ocupado} onClick={() => void remoto(tx('Fetch'), () => api.fetch(repo.id))} />
            <Button appearance="subtle" icon={<ArrowDown20Regular />} aria-label={tx('Pull')} title={tx('Pull')} disabled={!!ocupado || !repo.branch} onClick={() => void pull()} />
            <Button appearance="subtle" icon={<ArrowUp20Regular />} aria-label={tx('Push')} title={tx('Push')} disabled={!!ocupado || !repo.branch || !repo.commits} onClick={() => void push()} />
          </>
        )}
        <span className="linha-flex" data-guia="sessoes">
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button appearance="primary" icon={<Bot20Regular />} aria-label={tx('IA')} title={tx('Sessões de IA')}>
              <span className="rotulo-botao">{tx('IA')}</span> <ChevronDown16Regular />
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => central.setNova({ projeto: repo.id })}>{tx('Nova sessão…')}</MenuItem>
              {ferramenta && <MenuItem onClick={() => void central.retomar(repo.id, repo.nome, ferramenta)}>{tx('Retomar a última conversa')}</MenuItem>}
              <MenuItem onClick={() => void tentar(() => api.copiarParaIa(repo.id), tx('Pedido copiado'))}>{tx('Copiar pedido para IA')}</MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
        <Button icon={<WindowConsole20Regular />} aria-label={tx('Terminal')} title={tx('Terminal dentro do app')} onClick={() => void central.abrirShell(repo.id, repo.nome)}>
          <span className="rotulo-botao">{tx('Terminal')}</span>
        </Button>
        </span>
        <Menu>
          <MenuTrigger disableButtonEnhancement>
            <Button icon={<Open20Regular />} aria-label={tx('Abrir em')} title={tx('Abrir em outro programa')}>
              <span className="rotulo-botao">{tx('Abrir em')}</span> <ChevronDown16Regular />
            </Button>
          </MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem icon={<Code20Regular />} onClick={() => abrir('editor')}>{tx('Editor')}</MenuItem>
              <MenuItem icon={<Folder20Regular />} onClick={() => abrir('arquivos')}>{tx('Pasta')}</MenuItem>
              <MenuItem icon={<BranchFork20Regular />} onClick={() => abrir('lazygit')}>lazygit</MenuItem>
              <MenuItem icon={<WindowConsole20Regular />} onClick={() => abrir('terminal')}>{tx('Terminal do sistema')}</MenuItem>
              {repo.pagina && <MenuItem icon={<Globe20Regular />} onClick={() => abrir('remoto')}>{tx('Site do remoto')}</MenuItem>}
            </MenuList>
          </MenuPopover>
        </Menu>
        <Menu>
          <MenuTrigger disableButtonEnhancement><Button appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label={tx('Mais ações')} /></MenuTrigger>
          <MenuPopover>
            <MenuList>
              <MenuItem onClick={() => void tentar(async () => { await api.marcar(repo.id, 'favorito', !repo.favorito); await atualizar(); })}>
                {repo.favorito ? tx('Tirar dos favoritos') : tx('Favoritar')}
              </MenuItem>
              <MenuItem onClick={() => void tentar(async () => { await api.marcar(repo.id, 'oculto', true); ir({ tela: 'geral' }); await atualizar(); }, tx('Oculto. Dá para mostrar de novo nas Configurações.'))}>
                {tx('Ocultar da lista')}
              </MenuItem>
            </MenuList>
          </MenuPopover>
        </Menu>
      </div>

      <div className="linha-flex selos">
        {repo.alteracoes > 0 && <Badge appearance="tint" color="warning">{tx('{0} alteração(ões) sem commit', repo.alteracoes)}</Badge>}
        {repo.semPush > 0 && <Badge appearance="tint" color="warning">{tx('{0} commit(s) sem push', repo.semPush)}</Badge>}
        {repo.atras > 0 && <Badge appearance="tint" color="informative">{tx('{0} atrás do remoto', repo.atras)}</Badge>}
        {!repo.remoto && <Badge appearance="tint" color="danger">{tx('Sem remoto')}</Badge>}
        <SelosIA projeto={repo.id} />
        {repo.notasProblema && <Badge appearance="tint" color="danger">{tx('Problema na ButureGitNotes')}</Badge>}
      </div>

      {anteriores.length > 0 && (
        <MessageBar layout="multiline">
          <MessageBarBody>{tx('Aberto quando o app foi fechado.')}</MessageBarBody>
          <MessageBarActions>
            {anteriores.map((x, i) => (
              <Button key={i} size="small" onClick={() => void central.reabrir(x, repo.nome)}>
                {x.sessao ? tx('Retomar "{0}"', x.titulo) : x.shell ? tx('Abrir o terminal') : tx('Retomar {0}', x.titulo)}
              </Button>
            ))}
            <Button size="small" appearance="subtle" onClick={() => central.dispensar(repo.id)}>{tx('Dispensar')}</Button>
          </MessageBarActions>
        </MessageBar>
      )}

      <FaixaOperacao repo={repo} git={git} />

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
      {aba === 'commits' && <Commits repo={repo} git={git} inicial={commit} revisar={revisar} ramo={ramo} />}
      {aba === 'tarefas' && <Itens key="tarefa" repo={repo} tipo="tarefa" abrir={arquivo} />}
      {aba === 'notas' && <Itens key="nota" repo={repo} tipo="nota" abrir={arquivo} />}
      {aba === 'documentos' && <Documentos key={repo.id} repo={repo} />}
      {aba === 'branches' && <Ramos repo={repo} git={git} />}
      {aba === 'github' && github && <GitHub repo={repo} />}

      {git.janelas}
      <HistoricoDoArquivo projeto={repo.id} irParaCommit={(c) => void ir({ tela: 'projeto', id, aba: 'commits', commit: c })} />

      <Dialog open={!!saida} onOpenChange={(_, d) => !d.open && setSaida(null)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{saida?.titulo}</DialogTitle>
            <DialogContent><pre className="saida">{saida?.texto}</pre></DialogContent>
            <DialogActions><Button appearance="primary" onClick={() => setSaida(null)}>{tx('Fechar')}</Button></DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
