import { CenaVazia } from '../componentes/CenaVazia';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, MessageBar, MessageBarBody, Select, Spinner, Tab, TabList, Textarea, Tooltip } from '@fluentui/react-components';
import { ArrowClockwise16Regular, ArrowUp16Regular } from '@fluentui/react-icons';
import { api, mensagemDe, type Falha } from '../api';
import { Diff } from '../componentes/Diff';
import { abrirMenu, useMenuDaTela } from '../menus/base';
import { useMenuArquivo } from '../menus/arquivo';
import { useApp } from '../contexto';
import type { Alteracoes as Situacao, Item, Mudanca, Repo } from '../tipos';
import { ordenarTarefas } from '../util';
import { tx } from '../i18n';

const NOMES: Record<string, string> = { get A() { return tx('adicionado'); }, get M() { return tx('alterado'); }, get D() { return tx('removido'); }, get R() { return tx('renomeado'); }, get C() { return tx('copiado'); }, get T() { return tx('tipo alterado'); }, get U() { return tx('em conflito'); } };
const INTERVALO = 3000;
const MAXIMO = 500;

interface Rascunho {
  mensagem: string;
  marcados: string[];
  tarefa: string;
  concluir: boolean;
}

/** Trocar de aba ou de projeto não perde o que já foi escrito e marcado. */
const rascunhos = new Map<string, Rascunho>();

export function Alteracoes({ repo, aoPush }: { repo: Repo; aoPush: () => void }) {
  const { tentar, atualizar, avisar } = useApp();
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const [erro, setErro] = useState('');
  const [tarefas, setTarefas] = useState<Item[]>([]);
  const [aberto, setAberto] = useState('');
  const [gravando, setGravando] = useState(false);
  const [lados, setLados] = useState(() => localStorage.getItem('diff-lados') === '1');
  useEffect(() => localStorage.setItem('diff-lados', lados ? '1' : '0'), [lados]);
  const [rascunho, setRascunho] = useState<Rascunho>(() => rascunhos.get(repo.id) ?? { mensagem: '', marcados: [], tarefa: '', concluir: true });
  const mudar = (parte: Partial<Rascunho>) => setRascunho((r) => {
    const novo = { ...r, ...parte };
    rascunhos.set(repo.id, novo);
    return novo;
  });

  const menuArquivo = useMenuArquivo(repo.id);
  const ultima = useRef('');
  const ler = useCallback(async () => {
    try {
      const nova = await api.alteracoes(repo.id);
      // Só redesenha quando algo mudou.
      const texto = JSON.stringify(nova);
      if (texto !== ultima.current) {
        ultima.current = texto;
        setSituacao(nova);
      }
      setErro('');
    } catch (e) {
      setErro(mensagemDe(e));
    }
  }, [repo.id]);

  useEffect(() => {
    void ler();
    const relogio = setInterval(() => document.visibilityState === 'visible' && void ler(), INTERVALO);
    return () => clearInterval(relogio);
  }, [ler]);

  const carregarTarefas = useCallback(() => api.itens(repo.id, 'tarefa').then((l) => setTarefas(l.filter((t) => !t.aviso).sort(ordenarTarefas)), () => {}), [repo.id]);
  useEffect(() => void carregarTarefas(), [carregarTarefas]);

  useMenuDaTela(() => [
    { nome: tx('Ler de novo'), acao: () => void ler() },
    { nome: tx('Marcar todos'), desligado: !situacao?.arquivos.length, acao: () => mudar({ marcados: situacao!.arquivos.map((a) => a.caminho) }) },
    { nome: tx('Desmarcar'), desligado: !rascunho.marcados.length, acao: () => mudar({ marcados: [] }) },
  ], 2);

  if (erro && !situacao) return <div className="painel vazio">{erro}</div>;
  if (!situacao) return <div className="vazio"><Spinner size="tiny" label={tx('Olhando o que mudou…')} /></div>;

  const arquivos = situacao.arquivos;
  const marcados = arquivos.filter((a) => rascunho.marcados.includes(a.caminho));
  const todos = marcados.length === arquivos.length && arquivos.length > 0 ? true : marcados.length ? 'mixed' : false;
  const atual = arquivos.find((a) => a.caminho === aberto) ?? arquivos[0];
  const abertas = tarefas.filter((t) => t.status !== 'feita');
  const tarefa = abertas.find((t) => t.arquivo === rascunho.tarefa);
  const acompanha = repo.branches.find((b) => b.nome === repo.branch)?.upstream;
  const pode = !gravando && !situacao.impedimento && marcados.length > 0 && rascunho.mensagem.trim() !== '';

  const marcar = (m: Mudanca, sim: boolean) =>
    mudar({ marcados: sim ? [...rascunho.marcados, m.caminho] : rascunho.marcados.filter((c) => c !== m.caminho) });

  async function commit() {
    setGravando(true);
    await tentar(async () => {
      const hash = await api.commitar(repo.id, marcados.map((m) => m.caminho), rascunho.mensagem);
      mudar({ mensagem: '', marcados: [], tarefa: '' });
      let texto = tx('Commit {0} feito', hash.slice(0, 7));
      if (tarefa) {
        // O commit já está feito: se ligar falhar, avisa sem desfazer nada.
        try {
          const ligar = (versao: string) => api.ligarCommits(repo.id, tarefa.arquivo, versao, [hash], rascunho.concluir);
          await ligar(tarefa.versao).catch((e) => {
            const nova = (e as Falha)?.atual;
            if (!nova) throw e;
            return ligar(nova.versao);
          });
          texto += rascunho.concluir ? tx(' e tarefa “{0}” concluída', tarefa.titulo) : tx(' e ligado a “{0}”', tarefa.titulo);
        } catch (e) {
          avisar(tx('O commit foi feito, mas não consegui ligar a tarefa: {0}', mensagemDe(e)), 'error');
        }
      }
      avisar(texto, 'success');
    });
    await ler();
    await carregarTarefas();
    await atualizar();
    setGravando(false);
  }

  return (
    <div className="alteracoes">
      <section className="painel mudados" aria-label={tx('Arquivos alterados')}>
        <div className="mudados-topo">
          <Checkbox
            checked={todos} disabled={!arquivos.length} label={tx('{0} arquivo(s)', arquivos.length)}
            onChange={() => mudar({ marcados: todos === true ? [] : arquivos.map((a) => a.caminho) })}
          />
          <span style={{ flex: 1 }} />
          <Tooltip content={tx('Ler de novo')} relationship="label">
            <Button size="small" appearance="subtle" icon={<ArrowClockwise16Regular />} onClick={() => void ler()} />
          </Tooltip>
        </div>
        <div className="mudados-lista">
          {arquivos.length === 0 && <div className="vazio"><CenaVazia cena="varrendo" pequena>{tx('Nada para commitar: tudo está igual ao último commit.')}</CenaVazia></div>}
          {arquivos.slice(0, MAXIMO).map((a) => {
            const corte = a.caminho.lastIndexOf('/', a.caminho.length - 2) + 1;
            return (
              <div
                key={a.caminho} className="mudado"
                onContextMenu={(e) => abrirMenu(e, menuArquivo(a, {
                  verDiff: () => setAberto(a.caminho),
                  marcado: rascunho.marcados.includes(a.caminho),
                  marcar: (sim) => marcar(a, sim),
                  soEste: () => mudar({ marcados: [a.caminho] }),
                }))}
              >
                <Checkbox aria-label={tx('Incluir {0}', a.caminho)} checked={rascunho.marcados.includes(a.caminho)} onChange={(_, d) => marcar(a, d.checked === true)} />
                <button className="arquivo" aria-current={a.caminho === atual?.caminho} title={a.antigo ? `${a.antigo} → ${a.caminho}` : a.caminho} onClick={() => setAberto(a.caminho)}>
                  <span className={`situacao situacao-${a.situacao}`} role="img" aria-label={NOMES[a.situacao] ?? a.situacao}>{a.situacao}</span>
                  <span className="corta"><span>{a.caminho.slice(corte)}</span> <span className="fraco">{a.caminho.slice(0, corte)}</span></span>
                </button>
              </div>
            );
          })}
          {arquivos.length > MAXIMO && <div className="fraco">{tx('Mostrando {0} de {1}. “Marcar tudo” inclui todos.', MAXIMO, arquivos.length)}</div>}
        </div>
        <div className="caixa-commit">
          {situacao.impedimento && <MessageBar intent="warning" layout="multiline"><MessageBarBody>{situacao.impedimento}</MessageBarBody></MessageBar>}
          {marcados.some((m) => m.parcial) && <div className="fraco">{tx('Há arquivo preparado só em parte: o commit leva o arquivo inteiro.')}</div>}
          <Textarea
            aria-label={tx('Mensagem do commit')} placeholder={tx('Mensagem do commit')} resize="vertical" rows={3} value={rascunho.mensagem}
            onChange={(_, d) => mudar({ mensagem: d.value })}
            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && pode) { e.preventDefault(); void commit(); } }}
          />
          {abertas.length > 0 && (
            <Select aria-label={tx('Ligar a uma tarefa')} value={tarefa?.arquivo ?? ''} onChange={(_, d) => mudar({ tarefa: d.value })}>
              <option value="">{tx('Sem tarefa')}</option>
              {abertas.map((t) => <option key={t.arquivo} value={t.arquivo}>{t.titulo}</option>)}
            </Select>
          )}
          {tarefa && <Checkbox checked={rascunho.concluir} label={tx('Concluir a tarefa')} onChange={(_, d) => mudar({ concluir: d.checked === true })} />}
          <Button appearance="primary" disabled={!pode} onClick={() => void commit()}>
            {gravando ? tx('Fazendo commit…') : marcados.length ? tx('Commit de {0} arquivo(s)', marcados.length) : tx('Fazer commit')}
          </Button>
          {repo.remoto && (
            <Button icon={<ArrowUp16Regular />} disabled={gravando || !repo.branch || !repo.commits || (!!acompanha && !repo.semPush)} onClick={aoPush}>
              {repo.semPush ? tx('Fazer push ({0})', repo.semPush) : tx('Fazer push')}
            </Button>
          )}
        </div>
      </section>

      <section className="painel detalhe-diff" aria-label={tx('O que mudou')}>
        {atual ? (
          <>
            <div className="diff-titulo">
              <span className="corta" title={atual.caminho}>{atual.caminho}</span>
              <TabList size="small" selectedValue={lados ? 'lados' : 'unificado'} onTabSelect={(_, d) => setLados(d.value === 'lados')} aria-label={tx('Modo do diff')}>
                <Tab value="unificado">{tx('Unificado')}</Tab>
                <Tab value="lados">{tx('Lado a lado')}</Tab>
              </TabList>
            </div>
            <Diff key={atual.caminho} projeto={repo.id} aoTrocarModo={() => setLados(!lados)} arquivo={atual} lados={lados} versao={atual.versao + atual.situacao} carregar={(completo) => api.diffAlteracao(repo.id, atual.caminho, completo)} />
          </>
        ) : (
          <div className="vazio">{tx('Sem alterações para mostrar.')}</div>
        )}
      </section>
    </div>
  );
}
