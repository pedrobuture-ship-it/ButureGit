import { CenaVazia } from '../componentes/CenaVazia';
import { useEffect, useState } from 'react';
import { SearchBox } from '@fluentui/react-components';
import { api } from '../api';
import { abrirMenu } from '../menus/base';
import { useMenuProjeto } from '../menus/projeto';
import { useMenuItem } from '../menus/tarefa';
import { useApp } from '../contexto';
import type { Item } from '../tipos';
import { tx } from '../i18n';

export function Busca({ inicial = '' }: { inicial?: string }) {
  const { panorama, ir, tentar, revisao } = useApp();
  const [consulta, setConsulta] = useState(inicial);
  const menuProjeto = useMenuProjeto();
  const menuItem = useMenuItem();
  const [itens, setItens] = useState<Item[]>([]);
  const texto = consulta.trim().toLowerCase();

  useEffect(() => {
    let vivo = true;
    const espera = window.setTimeout(() => {
      void tentar(async () => {
        const achados = texto ? await api.buscar(texto) : [];
        if (vivo) setItens(achados);
      });
    }, 200);
    return () => { vivo = false; window.clearTimeout(espera); };
  }, [texto, revisao, tentar]);

  const repos = texto ? panorama.repos.filter((r) => `${r.nome} ${r.caminho}`.toLowerCase().includes(texto)) : [];
  const disponivel = (id: string) => panorama.repos.some((r) => r.id === id);

  return (
    <div className="pagina" data-guia="pagina">
      <div className="cabecalho"><h1>{tx('Busca')}</h1></div>
      <SearchBox autoFocus size="large" placeholder={tx('Repositórios, tarefas e notas')} value={consulta} onChange={(_, d) => setConsulta(d.value)} style={{ maxWidth: 560 }} />
      {texto && !repos.length && !itens.length && <div className="painel vazio"><CenaVazia cena="lupa">{tx('Nada encontrado.')}</CenaVazia></div>}
      {repos.length > 0 && (
        <div className="painel lista">
          {repos.map((r) => (
            <button key={r.id} className="item" onClick={() => ir({ tela: 'projeto', id: r.id, aba: 'resumo' })} onContextMenu={(e) => abrirMenu(e, menuProjeto(r))}>
              <span>{r.nome}</span>
              <span className="fraco">{tx('Repositório · {0}', r.caminho)}</span>
            </button>
          ))}
        </div>
      )}
      {itens.length > 0 && (
        <div className="painel lista">
          {itens.map((i) => (
            <button
              key={`${i.projeto}/${i.tipo}/${i.arquivo}`} className="item" disabled={!disponivel(i.projeto)}
              onContextMenu={(e) => abrirMenu(e, menuItem(i, { comProjeto: true }))}
              onClick={() => ir({ tela: 'projeto', id: i.projeto, aba: i.tipo === 'tarefa' ? 'tarefas' : 'notas', arquivo: i.arquivo })}
            >
              <span>{i.titulo}</span>
              <span className="fraco">{i.tipo === 'tarefa' ? tx('Tarefa') : tx('Nota')} · {i.projeto}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
