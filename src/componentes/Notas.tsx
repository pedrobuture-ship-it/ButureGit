import { useState } from 'react';
import { Button, MessageBar, MessageBarActions, MessageBarBody, Spinner } from '@fluentui/react-components';
import { api } from '../api';
import { useApp } from '../contexto';
import type { Repo } from '../tipos';

/** Cartão da ButureGitNotes: criar, ver o estado e desativar. */
export function Notas({ repo }: { repo: Repo }) {
  const { tentar, atualizar, perguntar } = useApp();
  const [ocupado, setOcupado] = useState(false);

  async function rodar(acao: () => Promise<void>, pronto: string) {
    setOcupado(true);
    await tentar(acao, pronto);
    await atualizar();
    setOcupado(false);
  }

  async function ativar(titulo: string) {
    const ok = await perguntar({
      titulo,
      texto: `Cria a pasta ButureGitNotes na raiz de ${repo.nome}, ligada à branch buturegit-notes. Seus commits, a branch atual e o que você está editando não são tocados, e nada é enviado. As tarefas e notas deste projeto passam a ficar lá; uma cópia das atuais é guardada.`,
      confirmar: titulo.replace('?', ''),
    });
    if (ok) await rodar(() => api.ativarNotas(repo.id), 'ButureGitNotes pronta');
  }

  async function desativar() {
    const ok = await perguntar({
      titulo: 'Desativar a ButureGitNotes?',
      texto: 'As tarefas e notas voltam para a pasta de dados do app e a pasta ButureGitNotes é removida do projeto. A branch buturegit-notes continua existindo.',
      confirmar: 'Desativar',
    });
    if (ok) await rodar(() => api.desativarNotas(repo.id), 'ButureGitNotes desativada');
  }

  return (
    <section className="painel cartao-notas" aria-label="ButureGitNotes">
      <div className="linha-flex">
        <h2>ButureGitNotes</h2>
        <span style={{ flex: 1 }} />
        {ocupado && <Spinner size="tiny" />}
        {!repo.notasNoRepo && (
          <Button appearance="primary" disabled={ocupado} onClick={() => void ativar(repo.notasNoRemoto ? 'Trazer notas?' : 'Criar ButureGitNotes?')}>
            {repo.notasNoRemoto ? 'Trazer notas' : 'Criar ButureGitNotes'}
          </Button>
        )}
        {repo.notasNoRepo && <Button disabled={ocupado} onClick={() => void desativar()}>Desativar</Button>}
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
          {repo.notasPendentes > 0 ? `${repo.notasPendentes} arquivo(s) das notas mudaram e ainda não foram enviados.` : 'Nenhuma mudança por gravar.'}
        </p>
      )}
      {repo.notasProblema && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>{repo.notasProblema} As tarefas e notas não podem ser lidas nem gravadas até resolver.</MessageBarBody>
          <MessageBarActions>
            <Button disabled={ocupado} onClick={() => void rodar(() => api.ativarNotas(repo.id), 'ButureGitNotes pronta')}>Recriar a pasta</Button>
          </MessageBarActions>
        </MessageBar>
      )}
      {repo.notasCopia && (
        <p className="linha-flex fraco">
          A cópia das notas de antes da pasta continua guardada.
          <Button size="small" disabled={ocupado} onClick={() => void rodar(() => api.descartarCopia(repo.id), 'Cópia enviada para a lixeira')}>
            Mandar para a lixeira
          </Button>
        </p>
      )}
    </section>
  );
}
