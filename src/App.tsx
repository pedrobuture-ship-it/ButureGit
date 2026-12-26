import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button, FluentProvider, Spinner,
  Toast, ToastTitle, Toaster, useToastController,
} from '@fluentui/react-components';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { api, mensagemDe } from './api';
import { MenuDeContexto } from './menus/base';
import { ContextoCentral, ler, useCriarCentral } from './central';
import { AvisoAtualizacao } from './componentes/AvisoAtualizacao';
import { BarraTitulo } from './componentes/BarraTitulo';
import { NovaSessao } from './componentes/NovaSessao';
import { Lateral } from './componentes/Lateral';
import { PainelSessoes } from './componentes/PainelSessoes';
import { Paleta } from './componentes/Paleta';
import { Confirmacao } from './componentes/Confirmacao';
import { ContextoApp, type Contexto, type Pergunta } from './contexto';
import { Palco } from './componentes/Palco';
import { reagir } from './mascote';
import { ajustarSons, tocar, useSonsDosGestos } from './sons';
import { Tour } from './guia/Tour';
import type { Passo } from './guia/passos';
import { Ajuda } from './telas/Ajuda';
import { claro, escuro } from './tema';
import { Busca } from './telas/Busca';
import { Configuracoes } from './telas/Configuracoes';
import { Projeto } from './telas/Projeto';
import { Sessoes } from './telas/Sessoes';
import { atalhoPaletaNoTerminal, ocupadas, telas, temaDosTerminais } from './terminais';
import { Tarefas } from './telas/Tarefas';
import { VisaoGeral } from './telas/VisaoGeral';
import type { Config, Panorama, Rota } from './tipos';
import { tx } from './i18n';

const consultaEscuro = window.matchMedia('(prefers-color-scheme: dark)');

/** A tela em que a pessoa estava. Detalhes abertos (arquivo, commit) não voltam. */
// Sobrevive à troca de idioma, que monta a interface de novo sem reiniciar o app.
let rotaAtual: Rota | null = null;

function rotaGuardada(): Rota {
  if (rotaAtual) return rotaAtual;
  const r = ler<Rota | null>('rota', null);
  if (r?.tela === 'projeto') return { tela: 'projeto', id: r.id, aba: r.aba };
  return r && ['geral', 'tarefas', 'sessoes'].includes(r.tela) ? r : { tela: 'geral' };
}

export function App() {
  const [sistemaEscuro, setSistemaEscuro] = useState(consultaEscuro.matches);
  const [config, setConfig] = useState<Config | null>(null);

  useEffect(() => {
    const mudou = (e: MediaQueryListEvent) => setSistemaEscuro(e.matches);
    consultaEscuro.addEventListener('change', mudou);
    return () => consultaEscuro.removeEventListener('change', mudou);
  }, []);

  const usarEscuro = config?.tema === 'escuro' || ((config?.tema ?? 'sistema') === 'sistema' && sistemaEscuro);

  useEffect(() => temaDosTerminais(usarEscuro), [usarEscuro]);

  return (
    <FluentProvider theme={usarEscuro ? escuro : claro} className={usarEscuro ? 'escuro' : undefined}>
      <Conteudo config={config} setConfig={setConfig} />
    </FluentProvider>
  );
}

function Conteudo({ config, setConfig }: { config: Config | null; setConfig: (c: Config) => void }) {
  const [panorama, setPanorama] = useState<Panorama | null>(null);
  const [rota, setRota] = useState<Rota>(rotaGuardada);
  const [paleta, setPaleta] = useState(false);
  const [tour, setTour] = useState<Passo[] | null>(null);
  const [revisao, setRevisao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erroInicial, setErroInicial] = useState('');
  const [pergunta, setPergunta] = useState<(Pergunta & { responder: (ok: boolean) => void }) | null>(null);
  const sujo = useRef(false);
  const emCurso = useRef<Promise<void> | null>(null);
  const deNovo = useRef(false);
  const { dispatchToast } = useToastController('avisos');

  const avisar = useCallback<Contexto['avisar']>(
    (texto, tipo = 'info') => {
      if (tipo === 'error') reagir('erro');
      if (tipo === 'success') tocar('ok');
      dispatchToast(<Toast><ToastTitle>{texto}</ToastTitle></Toast>, { intent: tipo, timeout: tipo === 'error' ? 8000 : 3500 });
    },
    [dispatchToast],
  );

  // Pedidos durante uma varredura viram uma varredura a mais, no fim.
  const atualizar = useCallback(() => {
    if (emCurso.current) {
      deNovo.current = true;
      return emCurso.current;
    }
    setCarregando(true);
    const tarefa = (async () => {
      do {
        deNovo.current = false;
        try {
          setPanorama(await api.panorama());
          setErroInicial('');
        } catch (e) {
          setErroInicial(mensagemDe(e));
          avisar(mensagemDe(e), 'error');
        }
      } while (deNovo.current);
      emCurso.current = null;
      setCarregando(false);
    })();
    emCurso.current = tarefa;
    return tarefa;
  }, [avisar]);

  const recarregarConfig = useCallback(async () => setConfig(await api.config()), [setConfig]);

  const perguntar = useCallback(
    (p: Pergunta) => {
      tocar('pergunta');
      return new Promise<boolean>((responder) => setPergunta({ ...p, responder }));
    },
    [],
  );

  const descartar = useCallback(async () => {
    if (!sujo.current) return true;
    const ok = await perguntar({ titulo: tx('Descartar alterações?'), texto: tx('O que você editou ainda não foi salvo.'), confirmar: tx('Descartar') });
    if (ok) sujo.current = false;
    return ok;
  }, [perguntar]);

  const ir = useCallback(
    async (nova: Rota) => {
      const ok = await descartar();
      if (ok) setRota(nova);
      return ok;
    },
    [descartar],
  );

  const tentar = useCallback<Contexto['tentar']>(
    async (acao, sucesso) => {
      try {
        await acao();
        if (sucesso) avisar(sucesso, 'success');
        return true;
      } catch (e) {
        avisar(mensagemDe(e), 'error');
        return false;
      }
    },
    [avisar],
  );

  useEffect(() => {
    void recarregarConfig();
    void atualizar();
    const desligar = listen('dados-mudaram', () => {
      setRevisao((r) => r + 1);
      void atualizar();
    });
    const fechando = getCurrentWindow().onCloseRequested(async (e) => {
      if (!(await descartar())) return e.preventDefault();
      // Sessões em segundo plano continuam; as outras morrem com o app.
      const vivas = (await ocupadas(telas())).length;
      if (vivas && !(await perguntar({ titulo: tx('Fechar o ButureGit?'), texto: tx('{0} terminal(is) com algo rodando serão encerrados. Conversas com IA ficam salvas e dá para retomar.', vivas), confirmar: tx('Fechar') }))) {
        e.preventDefault();
      }
    });
    const aoFocar = () => void atualizar();
    window.addEventListener('focus', aoFocar);
    const relogio = window.setInterval(aoFocar, 60_000);
    return () => {
      void desligar.then((f) => f());
      void fechando.then((f) => f());
      window.removeEventListener('focus', aoFocar);
      window.clearInterval(relogio);
    };
  }, [atualizar, recarregarConfig, descartar, perguntar]);

  useEffect(() => { if (config) ajustarSons(config); }, [config]);
  useSonsDosGestos();

  const marcarSujo = useCallback((v: boolean) => { sujo.current = v; }, []);

  const responder = (ok: boolean) => {
    pergunta?.responder(ok);
    setPergunta(null);
  };

  // Com edição não salva, a pergunta vem antes: por baixo do tour ela não daria para responder.
  const guiar = useCallback((passos: Passo[]) => void descartar().then((ok) => ok && setTour(passos)), [descartar]);

  // F1 abre a ajuda. No terminal, a tecla é do programa que roda nele.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'F1' || (e.target instanceof Element && e.target.closest('.area-terminal'))) return;
      e.preventDefault();
      void ir({ tela: 'ajuda' });
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [ir]);

  const central = useCriarCentral({
    rota,
    ir,
    contexto: { perguntar, tentar, avisar, atualizar, avisarSistema: config?.avisarSessoes ?? false, repos: panorama?.repos ?? [] },
  });
  const temPainel = !!central.atual && central.cheio !== 'app';
  const embaixo = central.posicao === 'baixo';

  useEffect(() => { rotaAtual = rota; localStorage.setItem('rota', JSON.stringify(rota)); }, [rota]);
  // O projeto guardado pode não existir mais.
  useEffect(() => {
    if (panorama && rota.tela === 'projeto' && !panorama.repos.some((r) => r.id === rota.id)) setRota({ tela: 'geral' });
  }, [panorama]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ctrl+P (no terminal, Ctrl+Shift+P: Ctrl+P é do programa que roda nele).
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!atalhoPaletaNoTerminal(e) && !(e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p')) return;
      e.preventDefault();
      setPaleta(true);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
  const divisao = useRef<HTMLDivElement>(null);

  /** Arrastar a divisória muda a proporção entre o app e o terminal. */
  const arrastarDivisoria = (e: React.PointerEvent) => {
    const caixa = divisao.current!.getBoundingClientRect();
    const mover = (m: PointerEvent) =>
      central.setProporcao(embaixo ? (m.clientY - caixa.top) / caixa.height : (m.clientX - caixa.left) / caixa.width);
    const soltar = () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    e.preventDefault();
  };

  const pronto = panorama && config;

  return (
    <div className="app">
      <BarraTitulo />
      {pronto ? (
        <ContextoApp.Provider value={{ panorama, config, revisao, carregando, atualizar, recarregarConfig, ir, avisar, tentar, perguntar, marcarSujo, guiar, emTour: !!tour }}>
          <ContextoCentral.Provider value={central}>
            <div className="corpo">
              <Lateral rota={rota} />
              <div className="mesa">
                <AvisoAtualizacao />
                <div className={embaixo ? 'divisao baixo' : 'divisao'} ref={divisao}>
                  <main className="conteudo" hidden={temPainel && central.cheio === 'terminal'} style={{ flex: temPainel ? central.proporcao : 1 }}>
                    {rota.tela === 'geral' && <VisaoGeral />}
                    {rota.tela === 'tarefas' && <Tarefas />}
                    {rota.tela === 'busca' && <Busca key={rota.consulta ?? ''} inicial={rota.consulta} />}
                    {rota.tela === 'sessoes' && <Sessoes />}
                    {rota.tela === 'config' && <Configuracoes />}
                    {rota.tela === 'ajuda' && <Ajuda />}
                    {rota.tela === 'projeto' && <Projeto key={rota.id} id={rota.id} aba={rota.aba} arquivo={rota.arquivo} commit={rota.commit} revisar={rota.revisar} ramo={rota.ramo} fazer={rota.fazer} />}
                  </main>
                  {temPainel && (
                    <>
                      {central.cheio === 'nada' && (
                        <div
                          className="divisoria" role="separator" aria-orientation={embaixo ? 'horizontal' : 'vertical'}
                          aria-label={embaixo ? tx('Altura do terminal') : tx('Largura do terminal')} tabIndex={0}
                          aria-valuenow={Math.round(central.proporcao * 100)}
                          onPointerDown={arrastarDivisoria}
                          onKeyDown={(e) => {
                            const passo = e.key === (embaixo ? 'ArrowUp' : 'ArrowLeft') ? -0.05 : e.key === (embaixo ? 'ArrowDown' : 'ArrowRight') ? 0.05 : 0;
                            if (passo) central.setProporcao((p) => p + passo);
                          }}
                        />
                      )}
                      <div className="lado-terminal" style={{ flex: central.cheio === 'terminal' ? 1 : 1 - central.proporcao }}>
                        <PainelSessoes />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            <NovaSessao />
            <Palco modo={config.mascote ?? 'animado'} />
            {tour && <Tour passos={tour} rota={rota} modo={config.mascote ?? 'animado'} fechar={() => setTour(null)} />}
            {paleta && <Paleta fechar={() => setPaleta(false)} />}
            {central.atual && central.cheio === 'app' && (
              <Button className="mostrar-terminal" appearance="primary" onClick={() => central.setCheio('nada')}>{tx('Mostrar terminal (Ctrl+\')')}</Button>
            )}
          </ContextoCentral.Provider>
        </ContextoApp.Provider>
      ) : (
        <div className="vazio">{erroInicial ? erroInicial : <Spinner label={tx('Procurando seus repositórios...')} />}</div>
      )}
      <Toaster toasterId="avisos" position="bottom-end" />
      <MenuDeContexto />
      <Confirmacao pergunta={pergunta} responder={responder} />
    </div>
  );
}
