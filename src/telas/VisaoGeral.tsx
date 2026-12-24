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
import { useApp } from '../contexto';
import type { Orfao, Repo } from '../tipos';
import { estaParado, haQuanto, semCommit } from '../util';

type Alerta = 'commit' | 'push' | 'remoto' | 'parado' | 'notas';
type Coluna = 'nome' | 'commits' | 'ultimoCommit' | 'alteracoes' | 'semPush' | 'aRevisar' | 'tarefasAbertas' | 'notas';

const numero = (n: number) => n.toLocaleString('pt-BR');

function ProjetoOrfao({ orfao }: { orfao: Orfao }) {
  const { panorama, tentar, atualizar } = useApp();
  const livres = panorama.repos.filter((r) => r.tarefasTotal === 0 && r.notas === 0);
  return (
    <MessageBar intent="warning" layout="multiline">
      <MessageBarBody>
        A pasta de <b>{orfao.nome}</b> ({orfao.caminho}) sumiu, mas as tarefas e notas continuam salvas. Se o repositório mudou de lugar, religue:
      </MessageBarBody>
      <MessageBarActions>
        <Dropdown
          aria-label={`Religar ${orfao.nome}`} placeholder="Escolher repositório"
          onOptionSelect={(_, d) => void tentar(async () => { await api.religar(orfao.id, d.optionValue!); await atualizar(); }, 'Religado')}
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
        const c = typeof x === 'string' ? x.localeCompare(y as string, 'pt-BR') : x - (y as number);
        return c * fator || a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [repos, filtro, texto, ordem, config.diasParado]);

  async function fetchTodos() {
    setBuscando(true);
    await tentar(async () => {
      const falhas = await api.fetchTodos();
      await atualizar();
      if (falhas.length) avisar(`Fetch falhou em ${falhas.length}: ${falhas.join(' | ').slice(0, 300)}`, 'error');
      else avisar('Fetch concluído', 'success');
    });
    setBuscando(false);
  }

  const soma = (f: (r: Repo) => number) => repos.reduce((s, r) => s + f(r), 0);
  const totais = [
    ['Repositórios', repos.length],
    ['Commits', soma((r) => r.commits)],
    ['Tarefas abertas', soma((r) => r.tarefasAbertas)],
    ['Anotações', soma((r) => r.notas)],
  ] as const;

  const alertas: [Alerta, string, typeof Edit16Regular][] = [
    ['commit', 'Sem commit', Edit16Regular],
    ['push', 'Sem push', CloudArrowUp16Regular],
    ['remoto', 'Sem remoto', CloudDismiss16Regular],
    ['parado', `Parados há ${config.diasParado}+ dias`, Clock16Regular],
  ];
  // Só aparece para quem usa a ButureGitNotes.
  if (repos.some((r) => r.notasNoRepo)) alertas.push(['notas', 'Notas por enviar', Note16Regular]);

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
        <h1>Visão geral</h1>
        {(carregando || buscando) && <Spinner size="tiny" aria-label="Atualizando" />}
        <div className="ver-como" role="group" aria-label="Ver como">
          <ToggleButton appearance={visao === 'escritorio' ? 'primary' : 'subtle'} checked={visao === 'escritorio'} onClick={() => verComo('escritorio')}>Escritório</ToggleButton>
          <ToggleButton appearance={visao === 'tabela' ? 'primary' : 'subtle'} checked={visao === 'tabela'} onClick={() => verComo('tabela')}>Tabela</ToggleButton>
        </div>
        <Button appearance="subtle" icon={<ArrowDownload20Regular />} disabled={buscando} title="Baixa as novidades dos remotos, sem mexer nos seus arquivos" onClick={() => void fetchTodos()}>
          Fetch em todos
        </Button>
        <Button appearance="subtle" icon={<ArrowSync20Regular />} disabled={carregando} onClick={() => void atualizar()}>Atualizar</Button>
      </div>

      <dl className="totais">
        {totais.map(([nome, valor]) => (
          <div key={nome}>
            <dt>{nome}</dt>
            <dd>{numero(valor)}</dd>
          </div>
        ))}
      </dl>

      <div className="cartoes" data-guia="visao" role="group" aria-label="Filtrar por alerta">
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
        <SearchBox placeholder="Filtrar repositórios" value={texto} onChange={(_, d) => setTexto(d.value)} />
        <span className="fraco">{lista.length} de {repos.length}</span>
      </div>

      {visao === 'escritorio' ? <Escritorio repos={repos} combina={combina} filtrando={!!filtro || !!texto.trim()} /> : (
      <div className="painel tabela">
        <Table sortable aria-label="Repositórios" style={{ tableLayout: 'fixed' }}>
          <TableHeader>
            <TableRow>
              {cabecalho('nome', 'Repositório')}
              <TableHeaderCell style={{ width: 130 }}>Branch</TableHeaderCell>
              {cabecalho('commits', 'Commits', 90)}
              {cabecalho('ultimoCommit', 'Último commit', 130)}
              {cabecalho('alteracoes', 'Alterações', 100)}
              {cabecalho('semPush', 'Sem push', 100)}
              {cabecalho('aRevisar', 'A revisar', 90)}
              {cabecalho('tarefasAbertas', 'Tarefas', 80)}
              {cabecalho('notas', 'Notas', 70)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lista.map((r) => (
              <TableRow
                key={r.id} className="linha" tabIndex={0}
                onClick={() => ir({ tela: 'projeto', id: r.id, aba: 'resumo' })}
                onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && ir({ tela: 'projeto', id: r.id, aba: 'resumo' })}
              >
                <TableCell>
                  <div className="linha-flex" style={{ flexWrap: 'nowrap' }}>
                    <Button
                      appearance="transparent" size="small"
                      aria-label={r.favorito ? `Tirar ${r.nome} dos favoritos` : `Favoritar ${r.nome}`}
                      icon={r.favorito ? <Star16Filled /> : <Star16Regular />}
                      onClick={(e) => { e.stopPropagation(); void tentar(async () => { await api.marcar(r.id, 'favorito', !r.favorito); await atualizar(); }); }}
                    />
                    <span className="nome-repo">
                      <span className="nome-e-ia"><span className="corta">{r.nome}</span><SelosIA projeto={r.id} /></span>
                      <span className="fraco corta" title={r.caminho}>{r.caminho}</span>
                    </span>
                  </div>
                </TableCell>
                <TableCell><span className="corta">{r.branch ?? 'HEAD solto'}</span></TableCell>
                <TableCell>
                  {r.erro ? <Badge color="danger" appearance="tint" title={r.erro}>Erro</Badge> : r.commits === 0 ? <Badge color="warning" appearance="tint">Nenhum</Badge> : numero(r.commits)}
                </TableCell>
                <TableCell>{haQuanto(r.ultimoCommit)}</TableCell>
                <TableCell>{r.alteracoes ? <Badge color="warning" appearance="tint">{r.alteracoes}</Badge> : '0'}</TableCell>
                <TableCell>
                  {!r.remoto ? <Badge color="danger" appearance="tint">Sem remoto</Badge> : r.semPush ? <Badge color="warning" appearance="tint">{r.semPush}</Badge> : '0'}
                </TableCell>
                <TableCell>
                  {r.aRevisar ? (
                    <Button
                      size="small" title="Ver os commits que você ainda não revisou" aria-label={`Revisar ${r.aRevisar} commit(s) de ${r.nome}`}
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
        {lista.length === 0 && <div className="vazio"><CenaVazia cena="lupa">{repos.length ? 'Nenhum repositório com esse filtro.' : 'Nenhum repositório encontrado. Confira as pastas em Configurações.'}</CenaVazia></div>}
      </div>
      )}
    </div>
  );
}
