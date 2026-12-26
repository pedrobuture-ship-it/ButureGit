import {
  Badge, Button, Menu, MenuDivider, MenuItem, MenuList, MenuPopover, MenuTrigger, Spinner, Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow,
} from '@fluentui/react-components';
import { Add16Regular, ArrowUndo16Regular, Archive16Regular, MoreHorizontal16Regular, ReOrder16Regular } from '@fluentui/react-icons';
import { CenaVazia } from '../componentes/CenaVazia';
import type { Git } from '../componentes/Git';
import { tx } from '../i18n';
import type { Ramo, Repo } from '../tipos';
import { haQuanto } from '../util';

const situacao = (s: string) => s.replace('ahead', tx('à frente')).replace('behind', tx('atrás')).replace('gone', tx('removida no remoto')) || tx('em dia');

export function Ramos({ repo, git }: { repo: Repo; git: Git }) {
  const { ramos, ocupado } = git;
  if (!ramos) return <div className="vazio"><Spinner size="tiny" /></div>;
  const parado = ocupado || !!ramos.operacao;

  const linha = (r: Ramo) => {
    const atual = r.nome === ramos.atual;
    return (
      <TableRow key={r.nome}>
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
            <Menu>
              <MenuTrigger disableButtonEnhancement>
                <Button size="small" appearance="subtle" icon={<MoreHorizontal16Regular />} aria-label={tx('Ações de {0}', r.nome)} disabled={parado} />
              </MenuTrigger>
              <MenuPopover>
                <MenuList>
                  {!atual && <MenuItem disabled={!ramos.atual} onClick={() => git.abrir({ tipo: 'juntar', branch: r.nome })}>{tx('Juntar em {0}…', ramos.atual)}</MenuItem>}
                  {!atual && <MenuItem disabled={!ramos.atual} onClick={() => git.abrir({ tipo: 'rebase', base: r.nome })}>{tx('Rebase de {0} para cima dela…', ramos.atual)}</MenuItem>}
                  <MenuItem onClick={() => git.abrir({ tipo: 'criar', de: r.nome })}>{tx('Nova branch daqui…')}</MenuItem>
                  <MenuItem onClick={() => git.abrir({ tipo: 'renomear', branch: r.nome })}>{tx('Renomear…')}</MenuItem>
                  {!atual && <><MenuDivider /><MenuItem disabled={!!r.outraPasta} onClick={() => git.excluir(r.nome)}>{tx('Excluir…')}</MenuItem></>}
                </MenuList>
              </MenuPopover>
            </Menu>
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
            <div key={r.nome} className="git-item">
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
            <div key={g.hash} className="git-item">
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
            <div key={e.nome} className="git-item">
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
