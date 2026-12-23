import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Menu, MenuDivider, MenuItem,
  MenuList, MenuPopover, MenuTrigger,
} from '@fluentui/react-components';
import {
  Add16Regular, Bot20Regular, ChevronDown16Regular, ChevronRight16Regular, Folder20Regular, Home20Regular, Navigation20Regular,
  Search20Regular, Settings20Regular, Star20Regular, TaskListSquareLtr20Regular, WindowConsole20Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { ler, useCentral } from '../central';
import { useApp } from '../contexto';
import { AO_TROCAR, FRASES, reagir, sortear, useHumor, useReacoesDosProjetos, type Modo } from '../mascote';
import { Mascote } from './Mascote';
import { telas } from '../terminais';
import type { Repo, Rota } from '../tipos';

const semAcento = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function Lateral({ rota }: { rota: Rota }) {
  const { ir, panorama, tentar, atualizar, config } = useApp();
  const central = useCentral();
  const [recolhido, setRecolhido] = useState(false);
  const [filtro, setFiltro] = useState('');
  const [todos, setTodos] = useState(() => ler('lateral-todos', false));
  const [pedirNome, setPedirNome] = useState<{ grupo?: string; mover?: string } | null>(null);
  // O `ref` decide quem está sendo arrastado.
  const arrastado = useRef<string | null>(null);

  const repos = useMemo(() => [...panorama.repos].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')), [panorama.repos]);
  const porId = (ids: string[]) => ids.map((id) => repos.find((r) => r.id === id)).filter((r): r is Repo => !!r);
  const { sessoes } = central.painel;
  const comTerminal = new Set(telas().map((t) => t.projeto));
  const situacao = (id: string) => {
    const vivas = sessoes.filter((s) => s.viva && s.projeto === id);
    if (vivas.some((s) => s.situacao === 'esperando')) return { classe: 'esperando', texto: 'esperando você' };
    if (vivas.some((s) => s.situacao === 'trabalhando')) return { classe: 'trabalhando', texto: 'trabalhando' };
    if (vivas.length) return { classe: 'aberta', texto: 'IA aberta' };
    if (comTerminal.has(id)) return { classe: 'aberta', texto: 'terminal aberto' };
    return null;
  };

  const abertos = repos.filter((r) => situacao(r.id));
  const favoritos = repos.filter((r) => r.favorito);
  const recentes = porId(central.lateral.recentes).filter((r) => !abertos.includes(r) && !favoritos.includes(r)).slice(0, 5);
  const esperando = sessoes.filter((s) => s.situacao === 'esperando').length;
  const modo: Modo = config?.mascote ?? 'animado';
  const trabalhando = sessoes.some((s) => s.viva && s.situacao === 'trabalhando');
  const { humor, vez, virar, cutucar } = useHumor(esperando ? 'esperando' : trabalhando ? 'trabalhando' : 'deBoas', modo);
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

  const projeto = (r: Repo, secao: string) => {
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
            {secao === 'favoritos' ? <Star20Regular /> : <Folder20Regular />}
            {!recolhido && <span>{r.nome}</span>}
            {s && <i className={`situacao ${s.classe}`} aria-hidden />}
          </button>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem icon={<WindowConsole20Regular />} onClick={() => void central.abrirShell(r.id, r.nome)}>Abrir terminal</MenuItem>
            <MenuItem icon={<Bot20Regular />} onClick={() => central.setNova({ projeto: r.id })}>Nova sessão de IA…</MenuItem>
            {temTerminal && <MenuItem onClick={() => void central.fecharProjeto(r.id)}>Fechar os terminais</MenuItem>}
            <MenuDivider />
            <MenuItem onClick={() => void tentar(async () => { await api.marcar(r.id, 'favorito', !r.favorito); await atualizar(); })}>
              {r.favorito ? 'Tirar dos favoritos' : 'Favoritar'}
            </MenuItem>
            <Menu>
              <MenuTrigger disableButtonEnhancement><MenuItem>Mover para o grupo</MenuItem></MenuTrigger>
              <MenuPopover>
                <MenuList>
                  {central.lateral.grupos.map((g) => (
                    <MenuItem key={g.nome} disabled={g === noGrupo} onClick={() => void central.mudarLateral({ acao: 'mover', projeto: r.id, grupo: g.nome })}>{g.nome}</MenuItem>
                  ))}
                  <MenuItem onClick={() => setPedirNome({ mover: r.id })}>Novo grupo…</MenuItem>
                  {noGrupo && <MenuItem onClick={() => void central.mudarLateral({ acao: 'mover', projeto: r.id, grupo: null })}>Tirar do grupo</MenuItem>}
                </MenuList>
              </MenuPopover>
            </Menu>
            <MenuItem onClick={() => void tentar(async () => { await api.marcar(r.id, 'oculto', true); await atualizar(); }, 'Oculto. Dá para mostrar de novo nas Configurações.')}>
              Ocultar da lista
            </MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    );
  };

  const secao = (nome: string, itens: Repo[], chave: string) =>
    itens.length > 0 && (
      <div role="group" aria-label={nome}>
        {!recolhido && <div className="rotulo">{nome}</div>}
        {itens.map((r) => projeto(r, chave))}
      </div>
    );

  const item = (nome: string, icone: ReactNode, tela: 'geral' | 'tarefas' | 'busca' | 'config') => (
    <button title={nome} aria-label={nome} aria-current={rota.tela === tela ? 'page' : undefined} onClick={() => void ir({ tela })}>
      {icone}
      {!recolhido && <span>{nome}</span>}
    </button>
  );

  return (
    <nav className={recolhido ? 'menu recolhido' : 'menu'} aria-label="Principal">
      <div className="cabeca" data-tauri-drag-region>
        <button
          className="butu" title={esperando ? 'Ir para a sessão que espera você' : 'Oi!'} aria-label={`Mascote: ${FRASES[humor]}`}
          onClick={() => {
            const s = sessoes.find((x) => x.situacao === 'esperando');
            if (!s) return cutucar();
            void (s.conectavel || s.terminal !== null ? central.conectar(s) : ir({ tela: 'sessoes' }));
          }}
        >
          <Mascote humor={humor} vez={vez} virar={virar} modo={modo} tamanho={recolhido ? 36 : 64} />
        </button>
        {!recolhido && (
          <div className="quem">
            <strong>ButureGit</strong>
            <small>{FRASES[humor]}</small>
          </div>
        )}
        <button className="sanduiche" aria-label="Recolher ou expandir o menu" onClick={() => setRecolhido(!recolhido)}><Navigation20Regular /></button>
      </div>
      {item('Visão geral', <Home20Regular />, 'geral')}
      {item('Tarefas', <TaskListSquareLtr20Regular />, 'tarefas')}
      {item('Busca', <Search20Regular />, 'busca')}
      <button title="Sessões de IA" aria-label={esperando ? `Sessões, ${esperando} esperando você` : 'Sessões'} aria-current={rota.tela === 'sessoes' ? 'page' : undefined} onClick={() => void ir({ tela: 'sessoes' })}>
        <Bot20Regular />
        {!recolhido && <span>Sessões</span>}
        {esperando > 0 && <b className="contador">{esperando}</b>}
      </button>
      {!recolhido && (
        <Input
          className="filtro-lateral" contentBefore={<Search20Regular />} placeholder="Filtrar projetos" aria-label="Filtrar projetos"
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
      <div className="projetos">
        {achados ? (
          <>
            {achados.map((r) => projeto(r, 'achados'))}
            {achados.length === 0 && <div className="rotulo">Nenhum projeto com esse nome.</div>}
          </>
        ) : (
          <>
            {secao('Abertos agora', abertos, 'abertos')}
            {secao('Favoritos', favoritos, 'favoritos')}
            {!recolhido && secao('Recentes', recentes, 'recentes')}
            {!recolhido && (
              <>
                <div className="rotulo linha">
                  <span>Grupos</span>
                  <Button size="small" appearance="subtle" icon={<Add16Regular />} aria-label="Novo grupo" title="Novo grupo" onClick={() => setPedirNome({})} />
                </div>
                {central.lateral.grupos.length === 0 && <div className="dica-lateral">Crie um grupo e arraste projetos para ele.</div>}
                {central.lateral.grupos.map((g) => (
                  <div key={g.nome} role="group" aria-label={`Grupo ${g.nome}`}>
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
                        <MenuList>
                          <MenuItem onClick={() => setPedirNome({ grupo: g.nome })}>Renomear…</MenuItem>
                          <MenuItem onClick={() => void central.mudarLateral({ acao: 'excluirGrupo', grupo: g.nome })}>Excluir o grupo (os projetos ficam)</MenuItem>
                        </MenuList>
                      </MenuPopover>
                    </Menu>
                    {!g.recolhido && <div className="do-grupo">{porId(g.projetos).map((r) => projeto(r, `g-${g.nome}`))}</div>}
                  </div>
                ))}
              </>
            )}
            {!recolhido && (
              <div role="group" aria-label="Todos os projetos">
                <button
                  className="cabeca-grupo" aria-expanded={todos} {...soltar(null)}
                  onClick={() => { localStorage.setItem('lateral-todos', JSON.stringify(!todos)); setTodos(!todos); }}
                >
                  {todos ? <ChevronDown16Regular /> : <ChevronRight16Regular />}
                  <span>Todos os projetos</span>
                  <small>{repos.length}</small>
                </button>
                {todos && repos.map((r) => projeto(r, 'todos'))}
              </div>
            )}
            {central.lateral.aviso && !recolhido && <div className="dica-lateral">{central.lateral.aviso}</div>}
          </>
        )}
      </div>
      {item('Configurações', <Settings20Regular />, 'config')}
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
            <DialogTitle>{atual ? 'Renomear grupo' : 'Novo grupo'}</DialogTitle>
            <DialogContent>
              <Field label="Nome do grupo">
                <Input autoFocus maxLength={40} value={nome} onChange={(_, d) => setNome(d.value)} />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button onClick={fechar}>Cancelar</Button>
              <Button appearance="primary" type="submit" disabled={!nome.trim()}>Salvar</Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
