// Merge, rebase e afins pela metade: o que falta resolver, continuar ou cancelar.
import { Button } from '@fluentui/react-components';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import type { Repo } from '../tipos';
import { useEntrega } from './AcoesDeSessao';
import type { Git } from './Git';

export function FaixaOperacao({ repo, git }: { repo: Repo; git: Git }) {
  const { tentar, perguntar } = useApp();
  const central = useCentral();
  const { destino } = useEntrega(repo);
  const op = git.ramos?.operacao;
  if (!op) return null;
  const titulo = {
    merge: tx('Merge de {0} em {1} pela metade', op.deles, op.nossa),
    rebase: tx('Rebase de {0} para cima de {1} pela metade', op.deles, op.nossa),
    'cherry-pick': tx('Cópia de commit em {0} pela metade', op.nossa),
    revert: tx('Revert em {0} pela metade', op.nossa),
    stash: tx('O que foi restaurado conflitou em {0}', op.nossa),
  }[op.tipo];

  async function pedirIa() {
    const texto = () => api.pedidoConflitos(repo.id);
    if (destino) {
      if (central.cheio === 'app') central.setCheio('nada');
      return central.escreverNaSessao(destino, texto);
    }
    const ok = await perguntar({
      titulo: tx('Abrir uma sessão?'), confirmar: tx('Abrir sessão'),
      texto: tx('Abra uma sessão de IA deste projeto e clique em "Pedir à IA" de novo.'),
    });
    if (ok) await central.novaRapida(repo.id, repo.nome);
  }

  return (
    <section className="painel git-faixa" aria-label={tx('Operação em andamento')}>
      <strong>{titulo}</strong>
      <span className="fraco">
        {op.conflitos.length ? tx('{0} arquivo(s) em conflito. Edite, ou escolha um dos lados.', op.conflitos.length) : tx('Tudo resolvido. Falta continuar.')}
      </span>
      {op.conflitos.map((c) => (
        <div key={c} className="git-item">
          <code className="corta">{c}</code>
          <Button size="small" disabled={git.ocupado} onClick={() => void git.agir({ tipo: 'resolver', caminho: c, lado: 'nossa' })}>{tx('Ficar com {0}', op.nossa)}</Button>
          <Button size="small" disabled={git.ocupado} onClick={() => void git.agir({ tipo: 'resolver', caminho: c, lado: 'deles' })}>{tx('Ficar com {0}', op.deles)}</Button>
          <Button size="small" appearance="subtle" disabled={git.ocupado} onClick={() => void git.agir({ tipo: 'resolver', caminho: c, lado: 'marcar' })}>{tx('Já resolvi')}</Button>
        </div>
      ))}
      <div className="linha-flex">
        {op.tipo !== 'stash' && <Button appearance="primary" disabled={git.ocupado || op.conflitos.length > 0} onClick={() => void git.agir({ tipo: 'continuar' })}>{tx('Continuar')}</Button>}
        <Button disabled={git.ocupado} onClick={git.cancelar}>{tx('Cancelar a operação')}</Button>
        {op.conflitos.length > 0 && (
          <>
            <Button appearance="subtle" onClick={() => void tentar(() => api.abrir(repo.id, 'editor'))}>{tx('Abrir no editor')}</Button>
            <Button appearance="subtle" onClick={() => void pedirIa()}>{tx('Pedir à IA')}</Button>
          </>
        )}
      </div>
    </section>
  );
}
