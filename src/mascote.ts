/** O humor do mascote: o que o app está fazendo vira uma cara. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { anotarFeito, encenar } from './cenas';
import { musica, tocar, type SomDoApp, type SomDoButu } from './sons';
import type { Repo } from './tipos';
import { tx } from './i18n';

export type Humor =
  | 'deBoas' | 'trabalhando' | 'esperando' | 'dormindo' | 'novaTarefa' | 'feita' | 'favorito' | 'recente' | 'push' | 'erro'
  | 'commit' | 'anotou' | 'baixou' | 'piscadela' | 'surpreso' | 'feliz' | 'bocejo' | 'assobio' | 'tonto' | 'apanhou' | 'dancando';

export type Modo = 'animado' | 'calmo' | 'desligado';

export const FRASES: Record<Humor, string> = {
  get deBoas() { return tx('de boas'); }, get trabalhando() { return tx('codando'); }, get esperando() { return tx('te esperando'); }, dormindo: 'zzz…', get novaTarefa() { return tx('bora!'); }, get feita() { return tx('mandou bem!'); },
  get favorito() { return tx('esse é dos bons'); }, get recente() { return tx('lembro desse'); }, get push() { return tx('decolou!'); }, get erro() { return tx('ih, deu ruim'); }, get piscadela() { return tx('tamo junto'); }, get surpreso() { return tx('opa!'); },
  get feliz() { return tx('boa!'); }, get bocejo() { return tx('que sono'); }, get assobio() { return tx('fiu fiu'); }, get tonto() { return tx('para, fiquei tonto'); }, get commit() { return tx('commitou!'); }, get anotou() { return tx('anotado'); },
  get baixou() { return tx('chegou coisa nova'); }, get apanhou() { return tx('ai!'); }, get dancando() { return tx('solta o som'); },
};

const SONO_MS = 5 * 60_000;
const GRACINHAS: Humor[] = ['piscadela', 'feliz', 'bocejo', 'assobio', 'surpreso'];
/** Ao trocar de tela ou de aba. */
export const AO_TROCAR: Humor[] = ['piscadela', 'surpreso', 'feliz', 'assobio'];
export const sortear = <T,>(lista: T[]) => lista[Math.floor(Math.random() * lista.length)];

/** Uma reação passageira só dá lugar a outra pelo menos tão importante. */
const PESO: Partial<Record<Humor, number>> = { erro: 3, feita: 2, push: 2, novaTarefa: 1, anotou: 1, commit: 1, baixou: 1 };
/** No modo calmo, só o que importa. */
const IMPORTANTES: Humor[] = ['erro', 'feita', 'push', 'esperando', 'trabalhando'];

type Ouvinte = (h: Humor, virar?: boolean) => void;
const ouvintes = new Set<Ouvinte>();
const SOM_DA_REACAO: Partial<Record<Humor, SomDoApp>> = {
  erro: 'erro', feita: 'feita', push: 'push', novaTarefa: 'nova', commit: 'commit', anotou: 'nota', baixou: 'ok', favorito: 'favorito',
};
/** Qualquer parte do app pode pedir uma reação. Com `virar`, ele vira a cabeça (troca de tela), sem som. */
export const reagir = (h: Humor, virar = false) => {
  const som = SOM_DA_REACAO[h];
  if (som && !virar) tocar(som);
  ouvintes.forEach((o) => o(h, virar));
};
const SOM_DA_GRACINHA: Partial<Record<Humor, SomDoButu>> = { feliz: 'feliz', bocejo: 'bocejo', assobio: 'assobio' };
/** Sozinho, ele só faz barulho de vez em quando. */
const BARULHO_MS = 10 * 60_000;

/** Depois da última tecla, por quanto tempo ainda conta como mexendo no terminal. */
const DIGITANDO_MS = 3000;

/** A pessoa está com o mouse sobre um terminal do app, ou digitando nele. */
export function useMexendoNoTerminal() {
  const [sobre, setSobre] = useState(false);
  const [digitando, setDigitando] = useState(false);
  useEffect(() => {
    let relogio = 0;
    const noTerminal = (e: Event) => e.target instanceof Element && !!e.target.closest('.area-terminal');
    const ponteiro = (e: Event) => setSobre(noTerminal(e));
    const saiu = () => setSobre(false);
    const tecla = (e: Event) => {
      if (!noTerminal(e)) return;
      setDigitando(true);
      window.clearTimeout(relogio);
      relogio = window.setTimeout(() => setDigitando(false), DIGITANDO_MS);
    };
    // Na captura: o terminal não deixa o evento subir.
    window.addEventListener('pointerover', ponteiro, true);
    window.addEventListener('pointermove', ponteiro, true);
    window.addEventListener('keydown', tecla, true);
    document.documentElement.addEventListener('pointerleave', saiu);
    return () => {
      window.clearTimeout(relogio);
      window.removeEventListener('pointerover', ponteiro, true);
      window.removeEventListener('pointermove', ponteiro, true);
      window.removeEventListener('keydown', tecla, true);
      document.documentElement.removeEventListener('pointerleave', saiu);
    };
  }, []);
  return sobre || digitando;
}

/**
 * `base` é o que dura (uma IA trabalhando ou esperando); as reações passam por cima e voltam. Com `mexendo`, a
 * pessoa está no terminal e ele coda junto.
 */
export function useHumor(base: 'deBoas' | 'trabalhando' | 'esperando', modo: Modo, mexendo: boolean) {
  const [reacao, setReacao] = useState<{ humor: Humor; vez: number; virar: boolean } | null>(null);
  const [dormindo, setDormindo] = useState(false);
  const [dancando, setDancando] = useState(false);
  const atual = useRef<{ humor: Humor; ate: number } | null>(null);
  const relogio = useRef(0);
  const vez = useRef(0);
  const cliques = useRef<number[]>([]);
  // Começa contando de agora: nada de barulho logo ao abrir.
  const barulho = useRef(Date.now());

  const mostrar = useCallback(
    (humor: Humor, virar = false, ms = humor === 'feita' ? 3500 : 2200) => {
      if (modo === 'desligado' || (modo === 'calmo' && !IMPORTANTES.includes(humor))) return;
      const agora = Date.now();
      if (atual.current && atual.current.ate > agora && (PESO[atual.current.humor] ?? 0) > (PESO[humor] ?? 0)) return;
      atual.current = { humor, ate: agora + ms };
      setReacao({ humor, virar, vez: ++vez.current });
      window.clearTimeout(relogio.current);
      relogio.current = window.setTimeout(() => setReacao(null), ms);
    },
    [modo],
  );

  useEffect(() => {
    ouvintes.add(mostrar);
    return () => void ouvintes.delete(mostrar);
  }, [mostrar]);

  useEffect(() => {
    if (modo === 'desligado') {
      window.clearTimeout(relogio.current);
      setReacao(null);
    }
  }, [modo]);

  // Sem mexer no mouse nem no teclado por um tempo, dorme; ao voltar, se assusta.
  useEffect(() => {
    if (modo === 'desligado') return setDormindo(false);
    let sono = 0;
    let dormiu = false;
    const acordado = () => {
      window.clearTimeout(sono);
      if (dormiu) {
        dormiu = false;
        setDormindo(false);
        mostrar('surpreso');
        if (modo === 'animado') tocar('opa');
      }
      sono = window.setTimeout(() => {
        dormiu = true;
        setDormindo(true);
      }, SONO_MS);
    };
    acordado();
    // Na captura: o terminal não deixa o evento subir.
    const eventos = ['pointermove', 'pointerdown', 'keydown'] as const;
    eventos.forEach((e) => window.addEventListener(e, acordado, true));
    return () => {
      window.clearTimeout(sono);
      eventos.forEach((e) => window.removeEventListener(e, acordado, true));
    };
  }, [modo, mostrar]);

  // Uma gracinha de vez em quando.
  useEffect(() => {
    if (modo !== 'animado' || base !== 'deBoas' || mexendo || dormindo) return;
    let proxima = 0;
    const agendar = () => {
      proxima = window.setTimeout(() => {
        if (!document.hidden && !(atual.current && atual.current.ate > Date.now())) {
          const graca = sortear(GRACINHAS);
          mostrar(graca, false, 1600);
          const som = SOM_DA_GRACINHA[graca];
          if (som && document.hasFocus() && Date.now() - barulho.current > BARULHO_MS) {
            barulho.current = Date.now();
            tocar(som);
          }
        }
        agendar();
      }, 8000 + Math.random() * 7000);
    };
    agendar();
    return () => window.clearTimeout(proxima);
  }, [modo, base, mexendo, dormindo, mostrar]);

  const cutucar = useCallback(() => {
    const agora = Date.now();
    cliques.current = [...cliques.current.filter((c) => agora - c < 2500), agora];
    const demais = cliques.current.length >= 5;
    mostrar(demais ? 'tonto' : 'apanhou', false, demais ? 3500 : 650);
    tocar(demais ? 'tonto' : 'ai');
  }, [mostrar]);

  const dancar = useCallback(() => {
    atual.current = null;
    setReacao(null);
    setDancando((d) => !d);
  }, []);

  useEffect(() => musica(dancando), [dancando]);

  // Dançando ele não dorme nem foca, mas ainda avisa quando uma IA espera a pessoa.
  const calmo: Humor = dormindo ? 'dormindo' : mexendo ? 'trabalhando' : 'deBoas';
  const fundo: Humor = base === 'esperando' ? base : dancando ? 'dancando' : base !== 'deBoas' ? base : calmo;
  const humor: Humor = modo === 'desligado' ? 'deBoas' : reacao?.humor ?? fundo;
  return { humor, vez: reacao?.vez ?? 0, virar: reacao?.virar ?? false, cutucar, dancar, dancando };
}

type Contagem = Pick<Repo, 'id' | 'commits' | 'semPush' | 'alteracoes' | 'tarefasAbertas' | 'tarefasTotal' | 'notas' | 'favorito' | 'atras' | 'nome'>;

/**
 * Reage ao que mudou nos projetos. Comparar o antes e o depois pega também o que foi feito fora dos botões:
 * um commit no terminal, ou uma tarefa que a IA marcou como feita no arquivo.
 */
export function useReacoesDosProjetos(repos: Contagem[]) {
  const antes = useRef<Map<string, Contagem> | null>(null);
  useEffect(() => {
    const de = antes.current;
    antes.current = new Map(repos.map((r) => [r.id, r]));
    if (!de) return;
    for (const r of repos) {
      const a = de.get(r.id);
      if (!a) continue;
      // Excluir uma tarefa baixa os dois números: não é motivo de festa.
      if (r.tarefasAbertas < a.tarefasAbertas && r.tarefasTotal >= a.tarefasTotal) {
        reagir('feita');
        anotarFeito(r.id, 'arrancou');
      } else if (r.tarefasTotal > a.tarefasTotal) reagir('novaTarefa');
      // Pull também traz commits: aí não houve nada para guardar.
      if (r.commits > a.commits) {
        reagir('commit');
        if (r.alteracoes < a.alteracoes) anotarFeito(r.id, 'guardando');
      } else if (r.semPush < a.semPush && r.commits === a.commits) reagir('push');
      if (r.atras > a.atras) encenar({ tipo: 'chegou', projeto: r.nome });
      if (r.notas > a.notas) reagir('anotou');
      if (r.favorito && !a.favorito) reagir('favorito');
    }
  }, [repos]);
}
