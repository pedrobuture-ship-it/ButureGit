import { useState } from 'react';
import {
  Badge, Button, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, MessageBar,
  MessageBarActions, MessageBarBody, Radio, RadioGroup, Spinner,
} from '@fluentui/react-components';
import { api } from '../api';
import { useApp } from '../contexto';
import type { Conflito, Escolha, PlanoEnvio, Repo, Visibilidade } from '../tipos';

const SITUACAO: Record<string, string> = { A: 'novo', M: 'alterado', D: 'removido' };

const exposto = (v: Visibilidade) =>
  v === 'publico'
    ? 'Este repositório é público: qualquer pessoa poderá ler as tarefas, notas e imagens enviadas.'
    : 'Não consegui confirmar que este repositório é privado: outras pessoas podem conseguir ler o que for enviado.';

/** Cartão da ButureGitNotes: criar, enviar, receber e desativar. */
export function Notas({ repo }: { repo: Repo }) {
  const { tentar, atualizar, perguntar, avisar } = useApp();
  const [ocupado, setOcupado] = useState('');
  const [plano, setPlano] = useState<PlanoEnvio | null>(null);
  const [conflitos, setConflitos] = useState<Conflito[] | null>(null);
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>({});

  async function fazer(nome: string, acao: () => Promise<void>) {
    setOcupado(nome);
    await tentar(acao);
    setOcupado('');
    await atualizar();
  }

  const rodar = (nome: string, acao: () => Promise<void>, pronto: string) =>
    fazer(nome, async () => {
      await acao();
      avisar(pronto, 'success');
    });

  async function ativar(titulo: string) {
    let alerta = '';
    if (repo.remoto) {
      const destino = await api.destinoDasNotas(repo.id).catch(() => null);
      if (!destino || destino.visibilidade !== 'privado') {
        alerta = ` Atenção: ${exposto(destino?.visibilidade ?? 'desconhecida')} Por isso as notas ficam só neste PC até você liberar o envio.`;
      }
    }
    const ok = await perguntar({
      titulo,
      texto: `Cria a pasta ButureGitNotes na raiz de ${repo.nome}, ligada à branch buturegit-notes. Seus commits, a branch atual e o que você está editando não são tocados, e nada é enviado. As tarefas e notas deste projeto passam a ficar lá; uma cópia das atuais é guardada.${alerta}`,
      confirmar: titulo.replace('?', ''),
    });
    if (ok) await rodar('Criando', () => api.ativarNotas(repo.id), 'ButureGitNotes pronta');
  }

  async function desativar() {
    const ok = await perguntar({
      titulo: 'Desativar a ButureGitNotes?',
      texto: 'As tarefas e notas voltam para a pasta de dados do app e a pasta ButureGitNotes é removida do projeto. A branch buturegit-notes continua existindo.',
      confirmar: 'Desativar',
    });
    if (ok) await rodar('Desativando', () => api.desativarNotas(repo.id), 'ButureGitNotes desativada');
  }

  /** `true` quando não sobrou conflito. */
  async function receber(com: Record<string, Escolha> = {}) {
    const r = await api.receberNotas(repo.id, com);
    if (r.conflitos.length) {
      setEscolhas(com);
      setConflitos(r.conflitos);
      return false;
    }
    setConflitos(null);
    avisar(r.novidades ? 'Notas recebidas' : 'Não há nada novo no remoto', r.novidades ? 'success' : 'info');
    return true;
  }

  const enviar = () =>
    fazer('Conferindo', async () => {
      let atual = await api.planejarEnvio(repo.id);
      if (atual.atras > 0) {
        if (!(await receber())) return;
        atual = await api.planejarEnvio(repo.id);
      }
      if (atual.destino.semEscrita) {
        avisar('Você não tem permissão de escrita neste repositório: as notas ficam só neste PC.', 'info');
        return;
      }
      if (atual.destino.visibilidade !== 'privado' && !atual.liberado) {
        const ok = await perguntar({
          titulo: 'Liberar o envio deste projeto?',
          texto: `${exposto(atual.destino.visibilidade)} Destino: ${atual.destino.url}. Apagar uma nota depois não a tira do histórico.`,
          confirmar: 'Liberar',
        });
        if (!ok) return;
        await api.liberarEnvio(repo.id, true);
        atual = await api.planejarEnvio(repo.id);
      }
      if (atual.haOQueEnviar) setPlano(atual);
      else avisar('Nada para enviar', 'info');
    });

  async function confirmarEnvio(confirmado: PlanoEnvio) {
    setPlano(null);
    await rodar('Enviando', () => api.enviarNotas(repo.id, confirmado), 'Notas enviadas');
  }

  const escolhido = !!conflitos && conflitos.every((c) => escolhas[c.caminho]);

  return (
    <section className="painel cartao-notas" aria-label="ButureGitNotes">
      <div className="linha-flex">
        <h2>ButureGitNotes</h2>
        <span style={{ flex: 1 }} />
        {ocupado && <Spinner size="tiny" label={`${ocupado}…`} />}
        {!repo.notasNoRepo && (
          <Button appearance="primary" disabled={!!ocupado} onClick={() => void ativar(repo.notasNoRemoto ? 'Trazer notas?' : 'Criar ButureGitNotes?')}>
            {repo.notasNoRemoto ? 'Trazer notas' : 'Criar ButureGitNotes'}
          </Button>
        )}
        {repo.notasNoRepo && !repo.notasProblema && repo.remoto && (
          <>
            <Button appearance="primary" disabled={!!ocupado} onClick={() => void enviar()}>Enviar notas</Button>
            <Button disabled={!!ocupado} onClick={() => void fazer('Recebendo', async () => { await receber(); })}>Receber notas</Button>
          </>
        )}
        {repo.notasNoRepo && <Button appearance="subtle" disabled={!!ocupado} onClick={() => void desativar()}>Desativar</Button>}
      </div>
      {!repo.notasNoRepo && (
        <p className="fraco">
          {repo.notasNoRemoto
            ? 'O remoto deste projeto já tem notas. Traga-as para este PC.'
            : 'Guarde as tarefas e notas dentro do próprio repositório, em uma branch separada do código.'}
        </p>
      )}
      {repo.notasNoRepo && !repo.notasProblema && (
        <p className="fraco">
          {!repo.remoto
            ? 'Este projeto não tem remoto: as notas ficam só neste PC.'
            : repo.notasPendentes > 0
              ? `${repo.notasPendentes} arquivo(s) das notas ainda não foram enviados.`
              : 'Nada das notas por enviar.'}
        </p>
      )}
      {repo.notasProblema && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>{repo.notasProblema} As tarefas e notas não podem ser lidas nem gravadas até resolver.</MessageBarBody>
          <MessageBarActions>
            <Button disabled={!!ocupado} onClick={() => void rodar('Criando', () => api.ativarNotas(repo.id), 'ButureGitNotes pronta')}>Recriar a pasta</Button>
          </MessageBarActions>
        </MessageBar>
      )}
      {repo.notasCopia && (
        <p className="linha-flex fraco">
          A cópia das notas de antes da pasta continua guardada.
          <Button size="small" disabled={!!ocupado} onClick={() => void rodar('Removendo', () => api.descartarCopia(repo.id), 'Cópia enviada para a lixeira')}>
            Mandar para a lixeira
          </Button>
        </p>
      )}

      <Dialog open={!!plano} onOpenChange={(_, d) => !d.open && setPlano(null)}>
        <DialogSurface>
          {plano && (
            <DialogBody>
              <DialogTitle>Enviar as notas?</DialogTitle>
              <DialogContent className="envio">
                <p>Só a branch buturegit-notes vai para {plano.destino.remoto} ({plano.destino.url}). Nada do seu código é enviado.</p>
                {plano.destino.visibilidade !== 'privado' && <p>{exposto(plano.destino.visibilidade)}</p>}
                {plano.suspeitas.length > 0 && (
                  <MessageBar intent="warning" layout="multiline">
                    <MessageBarBody>
                      Há textos com cara de segredo. Depois de enviados, apagar não os tira do histórico.
                      <ul>{plano.suspeitas.map((s) => <li key={s.arquivo + s.tipo}>{s.arquivo}: {s.tipo}</li>)}</ul>
                    </MessageBarBody>
                  </MessageBar>
                )}
                <ul aria-label="Arquivos do envio">
                  {plano.arquivos.map((a) => (
                    <li key={a.caminho}><Badge appearance="tint">{SITUACAO[a.situacao] ?? 'alterado'}</Badge> {a.caminho}</li>
                  ))}
                </ul>
              </DialogContent>
              <DialogActions>
                <Button appearance={plano.suspeitas.length ? 'secondary' : 'primary'} onClick={() => void confirmarEnvio(plano)}>
                  {plano.suspeitas.length ? 'Enviar mesmo assim' : 'Enviar'}
                </Button>
                <Button appearance={plano.suspeitas.length ? 'primary' : 'secondary'} onClick={() => setPlano(null)}>Cancelar</Button>
              </DialogActions>
            </DialogBody>
          )}
        </DialogSurface>
      </Dialog>

      <Dialog open={!!conflitos} onOpenChange={(_, d) => !d.open && setConflitos(null)}>
        <DialogSurface className="dialogo-largo">
          <DialogBody>
            <DialogTitle>Qual versão fica?</DialogTitle>
            <DialogContent className="envio">
              <p>Estes arquivos mudaram neste PC e em outro. Nada foi alterado ainda.</p>
              {conflitos?.map((c) => (
                <fieldset key={c.caminho} className="conflito">
                  <legend>{c.caminho}</legend>
                  <div className="versoes">
                    {([['Neste PC', c.meu], ['No outro', c.deles]] as const).map(([nome, texto]) => (
                      <div key={nome}>
                        <strong>{nome}</strong>
                        <pre className="saida">{texto ?? '(apagado)'}</pre>
                      </div>
                    ))}
                  </div>
                  <RadioGroup
                    layout="horizontal"
                    aria-label={`Versão de ${c.caminho}`}
                    value={escolhas[c.caminho] ?? ''}
                    onChange={(_, d) => setEscolhas((e) => ({ ...e, [c.caminho]: d.value as Escolha }))}
                  >
                    <Radio value="meu" label="A deste PC" />
                    <Radio value="deles" label="A do outro" />
                    <Radio value="ambos" label="As duas" />
                  </RadioGroup>
                </fieldset>
              ))}
            </DialogContent>
            <DialogActions>
              <Button appearance="primary" disabled={!escolhido || !!ocupado} onClick={() => void fazer('Juntando', async () => { await receber(escolhas); })}>
                Juntar
              </Button>
              <Button onClick={() => setConflitos(null)}>Cancelar</Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </section>
  );
}
