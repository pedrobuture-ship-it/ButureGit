/** Estado da Central de IA: sessões detectadas, terminais abertos e workspaces. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from './api';
import type { Contexto } from './contexto';
import { assinar, criarTela, escreverSemEnviar, fecharTela, ocupadas, telas, versaoAtual, type Ligar, type Tela } from './terminais';
import type { Ferramenta, Painel, Rota, Sessao } from './tipos';

export interface Espaco {
  /** Id do projeto; vazio para sessões fora dos repositórios conhecidos. */
  projeto: string;
  rota: Rota;
  /** Terminal em primeiro plano. */
  tela: number | null;
  /** Divisão deste workspace. */
  cheio: Cheio;
  proporcao: number;
}
export type Cheio = 'nada' | 'app' | 'terminal';
export interface Arrasto {
  projeto: string;
  arquivo: string;
  titulo: string;
}

const VAZIO: Painel = { sessoes: [], apps: [], ferramentas: [], aviso: null };

export function useCriarCentral({ rota, ir, contexto }: {
  rota: Rota;
  ir: (r: Rota) => Promise<boolean>;
  contexto: Pick<Contexto, 'perguntar' | 'tentar' | 'avisar' | 'atualizar'> & { avisarSistema: boolean };
}) {
  const { perguntar, tentar, avisar, atualizar, avisarSistema } = contexto;
  const [painel, setPainel] = useState<Painel>(VAZIO);
  const [espacos, setEspacos] = useState<Espaco[]>([]);
  const [ativo, setAtivo] = useState<string | null>(null);
  const [nova, setNova] = useState<{ projeto?: string; tarefa?: string } | null>(null);
  // O `ref` decide; o estado só desenha o aviso de "solte aqui".
  const arrastoRef = useRef<Arrasto | null>(null);
  const [arrasto, desenharArrasto] = useState<Arrasto | null>(null);
  const setArrasto = useCallback((a: Arrasto | null) => {
    arrastoRef.current = a;
    desenharArrasto(a);
  }, []);
  useSyncExternalStore(assinar, versaoAtual);

  // Cada workspace tem a sua divisão; a última largura escolhida vale para os novos.
  const atual = espacos.find((e) => e.projeto === ativo);
  const cheio: Cheio = atual?.cheio ?? 'nada';
  const proporcao = atual?.proporcao ?? 0.5;
  const mudarAtual = useCallback((muda: (e: Espaco) => Partial<Espaco>) => {
    setEspacos((lista) => lista.map((e) => (e.projeto === ativo ? { ...e, ...muda(e) } : e)));
  }, [ativo]);
  const setCheio = useCallback((c: Cheio) => mudarAtual(() => ({ cheio: c })), [mudarAtual]);
  const setProporcao = useCallback((valor: number | ((antes: number) => number)) => {
    mudarAtual((e) => {
      const nova = Math.min(0.75, Math.max(0.25, typeof valor === 'function' ? valor(e.proporcao) : valor));
      localStorage.setItem('proporcao', String(nova));
      return { proporcao: nova };
    });
  }, [mudarAtual]);

  const atualizarPainel = useCallback(async () => {
    const p = await api.painelSessoes().catch(() => null);
    // Sem mudança, não redesenha a interface.
    if (p?.sessoes) setPainel((antigo) => (JSON.stringify(antigo) === JSON.stringify(p) ? antigo : p));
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
  }, [atualizarPainel]);

  // O terminal que está na frente da pessoa agora, se houver.
  const naTela = useRef<number | null>(null);
  naTela.current = atual && cheio !== 'app' ? (telas().find((t) => t.ref === atual.tela)?.id ?? null) : null;

  // Avisa quando uma sessão passa a esperar a pessoa.
  const antes = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    if (painel === VAZIO) return;
    if (antes.current) {
      for (const s of painel.sessoes) {
        const olhando = document.hasFocus() && s.terminal !== null && s.terminal === naTela.current;
        if (s.situacao === 'esperando' && antes.current.get(s.chave) !== 'esperando' && !olhando) {
          const nome = s.nome ?? s.ferramentaNome;
          avisar(`${nome} está esperando você`, 'info');
          if (avisarSistema && !document.hasFocus()) void api.avisarSistema('Uma sessão de IA espera você', nome).catch(() => {});
        }
      }
    }
    antes.current = new Map(painel.sessoes.map((s) => [s.chave, s.situacao]));
  }, [painel, avisar, avisarSistema]);

  // Cada workspace lembra a última tela do seu projeto.
  useEffect(() => {
    if (rota.tela !== 'projeto') return;
    setEspacos((lista) => lista.map((e) => (e.projeto === rota.id ? { ...e, rota } : e)));
    if (espacos.some((e) => e.projeto === rota.id)) setAtivo(rota.id);
  }, [rota]); // eslint-disable-line react-hooks/exhaustive-deps

  const mostrar = useCallback(async (t: Tela) => {
    const projeto = t.projeto ?? '';
    const existente = espacos.find((e) => e.projeto === projeto);
    const destino: Rota = existente?.rota ?? (projeto ? { tela: 'projeto', id: projeto, aba: 'tarefas' } : { tela: 'sessoes' });
    await ir(destino);
    setEspacos((lista) =>
      lista.some((e) => e.projeto === projeto)
        ? lista.map((e) => (e.projeto === projeto ? { ...e, tela: t.ref, cheio: e.cheio === 'app' ? 'nada' : e.cheio } : e))
        : [...lista, { projeto, rota: destino, tela: t.ref, cheio: 'nada', proporcao: Number(localStorage.getItem('proporcao')) || 0.5 }],
    );
    setAtivo(projeto);
    // Um terminal que já estava na tela não é montado de novo: devolve o cursor a ele.
    requestAnimationFrame(() => t.xterm.focus());
  }, [espacos, ir]);

  const abrirTela = useCallback(
    async (dados: { titulo: string; projeto: string | null; chave: string | null }, ligar: Ligar) => {
      const t = criarTela(dados, ligar);
      await mostrar(t);
      return t;
    },
    [mostrar],
  );

  const conectar = useCallback(async (s: Sessao) => {
    const aberta = telas().find((t) => !t.saiu && ((s.terminal !== null && t.id === s.terminal) || t.chave === s.chave));
    if (aberta) return mostrar(aberta);
    if (!s.conectavel) {
      avisar(s.instrucao ?? 'Não dá para abrir esta sessão aqui.', 'info');
      return;
    }
    await abrirTela({ titulo: s.nome ?? s.ferramentaNome, projeto: s.projeto, chave: s.chave }, (c, l, canal) => api.abrirSessao(s.chave, c, l, canal));
  }, [abrirTela, avisar, mostrar]);

  const comecar = useCallback(
    async (projeto: string, nomeProjeto: string, ferramenta: Ferramenta, tarefa: string | null, worktree: boolean, fundo: boolean) => {
      const nome = painel.ferramentas.find((f) => f.ferramenta === ferramenta)?.nome ?? ferramenta;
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
    [painel.ferramentas, abrirTela, tentar, atualizar, atualizarPainel],
  );

  const abrirShell = useCallback(
    async (projeto: string, nomeProjeto: string) => {
      await abrirTela({ titulo: `Terminal · ${nomeProjeto}`, projeto, chave: null }, (c, l, canal) => api.abrirShell(projeto, c, l, canal));
    },
    [abrirTela],
  );

  const retomar = useCallback(
    async (projeto: string, nomeProjeto: string, ferramenta: Ferramenta) => {
      const nome = painel.ferramentas.find((f) => f.ferramenta === ferramenta)?.nome ?? ferramenta;
      await abrirTela({ titulo: `${nome} · ${nomeProjeto}`, projeto, chave: null }, (c, l, canal) =>
        api.retomarSessao(projeto, ferramenta, c, l, canal),
      );
    },
    [painel.ferramentas, abrirTela],
  );

  const entregar = useCallback(
    async (t: Tela, projeto: string, arquivo: string) => {
      if (t.saiu) return avisar('Essa sessão já foi encerrada.', 'info');
      await tentar(async () => {
        const sessao = (await api.painelSessoes()).sessoes.find((s) => s.viva && s.terminal === t.id);
        // Direto no shell, o texto do pedido viraria um comando.
        if (t.shell && !sessao) return avisar('Abra uma IA neste terminal antes (digite claude, por exemplo).', 'info');
        escreverSemEnviar(t, await api.pedidoParaIa(projeto, arquivo));
        await api.entregarTarefa(projeto, arquivo, sessao?.chave ?? t.chave ?? t.titulo);
        await atualizar();
        avisar('Pedido escrito na sessão. Confira e aperte Enter para enviar.', 'success');
      });
    },
    [tentar, atualizar, avisar],
  );

  const tirarEspaco = useCallback((projeto: string) => {
    setEspacos((lista) => lista.filter((e) => e.projeto !== projeto));
    setAtivo((a) => (a === projeto ? null : a));
  }, []);

  const fecharTerminal = useCallback(async (t: Tela) => {
    if ((await ocupadas([t])).length) {
      const ok = await perguntar({ titulo: 'Encerrar a sessão?', texto: `Fechar "${t.titulo}" encerra o que está rodando nele. Conversas com IA ficam salvas na ferramenta e dá para retomar.`, confirmar: 'Encerrar' });
      if (!ok) return;
    }
    const projeto = t.projeto ?? '';
    const outra = telas().find((x) => x.ref !== t.ref && (x.projeto ?? '') === projeto);
    fecharTela(t.ref);
    if (outra) setEspacos((lista) => lista.map((e) => (e.projeto === projeto ? { ...e, tela: outra.ref } : e)));
    else tirarEspaco(projeto);
  }, [perguntar, tirarEspaco]);

  const fecharEspaco = useCallback(async (projeto: string) => {
    const suas = telas().filter((t) => (t.projeto ?? '') === projeto);
    const vivas = (await ocupadas(suas)).length;
    if (vivas && !(await perguntar({ titulo: 'Fechar o workspace?', texto: `${vivas} terminal(is) com algo rodando serão encerrados.`, confirmar: 'Fechar' }))) return;
    suas.forEach((t) => fecharTela(t.ref));
    tirarEspaco(projeto);
  }, [perguntar, tirarEspaco]);

  const selecionar = useCallback(async (projeto: string) => {
    const e = espacos.find((x) => x.projeto === projeto);
    if (e && (await ir(e.rota))) setAtivo(projeto);
  }, [espacos, ir]);

  const escolherTela = useCallback((projeto: string, ref: number) => {
    setEspacos((lista) => lista.map((e) => (e.projeto === projeto ? { ...e, tela: ref } : e)));
  }, []);

  // Ctrl+Tab alterna entre os workspaces.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.key !== 'Tab' || espacos.length === 0) return;
      e.preventDefault();
      const i = espacos.findIndex((x) => x.projeto === ativo);
      const proximo = (i + (e.shiftKey ? -1 : 1) + espacos.length) % espacos.length;
      void selecionar(espacos[proximo].projeto);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [espacos, ativo, selecionar]);

  return {
    painel, atualizarPainel, espacos, ativo, cheio, setCheio, proporcao, setProporcao, nova, setNova, arrasto, arrastoRef, setArrasto,
    conectar, comecar, abrirShell, retomar, entregar, fecharTerminal, fecharEspaco, selecionar, escolherTela, mostrar,
  };
}

export type Central = ReturnType<typeof useCriarCentral>;
export const ContextoCentral = createContext<Central>(null!);
export const useCentral = () => useContext(ContextoCentral);
