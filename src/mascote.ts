/** O humor do mascote: o que o app está fazendo vira uma cara. */
import { useCallback, useEffect, useRef, useState } from 'react';

export type Humor =
  | 'deBoas' | 'trabalhando' | 'esperando' | 'dormindo' | 'novaTarefa' | 'feita' | 'favorito' | 'recente' | 'push' | 'erro'
  | 'piscadela' | 'surpreso' | 'feliz' | 'bocejo' | 'assobio' | 'tonto';

export type Modo = 'animado' | 'calmo' | 'desligado';

export const FRASES: Record<Humor, string> = {
  deBoas: 'de boas', trabalhando: 'focado', esperando: 'te esperando', dormindo: 'zzz…', novaTarefa: 'bora!', feita: 'mandou bem!',
  favorito: 'esse é dos bons', recente: 'lembro desse', push: 'decolou!', erro: 'ih, deu ruim', piscadela: 'tamo junto', surpreso: 'opa!',
  feliz: 'boa!', bocejo: 'que sono', assobio: 'fiu fiu', tonto: 'para, fiquei tonto',
};

const SONO_MS = 5 * 60_000;
const GRACINHAS: Humor[] = ['piscadela', 'feliz', 'bocejo', 'assobio', 'surpreso'];
const AO_CLICAR: Humor[] = ['feliz', 'piscadela', 'surpreso', 'assobio'];
export const sortear = <T,>(lista: T[]) => lista[Math.floor(Math.random() * lista.length)];

/** Uma reação passageira só dá lugar a outra pelo menos tão importante. */
const PESO: Partial<Record<Humor, number>> = { erro: 3, feita: 2, push: 2, novaTarefa: 1 };
/** No modo calmo, só o que importa. */
const IMPORTANTES: Humor[] = ['erro', 'feita', 'push', 'esperando', 'trabalhando'];

type Ouvinte = (h: Humor) => void;
const ouvintes = new Set<Ouvinte>();
/** Qualquer parte do app pode pedir uma reação. */
export const reagir = (h: Humor) => ouvintes.forEach((o) => o(h));

/** `base` é o que dura (uma IA trabalhando ou esperando); as reações passam por cima e voltam. */
export function useHumor(base: 'deBoas' | 'trabalhando' | 'esperando', modo: Modo) {
  const [reacao, setReacao] = useState<{ humor: Humor; vez: number } | null>(null);
  const [dormindo, setDormindo] = useState(false);
  const atual = useRef<{ humor: Humor; ate: number } | null>(null);
  const relogio = useRef(0);
  const vez = useRef(0);
  const cliques = useRef<number[]>([]);

  const mostrar = useCallback(
    (humor: Humor, ms = humor === 'feita' ? 3500 : 2200) => {
      if (modo === 'desligado' || (modo === 'calmo' && !IMPORTANTES.includes(humor))) return;
      const agora = Date.now();
      if (atual.current && atual.current.ate > agora && (PESO[atual.current.humor] ?? 0) > (PESO[humor] ?? 0)) return;
      atual.current = { humor, ate: agora + ms };
      setReacao({ humor, vez: ++vez.current });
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
    if (modo !== 'animado' || base !== 'deBoas' || dormindo) return;
    let proxima = 0;
    const agendar = () => {
      proxima = window.setTimeout(() => {
        if (!document.hidden && !(atual.current && atual.current.ate > Date.now())) mostrar(sortear(GRACINHAS), 1600);
        agendar();
      }, 8000 + Math.random() * 7000);
    };
    agendar();
    return () => window.clearTimeout(proxima);
  }, [modo, base, dormindo, mostrar]);

  const cutucar = useCallback(() => {
    const agora = Date.now();
    cliques.current = [...cliques.current.filter((c) => agora - c < 2500), agora];
    mostrar(cliques.current.length >= 5 ? 'tonto' : sortear(AO_CLICAR));
  }, [mostrar]);

  const humor: Humor = modo === 'desligado' ? 'deBoas' : reacao?.humor ?? (base !== 'deBoas' ? base : dormindo ? 'dormindo' : 'deBoas');
  return { humor, vez: reacao?.vez ?? 0, cutucar };
}
