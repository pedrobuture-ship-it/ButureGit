import { Fragment, useEffect, useMemo, useRef, useState, type DragEvent, type ReactElement, type ReactNode } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Menu, MenuDivider, MenuItem,
  MenuList, MenuPopover, MenuTrigger, Popover, PopoverSurface,
} from '@fluentui/react-components';
import {
  Add16Regular, Bot20Regular, PersonSquare20Regular, ChevronDown16Regular, ChevronRight16Regular, Home20Regular, Navigation20Regular,
  ArrowDown20Regular, ArrowUp20Regular, QuestionCircle20Regular, Search20Regular, Settings20Regular, Star20Regular, TaskListSquareLtr20Regular, WindowConsole20Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { ICONES, IconeProjeto } from '../icones';
import { ler, useCentral } from '../central';
import { useApp } from '../contexto';
import { AO_TROCAR, FRASES, reagir, sortear, useHumor, useMexendoNoTerminal, useReacoesDosProjetos, type Modo } from '../mascote';
import { Mascote, QuadroMascote } from './Mascote';
import { passosDaTela, passosDoTour } from '../guia/passos';
import { Respostas, TITULOS, type Assunto } from '../guia/Respostas';
import type { Estado } from '../lemure/animacao';
import { telas } from '../terminais';
import type { Repo, Rota } from '../tipos';
import { semAcento } from '../util';
import { tx, local } from '../i18n';


/** A mesma lista com um item trocado de lugar com o vizinho. */
function trocar(lista: string[], item: string, passo: -1 | 1): string[] {
  const nova = [...lista];
  const i = nova.indexOf(item);
  [nova[i], nova[i + passo]] = [nova[i + passo], nova[i]];
  return nova;
}

/** "Mover para cima" e "para baixo", desligados nas pontas. */
function ItensDeOrdem({ lista, item, salvar }: { lista: string[]; item: string; salvar: (nova: string[]) => void }) {
  const i = lista.indexOf(item);
  return (
    <>
      <MenuItem icon={<ArrowUp20Regular />} disabled={i <= 0} onClick={() => salvar(trocar(lista, item, -1))}>{tx('Mover para cima')}</MenuItem>
      <MenuItem icon={<ArrowDown20Regular />} disabled={i < 0 || i >= lista.length - 1} onClick={() => salvar(trocar(lista, item, 1))}>{tx('Mover para baixo')}</MenuItem>
    </>
  );
}

const BotaoDireito = ({ children, itens }: { children: ReactElement; itens: ReactNode }) => (
  <Menu openOnContext>
    <MenuTrigger disableButtonEnhancement>{children}</MenuTrigger>
    <MenuPopover><MenuList>{itens}</MenuList></MenuPopover>
  </Menu>
);

export function Lateral({ rota }: { rota: Rota }) {
  const { ir, panorama, tentar, atualizar, config, guiar, emTour } = useApp();
  const central = useCentral();
  const [recolhido, setRecolhido] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [todos, setTodos] = useState(() => ler('lateral-todos', false));
  /** Seções de projetos que a pessoa recolheu (só neste computador). */
  const [fechadas, setFechadas] = useState(() => ler<string[]>('lateral-fechadas', []));
  const [pedirNome, setPedirNome] = useState<{ grupo?: string; mover?: string } | null>(null);
  const [trocarIcone, setTrocarIcone] = useState<Repo | null>(null);
  // O `ref` decide quem está sendo arrastado.
  const arrastado = useRef<string | null>(null);

  const repos = useMemo(() => [...panorama.repos].sort((a, b) => a.nome.localeCompare(b.nome, local())), [panorama.repos]);
  const porId = (ids: string[]) => ids.map((id) => repos.find((r) => r.id === id)).filter((r): r is Repo => !!r);
  const { sessoes } = central.painel;
  const comTerminal = new Set(telas().map((t) => t.projeto));
  const situacao = (id: string) => {
    const vivas = sessoes.filter((s) => s.viva && s.projeto === id);
    if (vivas.some((s) => s.situacao === 'esperando')) return { classe: 'esperando', texto: tx('esperando você') };
    if (vivas.some((s) => s.situacao === 'trabalhando')) return { classe: 'trabalhando', texto: 'trabalhando' };
    if (vivas.length) return { classe: 'aberta', texto: tx('IA aberta') };
    if (comTerminal.has(id)) return { classe: 'aberta', texto: tx('terminal aberto') };
    return null;
  };

  const { icones, ordens, secoes: ordemSecoes, menu: ordemMenu } = central.lateral;
  /** Primeiro na ordem da pessoa; quem ela nunca moveu vem depois, por nome. */
  const naOrdem = (lista: Repo[], secao: string) => {
    const lugar = (r: Repo) => { const i = ordens[secao]?.indexOf(r.id) ?? -1; return i < 0 ? Infinity : i; };
    return [...lista].sort((a, b) => (lugar(a) === lugar(b) ? 0 : lugar(a) - lugar(b)));
  };
  const abertos = naOrdem(repos.filter((r) => situacao(r.id)), 'abertos');
  const favoritos = naOrdem(repos.filter((r) => r.favorito), 'favoritos');
  const todosNaOrdem = naOrdem(repos, 'todos');
  const recentes = porId(central.lateral.recentes).filter((r) => !abertos.includes(r) && !favoritos.includes(r)).slice(0, 5);
  const esperando = sessoes.filter((s) => s.situacao === 'esperando').length;
  const modo: Modo = config?.mascote ?? 'animado';
  const trabalhando = sessoes.some((s) => s.viva && s.situacao === 'trabalhando');
  const noTerminal = useMexendoNoTerminal();
  // Só vale com o terminal à vista e vivo: ao escondê-lo, o mouse não avisa que saiu.
  const mexendoEm = noTerminal && central.atual && !central.atual.saiu && central.cheio !== 'app' ? central.atual : null;
  // Quem já está no terminal que espera não precisa ser chamado para ele.
  const chamando = sessoes.some((s) => s.situacao === 'esperando' && !(mexendoEm && s.terminal !== null && s.terminal === mexendoEm.id));
  const { humor, vez, virar, cutucar, dancar, dancando } = useHumor(chamando ? 'esperando' : trabalhando ? 'trabalhando' : 'deBoas', modo, !!mexendoEm);
  const [quadroAberto, setQuadroAberto] = useState(() => ler('mascote-quadro', true));
  const abrirQuadro = (aberto: boolean) => {
    localStorage.setItem('mascote-quadro', JSON.stringify(aberto));
    setQuadroAberto(aberto);
  };
  // O balão dele: a resposta a uma pergunta do menu, ou o convite da primeira vez.
  const [balao, setBalao] = useState<Assunto | 'convite' | null>(() => (ler('guia-convite', false) ? null : 'convite'));
  const [alvoBalao, setAlvoBalao] = useState<HTMLButtonElement | null>(null);
  const [falando, setFalando] = useState(false);
  useEffect(() => localStorage.setItem('guia-convite', 'true'), []);
  useEffect(() => {
    setFalando(!!balao);
    const calar = window.setTimeout(() => setFalando(false), 1800);
    return () => window.clearTimeout(calar);
  }, [balao]);
  const caraDoBalao: Estado | undefined = balao === 'notas' ? 'caderno' : falando ? 'falando' : undefined;
  const exemplo = central.lateral.recentes.find((id) => repos.some((r) => r.id === id)) ?? repos[0]?.id ?? null;
  const fazerTour = () => {
    setBalao(null);
    guiar(passosDoTour(exemplo));
  };
  const [desde, setDesde] = useState<number | null>(null);
  useEffect(() => setDesde(trabalhando ? Date.now() : null), [trabalhando]);
  useReacoesDosProjetos(panorama.repos);

  // Trocar de tela, aba ou projeto muda a cara. Favorito e recente têm a sua.
  const veioDe = useRef(rota);
  useEffect(() => {
    const de = veioDe.current;
    veioDe.current = rota;
    if (de === rota) return;
    const projeto = rota.tela === 'projeto' && !(de.tela === 'projeto' && de.id === rota.id) ? repos.find((r) => r.id === rota.id) : undefined;
    // A lista de recentes ainda é a de antes desta visita.
    if (projeto?.favorito) reagir('favorito', true);
    else if (projeto && central.lateral.recentes.includes(projeto.id)) reagir('recente', true);
    else reagir(sortear(AO_TROCAR), true);
  }, [rota]); // eslint-disable-line react-hooks/exhaustive-deps

  const achados = filtro.trim() ? repos.filter((r) => semAcento(r.nome).includes(semAcento(filtro.trim()))) : null;

  const soltar = (grupo: string | null) => ({
    onDragOver: (e: DragEvent) => arrastado.current && e.preventDefault(),
    onDrop: (e: DragEvent) => {
      e.preventDefault();
      const projeto = arrastado.current;
      arrastado.current = null;
      if (projeto) void central.mudarLateral({ acao: 'mover', projeto, grupo });
    },
  });

  /** `irmaos` são os projetos da mesma lista, quando dá para mudar a ordem dela. */
  const projeto = (r: Repo, secao: string, irmaos?: Repo[], grupo: string | null = null) => {
    const s = situacao(r.id);
    const atualAqui = rota.tela === 'projeto' && rota.id === r.id;
    const temTerminal = comTerminal.has(r.id);
    const noGrupo = central.lateral.grupos.find((g) => g.projetos.includes(r.id));
    return (
      <Menu openOnContext key={`${secao}-${r.id}`}>
        <MenuTrigger disableButtonEnhancement>
          <button
            title={s ? `${r.nome}: ${s.texto}` : r.nome} aria-label={r.nome} aria-current={atualAqui ? 'page' : undefined}
            draggable
            onDragStart={(e) => {
              arrastado.current = r.id;
              e.dataTransfer.setData('application/x-buturegit-projeto', r.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragEnd={() => (arrastado.current = null)}
            onClick={() => void ir(central.rotaDe(r.id))}
          >
            {secao === 'favoritos' && !icones[r.id] ? <Star20Regular /> : <IconeProjeto nome={icones[r.id]} />}
            {!recolhido && <span>{r.nome}</span>}
            {s && <i className={`situacao ${s.classe}`} aria-hidden />}
          </button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList hasIcons>
            <MenuItem icon={<WindowConsole20Regular />} onClick={() => void central.abrirShell(r.id, r.nome)}>{tx('Abrir terminal')}</MenuItem>
            <MenuItem icon={<Bot20Regular />} onClick={() => central.setNova({ projeto: r.id })}>{tx('Nova sessão de IA…')}</MenuItem>
            {temTerminal && <MenuItem onClick={() => void central.fecharProjeto(r.id)}>{tx('Fechar os terminais')}</MenuItem>}
            <MenuDivider />
            <MenuItem onClick={() => void tentar(async () => { await api.marcar(r.id, 'favorito', !r.favorito); await atualizar(); })}>
              {r.favorito ? tx('Tirar dos favoritos') : tx('Favoritar')}
            </MenuItem>
            <MenuItem icon={<IconeProjeto nome={icones[r.id]} />} onClick={() => setTrocarIcone(r)}>{tx('Trocar o ícone…')}</MenuItem>
            {irmaos && (
              <ItensDeOrdem
                lista={irmaos.map((x) => x.id)} item={r.id}
                salvar={(projetos) => void central.mudarLateral({ acao: 'ordenarProjetos', secao, grupo, projetos })}
              />
            )}
            <Menu>
              <MenuTrigger disableButtonEnhancement><MenuItem>{tx('Mover para o grupo')}</MenuItem></MenuTrigger>
              <MenuPopover>
                <MenuList>
                  {central.lateral.grupos.map((g) => (
                    <MenuItem key={g.nome} disabled={g === noGrupo} onClick={() => void central.mudarLateral({ acao: 'mover', projeto: r.id, grupo: g.nome })}>{g.nome}</MenuItem>
                  ))}
                  <MenuItem onClick={() => setPedirNome({ mover: r.id })}>{tx('Novo grupo…')}</MenuItem>
                  {noGrupo && <MenuItem onClick={() => void central.mudarLateral({ acao: 'mover', projeto: r.id, grupo: null })}>{tx('Tirar do grupo')}</MenuItem>}
                </MenuList>
              </MenuPopover>
            </Menu>
            <MenuItem onClick={() => void tentar(async () => { await api.marcar(r.id, 'oculto', true); await atualizar(); }, tx('Oculto. Dá para mostrar de novo nas Configurações.'))}>
              {tx('Ocultar da lista')}
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    );
  };

  const alternar = (chave: string) => {
    const nova = fechadas.includes(chave) ? fechadas.filter((s) => s !== chave) : [...fechadas, chave];
    localStorage.setItem('lateral-fechadas', JSON.stringify(nova));
    setFechadas(nova);
  };

  const secao = (nome: string, itens: Repo[], chave: string, ordenavel = true) =>
    itens.length > 0 && (
      <div role="group" aria-label={nome}>
        {!recolhido && (
          <BotaoDireito itens={moverSecao(chave)}>
            <button className="rotulo" aria-expanded={!fechadas.includes(chave)} onClick={() => alternar(chave)}>
              <span>{nome}</span>
              {fechadas.includes(chave) && <small>{itens.length}</small>}
              {fechadas.includes(chave) ? <ChevronRight16Regular /> : <ChevronDown16Regular />}
            </button>
          </BotaoDireito>
        )}
        {/* No menu estreito não há título para reabrir: os ícones ficam. */}
        {(recolhido || !fechadas.includes(chave)) && itens.map((r) => projeto(r, chave, ordenavel ? itens : undefined))}
      </div>
    );

  const visiveis = ordemSecoes.filter((s) => (s === 'abertos' ? abertos.length : s === 'favoritos' ? favoritos.length : s === 'recentes' ? recentes.length : true));
  const moverSecao = (chave: string) => (
    <ItensDeOrdem lista={visiveis} item={chave} salvar={(secoes) => void central.mudarLateral({ acao: 'ordenarSecoes', secoes })} />
  );
  const nomesDosGrupos = central.lateral.grupos.map((g) => g.nome);

  const item = (nome: string, icone: ReactNode, tela: 'geral' | 'tarefas' | 'busca' | 'config' | 'sessoes', extra?: { rotulo?: string; fim?: ReactNode }) => {
    const botao = (
      <button key={tela} data-guia={tela === 'config' ? 'config' : undefined} title={nome} aria-label={extra?.rotulo ?? nome} aria-current={rota.tela === tela ? 'page' : undefined} onClick={() => void ir({ tela })}>
        {icone}
        {!recolhido && <span>{nome}</span>}
        {extra?.fim}
      </button>
    );
    if (tela === 'config') return botao;
    return (
      <BotaoDireito key={tela} itens={<ItensDeOrdem lista={ordemMenu} item={tela} salvar={(menu) => void central.mudarLateral({ acao: 'ordenarMenu', menu })} />}>
        {botao}
      </BotaoDireito>
    );
  };
  const telasDoMenu: Record<string, ReactNode> = {
    geral: item(tx('Visão geral'), <Home20Regular />, 'geral'),
    tarefas: item(tx('Tarefas'), <TaskListSquareLtr20Regular />, 'tarefas'),
    busca: item(tx('Busca'), <Search20Regular />, 'busca'),
    sessoes: item(tx('Sessões'), <Bot20Regular />, 'sessoes', {
      rotulo: esperando ? tx('Sessões, {0} esperando você', esperando) : tx('Sessões'),
      fim: esperando > 0 && <b className="contador">{esperando}</b>,
    }),
  };

  const secoes: Record<string, ReactNode> = {
    abertos: secao(tx('Abertos agora'), abertos, 'abertos'),
    favoritos: secao(tx('Favoritos'), favoritos, 'favoritos'),
    // Esta segue o uso: não tem ordem própria.
    recentes: !recolhido && secao(tx('Recentes'), recentes, 'recentes', false),
    grupos: !recolhido && (
      <>
        <BotaoDireito itens={moverSecao('grupos')}>
          <div className="rotulo linha">
            <span>{tx('Grupos')}</span>
            <Button size="small" appearance="subtle" icon={<Add16Regular />} aria-label={tx('Novo grupo')} title={tx('Novo grupo')} onClick={() => setPedirNome({})} />
          </div>
        </BotaoDireito>
        {central.lateral.grupos.length === 0 && <div className="dica-lateral">{tx('Crie um grupo e arraste projetos para ele.')}</div>}
        {central.lateral.grupos.map((g) => (
          <div key={g.nome} role="group" aria-label={tx('Grupo {0}', g.nome)}>
            <Menu openOnContext>
              <MenuTrigger disableButtonEnhancement>
                <button
                  className="cabeca-grupo" aria-expanded={!g.recolhido} {...soltar(g.nome)}
                  onClick={() => void central.mudarLateral({ acao: 'recolher', grupo: g.nome, recolhido: !g.recolhido })}
                >
                  {g.recolhido ? <ChevronRight16Regular /> : <ChevronDown16Regular />}
                  <span>{g.nome}</span>
                  <small>{porId(g.projetos).length}</small>
                </button>
              </MenuTrigger>
              <MenuPopover>
                <MenuList hasIcons>
                  <ItensDeOrdem lista={nomesDosGrupos} item={g.nome} salvar={(grupos) => void central.mudarLateral({ acao: 'ordenarGrupos', grupos })} />
                  <MenuItem onClick={() => setPedirNome({ grupo: g.nome })}>{tx('Renomear…')}</MenuItem>
                  <MenuItem onClick={() => void central.mudarLateral({ acao: 'excluirGrupo', grupo: g.nome })}>{tx('Excluir o grupo (os projetos ficam)')}</MenuItem>
                </MenuList>
              </MenuPopover>
            </Menu>
            {!g.recolhido && <div className="do-grupo">{porId(g.projetos).map((r, _, lista) => projeto(r, `g-${g.nome}`, lista, g.nome))}</div>}
          </div>
        ))}
      </>
    ),
    todos: !recolhido && (
      <div role="group" aria-label={tx('Todos os projetos')}>
        <BotaoDireito itens={moverSecao('todos')}>
          <button
            className="cabeca-grupo" aria-expanded={todos} {...soltar(null)}
            onClick={() => { localStorage.setItem('lateral-todos', JSON.stringify(!todos)); setTodos(!todos); }}
          >
            {todos ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
            <span>{tx('Todos os projetos')}</span>
            <small>{repos.length}</small>
          </button>
        </BotaoDireito>
        {todos && todosNaOrdem.map((r) => projeto(r, 'todos', todosNaOrdem))}
      </div>
    ),
  };

  const codandoEm = mexendoEm?.projeto ?? sessoes.find((s) => s.viva && s.situacao === 'trabalhando')?.projeto;
  const noProjeto = repos.find((r) => r.id === codandoEm)?.nome;
  const fala = humor === 'trabalhando' && noProjeto ? tx('{0} em {1}', FRASES[humor], noProjeto) : FRASES[humor];
  const butu = (rosto: boolean) => (
    <Menu openOnContext>
      <MenuTrigger disableButtonEnhancement>
        <button
          ref={setAlvoBalao} className="butu" title={esperando ? tx('Ir para a sessão que espera você') : tx('Clique nele; botão direito para o menu')}
          aria-label={tx('Mascote: {0}', FRASES[humor])}
          style={emTour ? { visibility: 'hidden' } : undefined}
          onClick={() => {
            const s = sessoes.find((x) => x.situacao === 'esperando');
            if (!s) return cutucar();
            void (s.conectavel || s.terminal !== null ? central.conectar(s) : ir({ tela: 'sessoes' }));
          }}
        >
          <Mascote humor={humor} vez={vez} virar={virar} modo={modo} desde={desde} rosto={rosto} estado={caraDoBalao} tamanho={rosto ? (recolhido ? 40 : 48) : 128} />
        </button>
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {(Object.keys(TITULOS) as Assunto[]).map((a) => <MenuItem key={a} onClick={() => setBalao(a)}>{TITULOS[a]}</MenuItem>)}
          <MenuDivider />
          <MenuItem onClick={() => { setBalao(null); guiar(passosDaTela(rota)); }}>{tx('Explicar esta tela')}</MenuItem>
          <MenuItem onClick={fazerTour}>{tx('Fazer o tour')}</MenuItem>
          <MenuItem onClick={dancar}>{dancando ? tx('Parar de dançar') : tx('Dançar')}</MenuItem>
          <MenuItem onClick={() => void ir({ tela: 'ajuda' })}>{tx('Ajuda')}</MenuItem>
        </MenuList>
      </MenuPopover>
    </Menu>
  );

  return (
    <nav className={recolhido ? 'menu recolhido' : 'menu'} aria-label={tx('Principal')}>
      <div className="cabeca" data-tauri-drag-region>
        {!quadroAberto && butu(true)}
        {!recolhido && (
          <div className="quem">
            <strong>ButureGit</strong>
            {!quadroAberto && <small>{fala}</small>}
          </div>
        )}
        {!recolhido && !quadroAberto && (
          <button className="sanduiche" aria-label={tx('Abrir o quadro do mascote')} title={tx('Abrir o quadro do mascote')} onClick={() => abrirQuadro(true)}>
            <PersonSquare20Regular />
          </button>
        )}
        <button className="sanduiche" aria-label={tx('Recolher ou expandir o menu')} onClick={() => setRecolhido(!recolhido)}><Navigation20Regular /></button>
      </div>
      {quadroAberto && <QuadroMascote solto={recolhido} fala={fala} onFechar={() => abrirQuadro(false)}>{butu(false)}</QuadroMascote>}
      <Popover
        open={!!balao && !!alvoBalao && !emTour} trapFocus={balao !== 'convite'}
        onOpenChange={(_, d) => !d.open && setBalao(null)}
        positioning={{ target: alvoBalao, position: 'after', align: 'top' }}
      >
        <PopoverSurface className="balao-mascote" aria-label={tx('Balão do mascote')}>
          {balao === 'convite' ? (
            <>
              <p>{tx('Oi! Quer que eu te mostre a casa?')}</p>
              <div className="linha-flex">
                <Button size="small" appearance="primary" onClick={fazerTour}>{tx('Fazer o tour')}</Button>
                <Button size="small" onClick={() => setBalao(null)}>{tx('Agora não')}</Button>
              </div>
            </>
          ) : balao && (
            <>
              <h3>{TITULOS[balao]}</h3>
              <Respostas key={balao} assunto={balao} fechar={() => setBalao(null)} />
              <Button size="small" appearance="subtle" onClick={() => setBalao(null)}>{tx('Fechar')}</Button>
            </>
          )}
        </PopoverSurface>
      </Popover>
      {ordemMenu.map((m) => telasDoMenu[m])}
      {!recolhido && (
        <Input
          className="filtro-lateral" contentBefore={<Search20Regular />} placeholder={tx('Filtrar projetos')} aria-label={tx('Filtrar projetos')}
          value={filtro} onChange={(_, d) => setFiltro(d.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setFiltro('');
            if (e.key === 'Enter' && achados?.[0]) {
              void ir(central.rotaDe(achados[0].id));
              setFiltro('');
            }
          }}
        />
      )}
      <div className="projetos" data-guia="lateral">
        {achados ? (
          <>
            {achados.map((r) => projeto(r, 'achados'))}
            {achados.length === 0 && <div className="rotulo">{tx('Nenhum projeto com esse nome.')}</div>}
          </>
        ) : (
          <>
            {ordemSecoes.map((s) => <Fragment key={s}>{secoes[s]}</Fragment>)}
            {central.lateral.aviso && !recolhido && <div className="dica-lateral">{central.lateral.aviso}</div>}
          </>
        )}
      </div>
      <button title={tx('Ajuda')} aria-label={tx('Ajuda')} aria-current={rota.tela === 'ajuda' ? 'page' : undefined} onClick={() => void ir({ tela: 'ajuda' })}>
        <QuestionCircle20Regular />
        {!recolhido && <span>{tx('Ajuda')}</span>}
      </button>
      {item(tx('Configurações'), <Settings20Regular />, 'config')}
      {trocarIcone && (
        <EscolherIcone
          repo={trocarIcone} atual={icones[trocarIcone.id]} fechar={() => setTrocarIcone(null)}
          escolher={async (icone) => { if (await central.mudarLateral({ acao: 'icone', projeto: trocarIcone.id, icone })) setTrocarIcone(null); }}
        />
      )}
      {pedirNome && (
        <NomeDoGrupo
          atual={pedirNome.grupo ?? ''}
          fechar={() => setPedirNome(null)}
          salvar={async (nome) => {
            const { grupo, mover } = pedirNome;
            const ok = await central.mudarLateral(grupo ? { acao: 'renomearGrupo', grupo, nome } : { acao: 'criarGrupo', nome });
            if (ok && mover) await central.mudarLateral({ acao: 'mover', projeto: mover, grupo: nome.trim() });
            if (ok) setPedirNome(null);
          }}
        />
      )}
    </nav>
  );
}

function NomeDoGrupo({ atual, salvar, fechar }: { atual: string; salvar: (nome: string) => Promise<void>; fechar: () => void }) {
  const [nome, setNome] = useState(atual);
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && fechar()}>
      <DialogSurface>
        <form onSubmit={(e) => { e.preventDefault(); void salvar(nome); }}>
          <DialogBody>
            <DialogTitle>{atual ? tx('Renomear grupo') : tx('Novo grupo')}</DialogTitle>
            <DialogContent>
              <Field label={tx('Nome do grupo')}>
                <Input autoFocus maxLength={40} value={nome} onChange={(_, d) => setNome(d.value)} />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button onClick={fechar}>{tx('Cancelar')}</Button>
              <Button appearance="primary" type="submit" disabled={!nome.trim()}>{tx('Salvar')}</Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}

function EscolherIcone({ repo, atual, escolher, fechar }: { repo: Repo; atual?: string; escolher: (icone: string | null) => Promise<void>; fechar: () => void }) {
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && fechar()}>
      <DialogSurface style={{ maxWidth: 440 }}>
        <DialogBody>
          <DialogTitle>{tx('Ícone de {0}', repo.nome)}</DialogTitle>
          <DialogContent>
            <div className="grade-icones" role="group" aria-label={tx('Ícones')}>
              {Object.entries(ICONES).map(([chave, { nome, Icone }]) => (
                <button key={chave} title={nome} aria-label={nome} aria-pressed={chave === atual} onClick={() => void escolher(chave)}><Icone /></button>
              ))}
            </div>
          </DialogContent>
          <DialogActions>
            {atual && <Button onClick={() => void escolher(null)}>{tx('Voltar ao padrão')}</Button>}
            <Button onClick={fechar}>{tx('Cancelar')}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
