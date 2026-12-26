// Menu de um arquivo do repositório (alterações, commits e diff) e a janela do histórico dele.
import { useEffect, useState } from 'react';
import { Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Spinner } from '@fluentui/react-components';
import { Bot20Regular, CheckboxChecked20Regular, CheckboxUnchecked20Regular, Folder20Regular, History20Regular, Open20Regular, DocumentSearch20Regular } from '@fluentui/react-icons';
import { api, mensagemDe } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import type { Passagem } from '../tipos';
import { dataHora } from '../util';
import { itemCopiar, type Entrada } from './base';

/** Registrada pela janela abaixo, que mora na tela do projeto. */
const historico: { abrir?: (caminho: string) => void } = {};

export interface ArquivoDoMenu {
  caminho: string;
  /** Letra do git; `D` é removido. */
  situacao?: string;
}

export function useMenuArquivo(projeto: string) {
  const { tentar, avisar } = useApp();
  const central = useCentral();

  return (a: ArquivoDoMenu, op: { verDiff?: () => void; marcado?: boolean; marcar?: (sim: boolean) => void; soEste?: () => void } = {}): Entrada[] => {
    const removido = a.situacao === 'D';
    const motivo = removido ? tx('O arquivo foi removido') : undefined;
    const destino = central.atual && central.atual.projeto === projeto && !central.atual.saiu ? central.atual : undefined;
    const abrir = (onde: 'editor' | 'pasta') => () => void tentar(() => api.abrirArquivo(projeto, a.caminho, onde));
    // Um nome de arquivo com caracteres de controle poderia apertar Enter no terminal.
    const limpo = a.caminho.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
    return [
      !!op.verDiff && { nome: tx('Ver diff'), icone: <DocumentSearch20Regular />, acao: op.verDiff },
      { nome: tx('Abrir no editor'), icone: <Open20Regular />, desligado: removido, motivo, acao: abrir('editor') },
      { nome: tx('Mostrar na pasta'), icone: <Folder20Regular />, desligado: removido, motivo, acao: abrir('pasta') },
      { nome: tx('Histórico deste arquivo'), icone: <History20Regular />, acao: () => historico.abrir?.(a.caminho) },
      '-',
      !!op.marcar && {
        nome: op.marcado ? tx('Tirar do commit') : tx('Marcar para o commit'), icone: op.marcado ? <CheckboxUnchecked20Regular /> : <CheckboxChecked20Regular />,
        acao: () => op.marcar!(!op.marcado),
      },
      !!op.soEste && { nome: tx('Marcar só este'), acao: op.soEste },
      {
        nome: tx('Mandar para a IA'), icone: <Bot20Regular />, desligado: !destino, motivo: tx('Abra uma sessão de IA deste projeto antes.'),
        acao: () => void central.escreverNaSessao(destino!, async () => tx('Veja este arquivo: {0}', limpo)),
      },
      '-',
      itemCopiar(tx('Copiar o caminho'), a.caminho, avisar, tx('Caminho copiado')),
      itemCopiar(tx('Copiar o nome'), a.caminho.slice(a.caminho.lastIndexOf('/') + 1), avisar),
    ];
  };
}

export function HistoricoDoArquivo({ projeto, irParaCommit }: { projeto: string; irParaCommit: (hash: string) => void }) {
  const [caminho, setCaminho] = useState<string | null>(null);
  const [lista, setLista] = useState<Passagem[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    historico.abrir = setCaminho;
    return () => { historico.abrir = undefined; };
  }, []);
  useEffect(() => {
    if (!caminho) return;
    setLista(null);
    setErro('');
    api.historicoArquivo(projeto, caminho).then(setLista, (e) => setErro(mensagemDe(e)));
  }, [projeto, caminho]);
  if (!caminho) return null;
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && setCaminho(null)}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{tx('Histórico de {0}', caminho.slice(caminho.lastIndexOf('/') + 1))}</DialogTitle>
          <DialogContent>
            {erro && <p>{erro}</p>}
            {!lista && !erro && <Spinner size="tiny" />}
            {lista?.length === 0 && <p>{tx('Nenhum commit mexeu nesse arquivo ainda.')}</p>}
            <div className="lista">
              {lista?.map((p) => (
                <button key={p.hash} className="item" onClick={() => { setCaminho(null); irParaCommit(p.hash); }}>
                  <span className="corta">{p.titulo}</span>
                  <span className="fraco">{p.autor} · {dataHora(p.data)} · {p.hash.slice(0, 7)}</span>
                </button>
              ))}
            </div>
          </DialogContent>
          <DialogActions><Button appearance="primary" onClick={() => setCaminho(null)}>{tx('Fechar')}</Button></DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
