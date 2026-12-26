import {
  Badge, Button, Spinner, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow,
} from '@fluentui/react-components';
import { Add16Regular, ArrowUndo16Regular, Archive16Regular, MoreHorizontal16Regular, ReOrder16Regular,
  Add20Regular, BranchFork20Regular, Delete20Regular, Globe20Regular, History20Regular, Rename20Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { CenaVazia } from '../componentes/CenaVazia';
import { useApp } from '../contexto';
import { abrirMenu, itemCopiar, useMenuDaTela, type Entrada } from '../menus/base';
import type { Git } from '../componentes/Git';
import { tx } from '../i18n';
import type { Ramo, Repo } from '../tipos';
import { haQuanto } from '../util';

const situacao = (s: string) => s.replace('ahead', tx('à frente')).replace('behind', tx('atrás')).replace('gone', tx('removida no remoto')) || tx('em dia');

export function Ramos({ repo, git }: { repo: Repo; git: Git }) {
  const { ramos, ocupado } = git;
  const { ir, tentar, avisar } = useApp();
  useMenuDaTela(() => [
    { nome: tx('Nova branch…'), desligado: !ramos || ocupado || !!ramos.operacao || !repo.commits, acao: () => git.abrir({ tipo: 'criar' }) },
    { nome: tx('Guardar alterações'), desligado: !ramos || ocupado || !!ramos.operacao || !repo.alteracoes, acao: () => git.abrir({ tipo: 'guardar' }) },
    { nome: tx('Organizar commits'), desligado: !ramos?.atual || ocupado || !!ramos?.operacao || !repo.commits, acao: () => git.abrir({ tipo: 'organizar' }) },
    !!ramos?.desfazer && { nome: tx('Desfazer a última operação'), desligado: ocupado || !!ramos.operacao, acao: git.desfazer },
  ], 2);
  if (!ramos) return <div className="vazio"><Spinner size="tiny" /></div>;
  const parado = ocupado || !!ramos.operacao;

  const github = repo.pagina?.startsWith('https://github.com/') ? repo.pagina : null;
  const copiarNome = (nome: string): Entrada => itemCopiar(tx('Copiar o nome'), nome, avisar);
  const verCommits = (nome: string): Entrada => ({ nome: tx('Ver os commits dela'), icone: <History20Regular />, acao: () => void ir({ tela: 'projeto', id: repo.id, aba: 'commits', ramo: nome }) });
  const noGitHub = (nome: string | null): Entrada => !!github && {
    nome: tx('Abrir no GitHub'), icone: <Globe20Regular />, desligado: !nome, motivo: tx('Essa branch ainda não está no remoto.'),
    acao: () => void tentar(() => api.abrirUrl(`${github}/tree/${nome!.split('/').map(encodeURIComponent).join('/')}`)),
  };

  // O mesmo menu no "⋯" e no botão direito.
  const menu = (r: Ramo): Entrada[] => {
    const atual = r.nome === ramos.atual;
    return [
      !atual && { nome: tx('Trocar para {0}', r.nome), icone: <BranchFork20Regular />, desligado: parado || !!r.outraPasta, acao: () => git.trocar(r.nome) },
      !atual && { nome: tx('Juntar em {0}…', ramos.atual), desligado: parado || !ramos.atual, acao: () => git.abrir({ tipo: 'juntar', branch: r.nome }) },
      !atual && { nome: tx('Rebase de {0} para cima dela…', ramos.atual), desligado: parado || !ramos.atual, acao: () => git.abrir({ tipo: 'rebase', base: r.nome }) },
      '-',
      { nome: tx('Nova branch daqui…'), icone: <Add20Regular />, desligado: parado, acao: () => git.abrir({ tipo: 'criar', de: r.nome }) },
      { nome: tx('Renomear…'), icone: <Rename20Regular />, desligado: parado, acao: () => git.abrir({ tipo: 'renomear', branch: r.nome }) },
      verCommits(r.nome),
      noGitHub(r.upstream && r.situacao !== 'gone' ? r.upstream.slice(r.upstream.indexOf('/') + 1) : null),
      copiarNome(r.nome),
      '-',
      !atual && { nome: tx('Excluir…'), icone: <Delete20Regular />, desligado: parado || !!r.outraPasta, acao: () => git.excluir(r.nome) },
    ];
  };

  const linha = (r: Ramo) => {
    const atual = r.nome === ramos.atual;
    return (
      <TableRow key={r.nome} onContextMenu={(e) => abrirMenu(e, menu(r))}>
        <TableCell>
          <span className="corta">{r.nome}</span>
          {atual && <Badge appearance="tint">{tx('atual')}</Badge>}
          {!atual && r.juntada && <Badge appearance="outline" color="informative" title={tx('Tudo dela já está na branch atual.')}>{tx('juntada')}</Badge>}
          {r.outraPasta && <Badge appearance="outline" color="warning" title={r.outraPasta}>{tx('em outra pasta')}</Badge>}
        </TableCell>
        <TableCell>{haQuanto(r.ultimoCommit)}</TableCell>
        <TableCell>
          {r.nome === ramos.principal || !ramos.principal ? '—' : (
            <span title={tx('{0} commit(s) à frente e {1} atrás de {2}', r.aFrente, r.atras, ramos.principal)}>↑{r.aFrente} ↓{r.atras}</span>
          )}
        </TableCell>
        <TableCell>{!r.upstream ? tx('só local') : `${r.upstream} · ${situacao(r.situacao)}`}</TableCell>
        <TableCell>
          <span className="git-acoes">
            {!atual && <Button size="small" disabled={parado || !!r.outraPasta} onClick={() => git.trocar(r.nome)}>{tx('Trocar')}</Button>}
            <Button size="small" appearance="subtle" icon={<MoreHorizontal16Regular />} aria-label={tx('Ações de {0}', r.nome)} onClick={(e) => abrirMenu(e, menu(r))} />
          </span>
        </TableCell>
      </TableRow>
    );
  };

  return (
    <>
      <div className="linha-flex">
        <Button appearance="primary" icon={<Add16Regular />} disabled={parado || !repo.commits} onClick={() => git.abrir({ tipo: 'criar' })}>{tx('Nova branch')}</Button>
        <Button icon={<Archive16Regular />} disabled={parado || !repo.alteracoes} onClick={() => git.abrir({ tipo: 'guardar' })}>{tx('Guardar alterações')}</Button>
        <Button icon={<ReOrder16Regular />} disabled={parado || !ramos.atual || !repo.commits} onClick={() => git.abrir({ tipo: 'organizar' })}>{tx('Organizar commits')}</Button>
        {ramos.desfazer && <Button icon={<ArrowUndo16Regular />} disabled={parado} onClick={git.desfazer}>{tx('Desfazer a última operação')}</Button>}
        {ocupado && <Spinner size="tiny" />}
      </div>

      <div className="painel tabela">
        <Table aria-label={tx('Branches')}>
          <TableHeader>
            <TableRow>
              <TableHeaderCell>{tx('Branch')}</TableHeaderCell>
              <TableHeaderCell>{tx('Último commit')}</TableHeaderCell>
              <TableHeaderCell>{ramos.principal ? tx('Sobre {0}', ramos.principal) : ''}</TableHeaderCell>
              <TableHeaderCell>{tx('Remoto')}</TableHeaderCell>
              <TableHeaderCell />
            </TableRow>
          </TableHeader>
          <TableBody>{ramos.locais.map(linha)}</TableBody>
        </Table>
        {ramos.locais.length === 0 && <div className="vazio"><CenaVazia cena="folga" pequena>{tx('Nenhum commit ainda, então não há branches.')}</CenaVazia></div>}
      </div>

      {ramos.remotas.length > 0 && (
        <section className="painel git-secao" aria-label={tx('Só no remoto')}>
          <h2>{tx('Só no remoto')} <span className="fraco">{ramos.remotas.length}</span></h2>
          {ramos.remotas.map((r) => (
            <div key={r.nome} className="git-item" onContextMenu={(e) => abrirMenu(e, [
              { nome: tx('Trazer para cá'), desligado: parado, acao: () => void git.agir({ tipo: 'trazer', remota: r.nome }) },
              { nome: tx('Juntar em {0}…', ramos.atual), desligado: parado || !ramos.atual, acao: () => git.abrir({ tipo: 'juntar', branch: r.nome }) },
              { nome: tx('Nova branch daqui…'), icone: <Add20Regular />, desligado: parado, acao: () => git.abrir({ tipo: 'criar', de: r.nome }) },
              verCommits(r.nome),
              noGitHub(r.nome.slice(r.nome.indexOf('/') + 1)),
              copiarNome(r.nome),
            ])}>
              <span className="corta">{r.nome}</span>
              <span className="fraco">{haQuanto(r.ultimoCommit)}</span>
              <Button size="small" disabled={parado} onClick={() => void git.agir({ tipo: 'trazer', remota: r.nome })}>{tx('Trazer para cá')}</Button>
              <Button size="small" appearance="subtle" disabled={parado || !ramos.atual} onClick={() => git.abrir({ tipo: 'juntar', branch: r.nome })}>{tx('Juntar…')}</Button>
            </div>
          ))}
        </section>
      )}

      {ramos.guardados.length > 0 && (
        <section className="painel git-secao" aria-label={tx('Guardado')}>
          <h2>{tx('Guardado')} <span className="fraco">{ramos.guardados.length}</span></h2>
          {ramos.guardados.map((g) => (
            <div key={g.hash} className="git-item" onContextMenu={(e) => abrirMenu(e, [
              { nome: tx('Restaurar'), desligado: parado, acao: () => void git.agir({ tipo: 'restaurar', hash: g.hash }) },
              itemCopiar(tx('Copiar o título'), g.titulo, avisar),
            ])}>
              <span className="corta">{g.titulo}</span>
              <span className="fraco">{haQuanto(g.quando)}</span>
              <Button size="small" disabled={parado} onClick={() => void git.agir({ tipo: 'restaurar', hash: g.hash })}>{tx('Restaurar')}</Button>
            </div>
          ))}
        </section>
      )}

      {ramos.etiquetas.length > 0 && (
        <section className="painel git-secao" aria-label={tx('Tags')}>
          <h2>{tx('Tags')} <span className="fraco">{ramos.etiquetas.length}</span></h2>
          {ramos.etiquetas.map((e) => (
            <div key={e.nome} className="git-item" onContextMenu={(ev) => abrirMenu(ev, [
              !!repo.remoto && { nome: tx('Enviar'), desligado: parado, acao: () => void git.agir({ tipo: 'enviarEtiqueta', nome: e.nome }) },
              copiarNome(e.nome),
              '-',
              { nome: tx('Excluir daqui'), icone: <Delete20Regular />, desligado: parado, acao: () => void git.agir({ tipo: 'excluirEtiqueta', nome: e.nome }) },
            ])}>
              <span className="corta">{e.nome}</span>
              <code className="hash">{e.hash}</code>
              {repo.remoto && <Button size="small" disabled={parado} onClick={() => void git.agir({ tipo: 'enviarEtiqueta', nome: e.nome })}>{tx('Enviar')}</Button>}
              <Button size="small" appearance="subtle" disabled={parado} onClick={() => void git.agir({ tipo: 'excluirEtiqueta', nome: e.nome })}>{tx('Excluir daqui')}</Button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
