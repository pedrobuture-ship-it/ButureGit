/** Estado da Central de IA: sessões detectadas, terminais abertos e a barra lateral. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from './api';
import type { Contexto } from './contexto';
import {
  assinar, atalhoMostrar, criarTela, escreverSemEnviar, fecharTela, ocupadas, tela, telas, versaoAtual, type Ligar, type Tela,
} from './terminais';
import type { Antiga, AcaoLateral, Ferramenta, Lateral, Painel, Rota, Sessao } from './tipos';
import { tocar } from './sons';
import { tx } from './i18n';

export type Cheio = 'nada' | 'app' | 'terminal';
export type Posicao = 'direita' | 'baixo';
export interface FiltrosSessoes {
  situacao: 'todas' | 'esperando' | 'trabalhando';
  busca: string;
  projeto: string;
  ferramenta: Ferramenta | '';
}
export const SEM_FILTROS: FiltrosSessoes = { situacao: 'todas', busca: '', projeto: '', ferramenta: '' };
interface Divisao {
  cheio: Cheio;
  proporcao: number;
}
export interface Arrasto {
  projeto: string;
  arquivo: string;
  titulo: string;
  /** Arquivos da aba Documentos, no lugar de uma tarefa. */
  documentos?: string[];
}
/** Um terminal que estava aberto quando o app foi fechado. */
export interface Anterior {
  projeto: string;
  titulo: string;
  shell: boolean;
  sessao: string | null;
  ferramenta: Ferramenta | null;
}

const VAZIO: Painel = { sessoes: [], apps: [], ferramentas: [], aviso: null };
const SEM_LATERAL: Lateral = {
  grupos: [], recentes: [], conversas: [], icones: {}, ordens: {}, secoes: ['abertos', 'favoritos', 'recentes', 'grupos', 'todos'],
  menu: ['geral', 'tarefas', 'busca', 'sessoes'], fixados: [], ferramentas: {}, aviso: null,
};

export function ler<T>(chave: string, padrao: T): T {
  try {
    const texto = localStorage.getItem(chave);
    return texto ? (JSON.parse(texto) as T) : padrao;
  } catch {
    return padrao;
  }
}
export const guardar = (chave: string, valor: unknown) => localStorage.setItem(chave, JSON.stringify(valor));
/** Só redesenha quando algo mudou. */
const seMudou = <T,>(novo: T) => (antigo: T) => (JSON.stringify(antigo) === JSON.stringify(novo) ? antigo : novo);
const identidade = (a: Anterior) => `${a.projeto}|${a.sessao ?? (a.shell ? 'shell' : a.titulo)}`;

export function useCriarCentral({ rota, ir, contexto }: {
  rota: Rota;
  ir: (r: Rota) => Promise<boolean>;
  contexto: Pick<Contexto, 'perguntar' | 'tentar' | 'avisar' | 'atualizar'> & { avisarSistema: boolean; repos: { id: string; nome: string }[] };
}) {
  const { perguntar, tentar, avisar, atualizar, avisarSistema, repos } = contexto;
  const [painel, setPainel] = useState<Painel>(VAZIO);
  const [lateral, setLateral] = useState<Lateral>(SEM_LATERAL);
  const [ativas, setAtivas] = useState<Record<string, number>>({});
  const [divisoes, setDivisoes] = useState<Record<string, Divisao>>({});
  const [posicao, setPosicao] = useState<Posicao>(() => ler<Posicao>('posicao', 'direita'));
  const [fixado, setFixado] = useState<number | null>(null);
  const [olhando, setOlhando] = useState<{ ref: number; onde: string } | null>(null);
  const [escolhida, setEscolhida] = useState<number | null>(null);
  const [trazendo, setTrazendo] = useState<Sessao | null>(null);
  const [nova, setNova] = useState<{ projeto?: string; tarefa?: string; ferramenta?: Ferramenta } | null>(null);
  // Ficam aqui para durar enquanto o app estiver aberto, mesmo saindo da tela.
  const [filtrosSessoes, setFiltrosSessoes] = useState<FiltrosSessoes>(SEM_FILTROS);
  const rotas = useRef<Record<string, Rota>>({});
  // O `ref` decide; o estado só desenha o aviso de "solte aqui".
  const arrastoRef = useRef<Arrasto | null>(null);
  const [arrasto, desenharArrasto] = useState<Arrasto | null>(null);
  const setArrasto = useCallback((a: Arrasto | null) => {
    arrastoRef.current = a;
    desenharArrasto(a);
  }, []);
  useSyncExternalStore(assinar, versaoAtual);

  // ---- o que aparece no painel ----

  const onde = rota.tela === 'projeto' ? rota.id : rota.tela;
  const doProjeto = (p: string) => telas().filter((t) => (t.projeto ?? '') === p);
  const presa = fixado === null ? undefined : tela(fixado);
  const vendo = olhando?.onde === onde ? tela(olhando.ref) : undefined;
  let grupo: Tela[] = [];
  let atual: Tela | undefined;
  if (presa) {
    grupo = [presa, ...(rota.tela === 'projeto' ? doProjeto(rota.id).filter((t) => t !== presa) : [])];
    if (vendo && !grupo.includes(vendo)) grupo.push(vendo);
    atual = vendo ?? presa;
  } else if (rota.tela === 'projeto') {
    grupo = doProjeto(rota.id);
    atual = grupo.find((t) => t.ref === ativas[rota.id]) ?? grupo[grupo.length - 1];
  } else if (rota.tela === 'sessoes') {
    atual = escolhida === null ? undefined : tela(escolhida);
    grupo = atual ? doProjeto(atual.projeto ?? '') : [];
  }
  const chave = atual?.projeto ?? '';
  const divisao = divisoes[chave] ?? { cheio: 'nada' as Cheio, proporcao: ler('proporcao', 0.5) };
  const { cheio, proporcao } = divisao;

  const mudarDivisao = useCallback((projeto: string, muda: (d: Divisao) => Partial<Divisao>) => {
    setDivisoes((todas) => {
      const antes = todas[projeto] ?? { cheio: 'nada' as Cheio, proporcao: ler('proporcao', 0.5) };
      return { ...todas, [projeto]: { ...antes, ...muda(antes) } };
    });
  }, []);
  const setCheio = useCallback((c: Cheio) => mudarDivisao(chave, () => ({ cheio: c })), [mudarDivisao, chave]);
  const setProporcao = useCallback((valor: number | ((antes: number) => number)) => {
    mudarDivisao(chave, (d) => {
      const nova = Math.min(0.75, Math.max(0.25, typeof valor === 'function' ? valor(d.proporcao) : valor));
      guardar('proporcao', nova);
      return { proporcao: nova };
    });
  }, [mudarDivisao, chave]);
  const trocarPosicao = useCallback(() => {
    setPosicao((p) => {
      const nova = p === 'direita' ? 'baixo' : 'direita';
      guardar('posicao', nova);
      return nova;
    });
  }, []);

  // ---- detecção ----

  const atualizarPainel = useCallback(async () => {
    const p = await api.painelSessoes().catch(() => null);
    if (p?.sessoes) setPainel(seMudou(p));
    const l = await api.lateral().catch(() => null);
    if (l?.grupos) setLateral(seMudou(l));
  }, []);

  useEffect(() => {
    let parou = false;
    let relogio = 0;
    const ciclo = async () => {
      await atualizarPainel();
      if (!parou) relogio = window.setTimeout(ciclo, document.visibilityState === 'visible' ? 3000 : 9000);
    };
    void ciclo();
    return () => {
      parou = true;
      window.clearTimeout(relogio);
    };
  }, [atualizarPainel, repos.length]);

  const mudarLateral = useCallback(async (acao: AcaoLateral) => {
    let ok = false;
    await tentar(async () => {
      const l = await api.mudarLateral(acao);
      if (l?.grupos) setLateral(l);
      ok = true;
    });
    return ok;
  }, [tentar]);

  // Cada projeto lembra a última tela, e entra nos recentes.
  const visitado = rota.tela === 'projeto' ? rota.id : null;
  useEffect(() => {
    if (rota.tela === 'projeto') rotas.current[rota.id] = { tela: 'projeto', id: rota.id, aba: rota.aba };
  }, [rota]);
  useEffect(() => {
    if (!visitado) return;
    // Falhar aqui não é motivo para incomodar.
    void api.mudarLateral({ acao: 'visitar', projeto: visitado }).then((l) => l?.grupos && setLateral(l), () => {});
  }, [visitado, repos.length]);
  const rotaDe = useCallback((id: string): Rota => rotas.current[id] ?? { tela: 'projeto', id, aba: 'resumo' }, []);

  // O terminal que está na frente da pessoa agora, se houver.
  const naTela = useRef<number | null>(null);
  naTela.current = atual && cheio !== 'app' ? atual.id : null;

  // Avisa quando uma sessão passa a esperar a pessoa.
  const antes = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (painel === VAZIO) return;
    if (antes.current) {
      for (const s of painel.sessoes) {
        const olho = document.hasFocus() && s.terminal !== null && s.terminal === naTela.current;
        if (s.situacao === 'esperando' && antes.current.get(s.chave) !== 'esperando' && !olho) {
          const nome = s.nome ?? s.ferramentaNome;
          tocar('chamado');
          avisar(tx('{0} está esperando você', nome), 'info');
          if (avisarSistema && !document.hasFocus()) void api.avisarSistema(tx('Uma sessão de IA espera você'), nome).catch(() => {});
        }
      }
    }
    antes.current = new Map(painel.sessoes.map((s) => [s.chave, s.situacao]));
  }, [painel, avisar, avisarSistema]);

  // ---- abrir e fechar ----

  const mostrar = useCallback(async (t: Tela) => {
    const projeto = t.projeto ?? '';
    let destino = onde;
    // Em "Sessões" a conversa abre ao lado da lista, sem sair dali.
    if (rota.tela !== 'sessoes') {
      if (!projeto) {
        if (!(await ir({ tela: 'sessoes' }))) return;
        destino = 'sessoes';
      } else if (!(rota.tela === 'projeto' && rota.id === projeto)) {
        if (!(await ir(rotas.current[projeto] ?? { tela: 'projeto', id: projeto, aba: 'tarefas' }))) return;
        destino = projeto;
      }
    }
    setEscolhida(t.ref);
    setAtivas((a) => ({ ...a, [projeto]: t.ref }));
    setOlhando({ ref: t.ref, onde: destino });
    mudarDivisao(projeto, (d) => ({ cheio: d.cheio === 'app' ? 'nada' : d.cheio }));
    // Um terminal que já estava na tela não é montado de novo: devolve o cursor a ele.
    requestAnimationFrame(() => t.xterm.focus());
  }, [rota, onde, ir, mudarDivisao]);

  const abrirTela = useCallback(
    async (dados: { titulo: string; projeto: string | null; chave: string | null }, ligar: Ligar) => {
      const t = criarTela(dados, ligar);
      await mostrar(t);
      return t;
    },
    [mostrar],
  );

  const escolherTela = useCallback((t: Tela) => {
    setAtivas((a) => ({ ...a, [t.projeto ?? '']: t.ref }));
    setOlhando({ ref: t.ref, onde });
    setEscolhida(t.ref);
  }, [onde]);

  const conectar = useCallback(async (s: Sessao) => {
    const aberta = telas().find((t) => !t.saiu && ((s.terminal !== null && t.id === s.terminal) || t.chave === s.chave));
    if (aberta) return mostrar(aberta);
    if (!s.conectavel) {
      avisar(s.instrucao ?? tx('Não dá para abrir esta sessão aqui.'), 'info');
      return;
    }
    await abrirTela({ titulo: s.nome ?? s.ferramentaNome, projeto: s.projeto, chave: s.chave }, (c, l, canal) => api.abrirSessao(s.chave, c, l, canal));
  }, [abrirTela, avisar, mostrar]);

  const nomeDaFerramenta = useCallback(
    (f: Ferramenta) => painel.ferramentas.find((x) => x.ferramenta === f)?.nome ?? f,
    [painel.ferramentas],
  );

  const comecar = useCallback(
    async (projeto: string, nomeProjeto: string, ferramenta: Ferramenta, tarefa: string | null, worktree: boolean, fundo: boolean) => {
      const nome = nomeDaFerramenta(ferramenta);
      let entregue = !tarefa;
      await abrirTela({ titulo: `${nome} · ${nomeProjeto}`, projeto, chave: null }, async (c, l, canal) => {
        const info = await api.novaSessao(projeto, ferramenta, tarefa, worktree, fundo, c, l, canal);
        if (!entregue) {
          entregue = true;
          await tentar(async () => {
            await api.entregarTarefa(projeto, tarefa!, nome);
            await atualizar();
          });
        }
        return info;
      });
      void atualizarPainel();
    },
    [nomeDaFerramenta, abrirTela, tentar, atualizar, atualizarPainel],
  );

  /** A ferramenta que um clique abriria no projeto: a última usada nele, ou a primeira instalada. */
  const ferramentaDe = useCallback(
    (projeto: string): Ferramenta | undefined => {
      const instaladas = painel.ferramentas.filter((f) => f.instalada).map((f) => f.ferramenta);
      const ultima = lateral.ferramentas[projeto];
      return ultima && instaladas.includes(ultima) ? ultima : instaladas[0];
    },
    [painel.ferramentas, lateral.ferramentas],
  );

  /** Abre direto. Se já houver IA no projeto (ou não der para saber), passa pela janela, que avisa. */
  const novaRapida = useCallback(
    async (projeto: string, nomeProjeto: string, escolhida?: Ferramenta) => {
      const ferramenta = escolhida ?? ferramentaDe(projeto);
      const ocupado = painel.sessoes.some((s) => s.viva && s.projeto === projeto)
        || telas().some((t) => t.projeto === projeto && !t.saiu && !t.shell)
        || (ferramenta === 'claude' && painel.aviso !== null);
      if (!ferramenta || ocupado) return setNova({ projeto, ferramenta: escolhida });
      await comecar(projeto, nomeProjeto, ferramenta, null, false, false);
    },
    [ferramentaDe, painel, comecar],
  );

  const abrirShell = useCallback(
    async (projeto: string, nomeProjeto: string) => {
      await abrirTela({ titulo: `Terminal · ${nomeProjeto}`, projeto, chave: null }, (c, l, canal) => api.abrirShell(projeto, c, l, canal));
    },
    [abrirTela],
  );

  const retomar = useCallback(
    async (projeto: string, nomeProjeto: string, ferramenta: Ferramenta) => {
      await abrirTela({ titulo: `${nomeDaFerramenta(ferramenta)} · ${nomeProjeto}`, projeto, chave: null }, (c, l, canal) =>
        api.retomarSessao(projeto, ferramenta, c, l, canal),
      );
    },
    [nomeDaFerramenta, abrirTela],
  );

  const retomarConversa = useCallback(
    async (sessao: string, titulo: string, projeto: string | null) => {
      await abrirTela({ titulo: titulo || 'Claude Code', projeto, chave: `claude:${sessao}` }, (c, l, canal) =>
        api.retomarConversa(sessao, c, l, canal),
      );
    },
    [abrirTela],
  );

  /** Uma conversa da lista do projeto: mostra o terminal dela ou a retoma. */
  const retomarAntiga = useCallback(
    async (c: Antiga, projeto: string) => {
      const chave = `${c.ferramenta === 'antigravity' ? 'agy' : c.ferramenta}:${c.id}`;
      const aberta = telas().find((t) => !t.saiu && t.chave === chave);
      if (aberta) return mostrar(aberta);
      await abrirTela({ titulo: c.titulo, projeto, chave }, (col, lin, canal) => api.retomarAntiga(projeto, c.ferramenta, c.id, col, lin, canal));
    },
    [abrirTela, mostrar],
  );

  // "Trazer para cá": espera a pessoa sair da conversa no outro terminal.
  useEffect(() => {
    // Sem a lista do Claude não dá para saber se ela já saiu.
    if (!trazendo || painel.aviso) return;
    const aberta = painel.sessoes.some(
      (s) => s.viva && (trazendo.sessaoId ? s.sessaoId === trazendo.sessaoId : s.chave === trazendo.chave),
    );
    if (aberta) return;
    setTrazendo(null);
    if (trazendo.sessaoId) void retomarConversa(trazendo.sessaoId, trazendo.nome ?? '', trazendo.projeto);
    else if (trazendo.projeto) void retomar(trazendo.projeto, trazendo.ferramentaNome, trazendo.ferramenta);
  }, [painel, trazendo, retomar, retomarConversa]);

  /** A sessão de IA do terminal. `null` (com aviso) quando não dá para escrever nele. */
  const quemRecebe = useCallback(async (t: Tela) => {
    const sessao = t.saiu ? undefined : (await api.painelSessoes()).sessoes.find((s) => s.viva && s.terminal === t.id);
    if (t.saiu) avisar(tx('Essa sessão já foi encerrada.'), 'info');
    // Direto no shell, o texto do pedido viraria um comando.
    else if (t.shell && !sessao) avisar(tx('Abra uma IA neste terminal antes (digite claude, por exemplo).'), 'info');
    else return { sessao };
    return null;
  }, [avisar]);

  /** Escreve no terminal um texto montado pelo Rust. Quem aperta Enter é a pessoa. */
  const escreverNaSessao = useCallback(
    async (t: Tela, texto: () => Promise<string>) => {
      await tentar(async () => {
        if (!(await quemRecebe(t))) return;
        escreverSemEnviar(t, await texto());
        avisar(tx('Escrito na sessão. Complete o pedido e aperte Enter.'), 'success');
      });
    },
    [tentar, avisar, quemRecebe],
  );

  const entregar = useCallback(
    async (t: Tela, projeto: string, arquivo: string) => {
      await tentar(async () => {
        const quem = await quemRecebe(t);
        if (!quem) return;
        const { sessao } = quem;
        escreverSemEnviar(t, await api.pedidoParaIa(projeto, arquivo));
        await api.entregarTarefa(projeto, arquivo, sessao?.chave ?? t.chave ?? t.titulo);
        await atualizar();
        avisar(tx('Pedido escrito na sessão. Confira e aperte Enter para enviar.'), 'success');
      });
    },
    [tentar, atualizar, avisar, quemRecebe],
  );

  const soltarTela = useCallback((t: Tela) => {
    fecharTela(t.ref);
    setFixado((f) => (f === t.ref ? null : f));
  }, []);

  const fecharTerminal = useCallback(async (t: Tela) => {
    if ((await ocupadas([t])).length) {
      const ok = await perguntar({ titulo: tx('Encerrar a sessão?'), texto: tx('Fechar "{0}" encerra o que está rodando nele. Conversas com IA ficam salvas na ferramenta e dá para retomar.', t.titulo), confirmar: tx('Encerrar') });
      if (!ok) return;
    }
    soltarTela(t);
  }, [perguntar, soltarTela]);

  const fecharProjeto = useCallback(async (projeto: string) => {
    const suas = telas().filter((t) => (t.projeto ?? '') === projeto);
    const vivas = (await ocupadas(suas)).length;
    if (vivas && !(await perguntar({ titulo: tx('Fechar os terminais?'), texto: tx('{0} terminal(is) com algo rodando serão encerrados.', vivas), confirmar: tx('Fechar') }))) return;
    suas.forEach(soltarTela);
  }, [perguntar, soltarTela]);

  const fixar = useCallback(() => {
    if (!atual) return;
    setFixado((f) => (f === atual.ref ? null : atual.ref));
    setOlhando(null);
    setAtivas((a) => ({ ...a, [atual.projeto ?? '']: atual.ref }));
  }, [atual]);

  // ---- atalhos ----

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (atalhoMostrar(e)) {
        e.preventDefault();
        if (atual) return setCheio(cheio === 'app' ? 'nada' : 'app');
        if (rota.tela === 'projeto') void abrirShell(rota.id, repos.find((r) => r.id === rota.id)?.nome ?? 'projeto');
        return;
      }
      if (!e.ctrlKey || e.key !== 'Tab') return;
      const abertos = [...new Set(telas().map((t) => t.projeto).filter((p): p is string => !!p))];
      if (abertos.length === 0) return;
      e.preventDefault();
      const i = abertos.indexOf(visitado ?? '');
      const proximo = abertos[(i + (e.shiftKey ? -1 : 1) + abertos.length) % abertos.length];
      void ir(rotaDe(proximo));
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [atual, cheio, setCheio, rota, visitado, repos, abrirShell, ir, rotaDe]);

  // ---- o que estava aberto ao fechar ----

  const [anteriores, setAnteriores] = useState<Anterior[]>(() => {
    const todos = [...ler<Anterior[]>('terminais', []), ...ler<Anterior[]>('anteriores', [])];
    return todos.filter((a, i) => todos.findIndex((b) => identidade(b) === identidade(a)) === i);
  });
  useEffect(() => guardar('anteriores', anteriores), [anteriores]);
  const abertosAgora = JSON.stringify(
    telas()
      .filter((t) => !t.saiu && t.projeto)
      .map((t): Anterior => {
        const s = painel.sessoes.find((x) => x.viva && x.terminal !== null && x.terminal === t.id);
        const daChave = t.chave?.startsWith('claude:') ? t.chave.slice('claude:'.length) : null;
        return { projeto: t.projeto!, titulo: s?.nome ?? t.titulo, shell: t.shell, sessao: s?.sessaoId ?? daChave, ferramenta: s?.ferramenta ?? null };
      }),
  );
  useEffect(() => localStorage.setItem('terminais', abertosAgora), [abertosAgora]);

  const dispensar = useCallback((projeto: string) => setAnteriores((l) => l.filter((a) => a.projeto !== projeto)), []);
  const reabrir = useCallback(async (a: Anterior, nomeProjeto: string) => {
    setAnteriores((l) => l.filter((b) => identidade(b) !== identidade(a)));
    if (a.sessao) await retomarConversa(a.sessao, a.titulo, a.projeto);
    else if (!a.shell && a.ferramenta) await retomar(a.projeto, nomeProjeto, a.ferramenta);
    else await abrirShell(a.projeto, nomeProjeto);
  }, [abrirShell, retomar, retomarConversa]);

  return {
    painel, atualizarPainel, lateral, mudarLateral, rotaDe,
    atual, grupo, cheio, setCheio, proporcao, setProporcao, posicao, trocarPosicao, fixado, fixar,
    nova, setNova, filtrosSessoes, setFiltrosSessoes, ferramentaDe, novaRapida, arrasto, arrastoRef, setArrasto, trazendo, setTrazendo, anteriores, reabrir, dispensar,
    conectar, comecar, abrirShell, retomar, retomarConversa, retomarAntiga, entregar, escreverNaSessao, fecharTerminal, fecharProjeto, escolherTela, mostrar,
  };
}

export type Central = ReturnType<typeof useCriarCentral>;
export const ContextoCentral = createContext<Central>(null!);
export const useCentral = () => useContext(ContextoCentral);
