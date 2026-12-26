import { CenaVazia } from '../componentes/CenaVazia';
import { useEffect, useState } from 'react';
import { Dropdown, Option } from '@fluentui/react-components';
import { api } from '../api';
import { SelosTarefa } from '../componentes/Selos';
import { abrirMenu, useMenuDaTela } from '../menus/base';
import { useMenuItem } from '../menus/tarefa';
import { useApp } from '../contexto';
import type { Item, Tudo } from '../tipos';
import { isoDe, ordenarTarefas, PRIORIDADES, STATUS } from '../util';
import { tx } from '../i18n';

export function Tarefas() {
  const { revisao, panorama, tentar, ir, avisar } = useApp();
  const [tudo, setTudo] = useState<Tudo | null>(null);
  const [status, setStatus] = useState('abertas');
  const [prioridade, setPrioridade] = useState('');
  const [projeto, setProjeto] = useState('');
  const menuItem = useMenuItem();
  const recarregar = () => void tentar(async () => setTudo(await api.todasTarefas()));
  useMenuDaTela(() => [{ nome: tx('Atualizar'), acao: recarregar }]);

  useEffect(() => {
    void tentar(async () => setTudo(await api.todasTarefas()));
  }, [revisao, tentar]);

  if (!tudo) return null;
  const nomeDe = (id: string) => tudo.projetos.find((p) => p.id === id)?.nome ?? id;
  const filtradas = tudo.tarefas
    .filter((t) => (status === 'todas' ? true : status === 'abertas' ? t.status !== 'feita' : t.status === status))
    .filter((t) => !prioridade || t.prioridade === prioridade)
    .filter((t) => !projeto || t.projeto === projeto)
    .sort(ordenarTarefas);

  const hoje = isoDe(new Date());
  const grupos: [string, (t: Item) => boolean][] = [
    [tx('Atrasadas'), (t) => t.status !== 'feita' && !!t.prazo && t.prazo < hoje],
    [tx('Hoje'), (t) => t.status !== 'feita' && t.prazo === hoje],
    [tx('Próximas'), (t) => t.status !== 'feita' && !!t.prazo && t.prazo > hoje],
    [tx('Sem prazo'), (t) => t.status !== 'feita' && !t.prazo],
    [tx('Feitas'), (t) => t.status === 'feita'],
  ];

  const comTarefas = tudo.projetos.filter((p) => tudo.tarefas.some((t) => t.projeto === p.id));
  const nomeStatus: Record<string, string> = { abertas: tx('Abertas'), todas: tx('Todas'), ...Object.fromEntries(STATUS.map((s) => [s.valor, s.nome])) };

  function abrir(t: Item) {
    if (!panorama.repos.some((r) => r.id === t.projeto)) {
      avisar(tx('Este repositório não está na lista (oculto ou movido). Veja a Visão geral ou as Configurações.'), 'info');
      return;
    }
    ir({ tela: 'projeto', id: t.projeto, aba: 'tarefas', arquivo: t.arquivo });
  }

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho"><h1>{tx('Tarefas')}</h1></div>
      <div className="linha-flex">
        <Dropdown aria-label={tx('Status')} value={nomeStatus[status]} selectedOptions={[status]} onOptionSelect={(_, d) => setStatus(d.optionValue!)}>
          {Object.entries(nomeStatus).map(([v, n]) => <Option key={v} value={v}>{n}</Option>)}
        </Dropdown>
        <Dropdown aria-label={tx('Prioridade')} value={PRIORIDADES.find((p) => p.valor === prioridade)?.nome ?? tx('Toda prioridade')} selectedOptions={[prioridade]} onOptionSelect={(_, d) => setPrioridade(d.optionValue ?? '')}>
          <Option value="">{tx('Toda prioridade')}</Option>
          {PRIORIDADES.map((p) => <Option key={p.valor} value={p.valor}>{p.nome}</Option>)}
        </Dropdown>
        <Dropdown aria-label={tx('Projeto')} value={projeto ? nomeDe(projeto) : tx('Todos os projetos')} selectedOptions={[projeto]} onOptionSelect={(_, d) => setProjeto(d.optionValue ?? '')}>
          <Option value="">{tx('Todos os projetos')}</Option>
          {comTarefas.map((p) => <Option key={p.id} value={p.id}>{p.nome}</Option>)}
        </Dropdown>
      </div>

      {filtradas.length === 0 && (
        <div className="painel vazio">
          <CenaVazia cena={tudo.tarefas.length ? 'lupa' : 'folga'}>{tudo.tarefas.length ? tx('Nada com esses filtros.') : tx('Nenhuma tarefa ainda. Abra um repositório e crie a primeira.')}</CenaVazia>
        </div>
      )}
      {grupos.map(([nome, teste]) => {
        const doGrupo = filtradas.filter(teste);
        if (!doGrupo.length) return null;
        return (
          <section key={nome}>
            <h2 style={{ fontSize: 16, margin: '0 0 8px' }}>{nome} <span className="fraco">{doGrupo.length}</span></h2>
            <div className="painel lista">
              {doGrupo.map((t) => (
                <button key={`${t.projeto}/${t.arquivo}`} className={t.status === 'feita' ? 'item feita' : 'item'} onClick={() => abrir(t)}
                  onContextMenu={(e) => abrirMenu(e, menuItem(t, { comProjeto: true, depois: recarregar }))}>
                  <span className="nome-item">{t.titulo} <span className="fraco">· {nomeDe(t.projeto)}</span></span>
                  <SelosTarefa tarefa={t} />
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
