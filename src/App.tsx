import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, FluentProvider, Spinner,
  Toast, ToastTitle, Toaster, useToastController,
} from '@fluentui/react-components';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { api, mensagemDe } from './api';
import { ContextoCentral, useCriarCentral } from './central';
import { BarraTitulo } from './componentes/BarraTitulo';
import { NovaSessao } from './componentes/NovaSessao';
import { PainelSessoes, Workspaces } from './componentes/PainelSessoes';
import { Menu } from './componentes/Menu';
import { ContextoApp, type Contexto, type Pergunta } from './contexto';
import { claro, escuro } from './tema';
import { Busca } from './telas/Busca';
import { Configuracoes } from './telas/Configuracoes';
import { Projeto } from './telas/Projeto';
import { Sessoes } from './telas/Sessoes';
import { ocupadas, telas, temaDosTerminais } from './terminais';
import { Tarefas } from './telas/Tarefas';
import { VisaoGeral } from './telas/VisaoGeral';
import type { Config, Panorama, Rota } from './tipos';

const consultaEscuro = window.matchMedia('(prefers-color-scheme: dark)');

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
  const [rota, setRota] = useState<Rota>({ tela: 'geral' });
  const [revisao, setRevisao] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erroInicial, setErroInicial] = useState('');
  const [pergunta, setPergunta] = useState<(Pergunta & { responder: (ok: boolean) => void }) | null>(null);
  const sujo = useRef(false);
  const emCurso = useRef<Promise<void> | null>(null);
  const deNovo = useRef(false);
  const { dispatchToast } = useToastController('avisos');

  const avisar = useCallback<Contexto['avisar']>(
    (texto, tipo = 'info') => dispatchToast(<Toast><ToastTitle>{texto}</ToastTitle></Toast>, { intent: tipo, timeout: tipo === 'error' ? 8000 : 3500 }),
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
    (p: Pergunta) => new Promise<boolean>((responder) => setPergunta({ ...p, responder })),
    [],
  );

  const descartar = useCallback(async () => {
    if (!sujo.current) return true;
    const ok = await perguntar({ titulo: 'Descartar alterações?', texto: 'O que você editou ainda não foi salvo.', confirmar: 'Descartar' });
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
      if (vivas && !(await perguntar({ titulo: 'Fechar o ButureGit?', texto: `${vivas} terminal(is) com algo rodando serão encerrados. Conversas com IA ficam salvas e dá para retomar.`, confirmar: 'Fechar' }))) {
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

  const marcarSujo = useCallback((v: boolean) => { sujo.current = v; }, []);

  const responder = (ok: boolean) => {
    pergunta?.responder(ok);
    setPergunta(null);
  };

  const central = useCriarCentral({
    rota,
    ir,
    contexto: { perguntar, tentar, avisar, atualizar, avisarSistema: config?.avisarSessoes ?? false },
  });
  const temPainel = central.cheio !== 'app' && central.espacos.some((e) => e.projeto === central.ativo);
  const divisao = useRef<HTMLDivElement>(null);

  /** Arrastar a divisória muda a proporção entre o app e o terminal. */
  const arrastarDivisoria = (e: React.PointerEvent) => {
    const caixa = divisao.current!.getBoundingClientRect();
    const mover = (m: PointerEvent) => central.setProporcao((m.clientX - caixa.left) / caixa.width);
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
        <ContextoApp.Provider value={{ panorama, config, revisao, carregando, atualizar, recarregarConfig, ir, avisar, tentar, perguntar, marcarSujo }}>
          <ContextoCentral.Provider value={central}>
            <div className="corpo">
              <Menu rota={rota} />
              <div className="mesa">
                <Workspaces />
                <div className="divisao" ref={divisao}>
                  <main className="conteudo" hidden={temPainel && central.cheio === 'terminal'} style={{ flex: temPainel ? central.proporcao : 1 }}>
                    {rota.tela === 'geral' && <VisaoGeral />}
                    {rota.tela === 'tarefas' && <Tarefas />}
                    {rota.tela === 'busca' && <Busca />}
                    {rota.tela === 'sessoes' && <Sessoes />}
                    {rota.tela === 'config' && <Configuracoes />}
                    {rota.tela === 'projeto' && <Projeto key={rota.id} id={rota.id} aba={rota.aba} arquivo={rota.arquivo} commit={rota.commit} revisar={rota.revisar} />}
                  </main>
                  {temPainel && (
                    <>
                      {central.cheio === 'nada' && (
                        <div
                          className="divisoria" role="separator" aria-orientation="vertical" aria-label="Largura do terminal" tabIndex={0}
                          aria-valuenow={Math.round(central.proporcao * 100)}
                          onPointerDown={arrastarDivisoria}
                          onKeyDown={(e) => {
                            const passo = e.key === 'ArrowLeft' ? -0.05 : e.key === 'ArrowRight' ? 0.05 : 0;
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
          </ContextoCentral.Provider>
        </ContextoApp.Provider>
      ) : (
        <div className="vazio">{erroInicial ? erroInicial : <Spinner label="Procurando seus repositórios..." />}</div>
      )}
      <Toaster toasterId="avisos" position="bottom-end" />
      <Dialog open={!!pergunta} onOpenChange={(_, d) => !d.open && responder(false)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>{pergunta?.titulo}</DialogTitle>
            <DialogContent>{pergunta?.texto}</DialogContent>
            <DialogActions>
              <Button onClick={() => responder(false)}>Cancelar</Button>
              <Button appearance="primary" onClick={() => responder(true)}>{pergunta?.confirmar}</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  );
}
