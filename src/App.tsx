import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, FluentProvider, Spinner,
  Toast, ToastTitle, Toaster, useToastController,
} from '@fluentui/react-components';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { api, mensagemDe } from './api';
import { BarraTitulo } from './componentes/BarraTitulo';
import { Menu } from './componentes/Menu';
import { ContextoApp, type Contexto, type Pergunta } from './contexto';
import { claro, escuro } from './tema';
import { Busca } from './telas/Busca';
import { Configuracoes } from './telas/Configuracoes';
import { Projeto } from './telas/Projeto';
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
    (nova: Rota) => {
      void descartar().then((ok) => ok && setRota(nova));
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
      if (!(await descartar())) e.preventDefault();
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
  }, [atualizar, recarregarConfig, descartar]);

  const marcarSujo = useCallback((v: boolean) => { sujo.current = v; }, []);

  const responder = (ok: boolean) => {
    pergunta?.responder(ok);
    setPergunta(null);
  };

  const pronto = panorama && config;

  return (
    <div className="app">
      <BarraTitulo />
      {pronto ? (
        <ContextoApp.Provider value={{ panorama, config, revisao, carregando, atualizar, recarregarConfig, ir, avisar, tentar, perguntar, marcarSujo }}>
          <div className="corpo">
            <Menu rota={rota} />
            <main className="conteudo">
              {rota.tela === 'geral' && <VisaoGeral />}
              {rota.tela === 'tarefas' && <Tarefas />}
              {rota.tela === 'busca' && <Busca />}
              {rota.tela === 'config' && <Configuracoes />}
              {rota.tela === 'projeto' && <Projeto key={rota.id} id={rota.id} aba={rota.aba} arquivo={rota.arquivo} commit={rota.commit} revisar={rota.revisar} />}
            </main>
          </div>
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
