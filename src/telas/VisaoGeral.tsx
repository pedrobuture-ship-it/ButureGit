import { CenaVazia } from '../componentes/CenaVazia';
import { useMemo, useState } from 'react';
import {
  Badge, Button, Dropdown, MessageBar, MessageBarActions, MessageBarBody, Option, SearchBox, Spinner, Table, TableBody,
  TableCell, TableHeader, TableHeaderCell, TableRow, ToggleButton,
} from '@fluentui/react-components';
import {
  ArrowSync20Regular, CloudDismiss16Regular, CloudArrowUp16Regular, Clock16Regular, Edit16Regular, ArrowDownload20Regular, Note16Regular,
  Star16Filled, Star16Regular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { Escritorio } from '../componentes/Escritorio';
import { SelosIA } from '../componentes/SelosSessao';
import { useMenuDaTela, abrirMenu } from '../menus/base';
import { useMenuProjeto } from '../menus/projeto';
import { useApp } from '../contexto';
import type { Orfao, Repo } from '../tipos';
import { estaParado, haQuanto, semCommit } from '../util';
import { tx, local } from '../i18n';

type Alerta = 'commit' | 'push' | 'remoto' | 'parado' | 'notas';
type Coluna = 'nome' | 'commits' | 'ultimoCommit' | 'alteracoes' | 'semPush' | 'aRevisar' | 'tarefasAbertas' | 'notas';

const numero = (n: number) => n.toLocaleString(local());

function ProjetoOrfao({ orfao }: { orfao: Orfao }) {
  const { panorama, tentar, atualizar } = useApp();
  const livres = panorama.repos.filter((r) => r.tarefasTotal === 0 && r.notas === 0);
  return (
    <MessageBar intent="warning" layout="multiline">
      <MessageBarBody>
        {tx('A pasta de')}{' '}<b>{orfao.nome}</b>{' '}{tx('({0}) sumiu, mas as tarefas e notas continuam salvas. Se o repositório mudou de lugar, religue:', orfao.caminho)}
      </MessageBarBody>
      <MessageBarActions>
        <Dropdown
          aria-label={tx('Religar {0}', orfao.nome)} placeholder={tx('Escolher repositório')}
          onOptionSelect={(_, d) => void tentar(async () => { await api.religar(orfao.id, d.optionValue!); await atualizar(); }, tx('Religado'))}
        >
          {livres.map((r) => <Option key={r.id} value={r.id} text={r.nome}>{`${r.nome} — ${r.caminho}`}</Option>)}
        </Dropdown>
      </MessageBarActions>
    </MessageBar>
  );
}

export function VisaoGeral() {
  const { panorama, config, carregando, atualizar, ir, tentar, avisar } = useApp();
  const [filtro, setFiltro] = useState<Alerta | null>(null);
  const [texto, setTexto] = useState('');
  const [ordem, setOrdem] = useState<{ coluna: Coluna; crescente: boolean }>({ coluna: 'ultimoCommit', crescente: false });
  const [buscando, setBuscando] = useState(false);
  const [visao, setVisao] = useState<'escritorio' | 'tabela'>(() => (localStorage.getItem('visao-geral') === 'tabela' ? 'tabela' : 'escritorio'));
  const verComo = (nova: typeof visao) => { localStorage.setItem('visao-geral', nova); setVisao(nova); };
  const { repos } = panorama;
  const menuProjeto = useMenuProjeto();
  useMenuDaTela(() => [
    { nome: tx('Fetch em todos'), desligado: buscando, acao: () => void fetchTodos() },
    { nome: tx('Atualizar'), desligado: carregando, acao: () => void atualizar() },
    '-',
    { nome: tx('Ver o escritório'), desligado: visao === 'escritorio', acao: () => verComo('escritorio') },
    { nome: tx('Ver a tabela'), desligado: visao === 'tabela', acao: () => verComo('tabela') },
  ]);

  const testes: Record<Alerta, (r: Repo) => boolean> = {
    commit: semCommit,
    push: (r) => r.semPush > 0,
    remoto: (r) => !r.remoto && !r.erro,
    parado: (r) => estaParado(r, config.diasParado),
    notas: (r) => r.notasPendentes > 0 || !!r.notasProblema,
  };

  const combina = (r: Repo) => {
    const t = texto.trim().toLowerCase();
    return (!filtro || testes[filtro](r)) && (!t || r.nome.toLowerCase().includes(t) || r.caminho.toLowerCase().includes(t));
  };

  const lista = useMemo(() => {
    const fator = ordem.crescente ? 1 : -1;
    return repos
      .filter(combina)
      .sort((a, b) => {
        const x = a[ordem.coluna] ?? 0;
        const y = b[ordem.coluna] ?? 0;
        const c = typeof x === 'string' ? x.localeCompare(y as string, local()) : x - (y as number);
        return c * fator || a.nome.localeCompare(b.nome, local());
      });
  }, [repos, filtro, texto, ordem, config.diasParado]);

  async function fetchTodos() {
    setBuscando(true);
    await tentar(async () => {
      const falhas = await api.fetchTodos();
      await atualizar();
      if (falhas.length) avisar(tx('Fetch falhou em {0}: {1}', falhas.length, falhas.join(' | ').slice(0, 300)), 'error');
      else avisar(tx('Fetch concluído'), 'success');
    });
    setBuscando(false);
  }

  const soma = (f: (r: Repo) => number) => repos.reduce((s, r) => s + f(r), 0);
  const totais = [
    [tx('Repositórios'), repos.length],
    [tx('Commits'), soma((r) => r.commits)],
    [tx('Tarefas abertas'), soma((r) => r.tarefasAbertas)],
    [tx('Anotações'), soma((r) => r.notas)],
  ] as const;

  const alertas: [Alerta, string, typeof Edit16Regular][] = [
    ['commit', tx('Sem commit'), Edit16Regular],
    ['push', tx('Sem push'), CloudArrowUp16Regular],
    ['remoto', tx('Sem remoto'), CloudDismiss16Regular],
    ['parado', tx('Parados há {0}+ dias', config.diasParado), Clock16Regular],
  ];
  // Só aparece para quem usa a ButureGitNotes.
  if (repos.some((r) => r.notasNoRepo)) alertas.push(['notas', tx('Notas por enviar'), Note16Regular]);

  const cabecalho = (coluna: Coluna, nome: string, largura?: number) => (
    <TableHeaderCell
      style={largura ? { width: largura } : undefined}
      sortDirection={ordem.coluna === coluna ? (ordem.crescente ? 'ascending' : 'descending') : undefined}
      onClick={() => setOrdem({ coluna, crescente: ordem.coluna === coluna ? !ordem.crescente : coluna === 'nome' })}
    >
      {nome}
    </TableHeaderCell>
  );

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho">
        <h1>{tx('Visão geral')}</h1>
        {(carregando || buscando) && <Spinner size="tiny" aria-label={tx('Atualizando')} />}
        <div className="ver-como" role="group" aria-label={tx('Ver como')}>
          <ToggleButton appearance={visao === 'escritorio' ? 'primary' : 'subtle'} checked={visao === 'escritorio'} onClick={() => verComo('escritorio')}>{tx('Escritório')}</ToggleButton>
          <ToggleButton appearance={visao === 'tabela' ? 'primary' : 'subtle'} checked={visao === 'tabela'} onClick={() => verComo('tabela')}>{tx('Tabela')}</ToggleButton>
        </div>
        <Button appearance="subtle" icon={<ArrowDownload20Regular />} disabled={buscando} title={tx('Baixa as novidades dos remotos, sem mexer nos seus arquivos')} onClick={() => void fetchTodos()}>
          {tx('Fetch em todos')}
        </Button>
        <Button appearance="subtle" icon={<ArrowSync20Regular />} disabled={carregando} onClick={() => void atualizar()}>{tx('Atualizar')}</Button>
      </div>

      <dl className="totais">
        {totais.map(([nome, valor]) => (
          <div key={nome}>
            <dt>{nome}</dt>
            <dd>{numero(valor)}</dd>
          </div>
        ))}
      </dl>

      <div className="cartoes" data-guia="visao" role="group" aria-label={tx('Filtrar por alerta')}>
        {alertas.map(([chave, nome, Icone]) => {
          const n = repos.filter(testes[chave]).length;
          return (
            <button className="cartao" key={chave} aria-pressed={filtro === chave} onClick={() => setFiltro(filtro === chave ? null : chave)}>
              <span className="nome"><Icone className={n ? 'icone-alerta' : undefined} />{nome}</span>
              <span className="valor">{n}</span>
            </button>
          );
        })}
      </div>

      {panorama.orfaos.map((o) => <ProjetoOrfao key={o.id} orfao={o} />)}

      <div className="linha-flex">
        <SearchBox placeholder={tx('Filtrar repositórios')} value={texto} onChange={(_, d) => setTexto(d.value)} />
        <span className="fraco">{tx('{0} de {1}', lista.length, repos.length)}</span>
      </div>

      {visao === 'escritorio' ? <Escritorio repos={repos} combina={combina} filtrando={!!filtro || !!texto.trim()} /> : (
      <div className="painel tabela">
        <Table sortable aria-label={tx('Repositórios')} style={{ tableLayout: 'fixed' }}>
          <TableHeader>
            <TableRow>
              {cabecalho('nome', tx('Repositório'))}
              <TableHeaderCell style={{ width: 130 }}>{tx('Branch')}</TableHeaderCell>
              {cabecalho('commits', tx('Commits'), 90)}
              {cabecalho('ultimoCommit', tx('Último commit'), 130)}
              {cabecalho('alteracoes', tx('Alterações'), 100)}
              {cabecalho('semPush', tx('Sem push'), 100)}
              {cabecalho('aRevisar', tx('A revisar'), 90)}
              {cabecalho('tarefasAbertas', tx('Tarefas'), 80)}
              {cabecalho('notas', tx('Notas'), 70)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.map((r) => (
              <TableRow
                key={r.id} className="linha" tabIndex={0}
                onContextMenu={(e) => abrirMenu(e, menuProjeto(r))}
                onClick={() => ir({ tela: 'projeto', id: r.id, aba: 'resumo' })}
                onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && ir({ tela: 'projeto', id: r.id, aba: 'resumo' })}
              >
                <TableCell>
                  <div className="linha-flex" style={{ flexWrap: 'nowrap' }}>
                    <Button
                      appearance="transparent" size="small"
                      aria-label={r.favorito ? tx('Tirar {0} dos favoritos', r.nome) : tx('Favoritar {0}', r.nome)}
                      icon={r.favorito ? <Star16Filled /> : <Star16Regular />}
                      onClick={(e) => { e.stopPropagation(); void tentar(async () => { await api.marcar(r.id, 'favorito', !r.favorito); await atualizar(); }); }}
                    />
                    <span className="nome-repo">
                      <span className="nome-e-ia"><span className="corta">{r.nome}</span><SelosIA projeto={r.id} /></span>
                      <span className="fraco corta" title={r.caminho}>{r.caminho}</span>
                    </span>
                  </div>
                </TableCell>
                <TableCell><span className="corta">{r.branch ?? tx('HEAD solto')}</span></TableCell>
                <TableCell>
                  {r.erro ? <Badge color="danger" appearance="tint" title={r.erro}>{tx('Erro')}</Badge> : r.commits === 0 ? <Badge color="warning" appearance="tint">{tx('Nenhum')}</Badge> : numero(r.commits)}
                </TableCell>
                <TableCell>{haQuanto(r.ultimoCommit)}</TableCell>
                <TableCell>{r.alteracoes ? <Badge color="warning" appearance="tint">{r.alteracoes}</Badge> : '0'}</TableCell>
                <TableCell>
                  {!r.remoto ? <Badge color="danger" appearance="tint">{tx('Sem remoto')}</Badge> : r.semPush ? <Badge color="warning" appearance="tint">{r.semPush}</Badge> : '0'}
                </TableCell>
                <TableCell>
                  {r.aRevisar ? (
                    <Button
                      size="small" title={tx('Ver os commits que você ainda não revisou')} aria-label={tx('Revisar {0} commit(s) de {1}', r.aRevisar, r.nome)}
                      onClick={(e) => { e.stopPropagation(); ir({ tela: 'projeto', id: r.id, aba: 'commits', revisar: true }); }}
                    >
                      {r.aRevisar}
                    </Button>
                  ) : '0'}
                </TableCell>
                <TableCell>{r.tarefasAbertas}</TableCell>
                <TableCell>{r.notas}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {lista.length === 0 && <div className="vazio"><CenaVazia cena="lupa">{repos.length ? tx('Nenhum repositório com esse filtro.') : tx('Nenhum repositório encontrado. Confira as pastas em Configurações.')}</CenaVazia></div>}
      </div>
      )}
    </div>
  );
}
