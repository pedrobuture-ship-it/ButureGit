import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from 'react';
import {
  Button, Dropdown, Field, Input, MessageBar, MessageBarActions, MessageBarBody, Option, Tab, TabList, Textarea,
} from '@fluentui/react-components';
import { DatePicker } from '@fluentui/react-datepicker-compat';
import { BranchCompare16Regular, Bot20Regular, Delete20Regular, DocumentText20Regular, Image20Regular, Save20Regular } from '@fluentui/react-icons';
import { api, mensagemDe, type Falha } from '../api';
import { useApp } from '../contexto';
import type { Edicao, Item, Prioridade, Repo, Status, Tipo } from '../tipos';
import { dataDe, isoDe, paraBase64, PRIORIDADES, STATUS } from '../util';
import { Markdown } from './Markdown';
import { tocar } from '../sons';

const TEXTOS_DATA = {
  days: ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'],
  shortDays: ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'],
  months: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  shortMonths: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
  goToToday: 'Ir para hoje',
};

const paraEdicao = (i: Item | null): Edicao => ({
  titulo: i?.titulo ?? '',
  prioridade: i?.prioridade ?? 'media',
  status: i?.status ?? 'a-fazer',
  prazo: i?.prazo ?? null,
  branch: i?.branch ?? null,
  corpo: (i?.corpo ?? '').replace(/\n+$/, ''),
});

interface Props {
  repo: Repo;
  tipo: Tipo;
  /** `null` para um item novo. */
  item: Item | null;
  /** O arquivo deste item sumiu do disco. */
  sumiu: boolean;
  aoSalvar: (item: Item) => void;
  aoExcluir: () => void;
  /** Como um item novo já começa preenchido. */
  inicial?: Partial<Edicao>;
  /** Mais botões ao lado de Salvar. */
  acoes?: ReactNode;
  /** Troca o jeito de ir a um commit (sem `hash`, à lista). */
  aoVerCommit?: (hash?: string) => void;
}

export function Editor({ repo, tipo, item, sumiu, aoSalvar, aoExcluir, inicial, acoes, aoVerCommit }: Props) {
  const { tentar, avisar, perguntar, marcarSujo, atualizar, ir } = useApp();
  const [base, setBase] = useState<Item | null>(item);
  const [rascunho, setRascunho] = useState<Edicao>(() => ({ ...paraEdicao(item), ...(item ? undefined : inicial) }));
  const vazia = useRef(rascunho).current;
  const verCommit = aoVerCommit ?? ((commit?: string) => void ir({ tela: 'projeto', id: repo.id, aba: 'commits', commit }));
  const [conflito, setConflito] = useState<Item | null>(null);
  const [modo, setModo] = useState<'editar' | 'ver'>(item?.corpo.trim() ? 'ver' : 'editar');
  const [soltando, setSoltando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const arquivos = useRef<HTMLInputElement>(null);

  const sujo = JSON.stringify(rascunho) !== JSON.stringify(base ? paraEdicao(base) : vazia);
  const invalido = !!base?.aviso;

  useEffect(() => marcarSujo(sujo), [sujo, marcarSujo]);
  useEffect(() => () => marcarSujo(false), [marcarSujo]);

  // O arquivo mudou no disco: recarrega, ou pergunta se houver edição pendente.
  useEffect(() => {
    if (!item || item.versao === base?.versao) return;
    if (sujo) {
      setConflito(item);
    } else {
      setBase(item);
      setRascunho(paraEdicao(item));
      setConflito(null);
    }
  }, [item?.versao]);

  const mudar = (parte: Partial<Edicao>) => setRascunho((r) => ({ ...r, ...parte }));

  async function salvar(versao = base?.versao) {
    if (ocupado || invalido) return;
    setOcupado(true);
    try {
      const salvo = base
        ? await api.salvar(repo.id, tipo, base.arquivo, rascunho, versao!)
        : await api.criar(repo.id, tipo, rascunho);
      setBase(salvo);
      setRascunho(paraEdicao(salvo));
      setConflito(null);
      marcarSujo(false);
      aoSalvar(salvo);
      avisar('Salvo', 'success');
      void atualizar();
    } catch (e) {
      const atual = (e as Falha)?.atual;
      if (atual) setConflito(atual);
      else avisar(mensagemDe(e), 'error');
    } finally {
      setOcupado(false);
    }
  }

  async function excluir() {
    if (!base) return;
    const ok = await perguntar({ titulo: `Excluir ${tipo}?`, texto: `"${base.titulo}" vai para a lixeira.`, confirmar: 'Excluir' });
    if (ok && (await tentar(() => api.excluir(repo.id, tipo, base.arquivo), 'Movido para a lixeira'))) {
      tocar('papel');
      marcarSujo(false);
      aoExcluir();
      void atualizar();
    }
  }

  function inserir(texto: string) {
    const campo = area.current;
    setRascunho((r) => {
      const inicio = campo?.selectionStart ?? r.corpo.length;
      const fim = campo?.selectionEnd ?? r.corpo.length;
      return { ...r, corpo: r.corpo.slice(0, inicio) + texto + r.corpo.slice(fim) };
    });
  }

  async function anexar(lista: File[]) {
    for (const arquivo of lista) {
      await tentar(async () => {
        const link = await api.anexar(repo.id, arquivo.name || 'colada.png', await paraBase64(arquivo));
        const nome = (arquivo.name || 'imagem').replace(/[[\]]/g, '');
        inserir(`![${nome}](${link})\n`);
      }, 'Imagem anexada');
    }
  }

  function colar(e: ClipboardEvent<HTMLTextAreaElement>) {
    const imagens = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/'));
    if (imagens.length) {
      e.preventDefault();
      void anexar(imagens);
    } else if (!e.clipboardData.getData('text/plain')) {
      // Algumas versões da webview não entregam a imagem no evento.
      e.preventDefault();
      void tentar(async () => inserir(`![imagem](${await api.colarImagem(repo.id)})\n`), 'Imagem anexada');
    }
  }

  function soltar(e: DragEvent) {
    e.preventDefault();
    setSoltando(false);
    const imagens = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
    if (imagens.length) void anexar(imagens);
    else avisar('Arraste um arquivo de imagem.', 'info');
  }

  const branches = repo.branches.map((b) => b.nome);
  const opcoesBranch = rascunho.branch && !branches.includes(rascunho.branch) ? [rascunho.branch, ...branches] : branches;

  return (
    <section
      className={soltando ? 'painel editor soltando' : 'painel editor'}
      aria-label={tipo === 'tarefa' ? 'Editar tarefa' : 'Editar nota'}
      onDragOver={(e) => { e.preventDefault(); setSoltando(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSoltando(false); }}
      onDrop={soltar}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          void salvar();
        }
      }}
    >
      {invalido && (
        <MessageBar intent="warning">
          <MessageBarBody>{base!.aviso}. O app não vai sobrescrever este arquivo; corrija-o no editor de texto.</MessageBarBody>
        </MessageBar>
      )}
      {sumiu && base && (
        <MessageBar intent="warning">
          <MessageBarBody>Este arquivo foi removido do disco. Copie o que precisar antes de sair.</MessageBarBody>
        </MessageBar>
      )}
      {conflito && (
        <MessageBar intent="warning" layout="multiline">
          <MessageBarBody>O arquivo mudou no disco enquanto você editava. Qual versão fica?</MessageBarBody>
          <MessageBarActions>
            <Button size="small" onClick={() => { setBase(conflito); setRascunho(paraEdicao(conflito)); setConflito(null); }}>Usar a do disco</Button>
            <Button size="small" onClick={() => void salvar(conflito.versao)}>Manter a minha</Button>
          </MessageBarActions>
        </MessageBar>
      )}

      <Field label="Título" required>
        <Input value={rascunho.titulo} disabled={invalido} autoFocus={!item} onChange={(_, d) => mudar({ titulo: d.value })} />
      </Field>

      <div className="campos">
        {tipo === 'tarefa' && (
          <>
            <Field label="Prioridade">
              <Dropdown
                disabled={invalido}
                value={PRIORIDADES.find((p) => p.valor === rascunho.prioridade)?.nome}
                selectedOptions={[rascunho.prioridade]}
                onOptionSelect={(_, d) => mudar({ prioridade: d.optionValue as Prioridade })}
              >
                {PRIORIDADES.map((p) => <Option key={p.valor} value={p.valor}>{p.nome}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Status">
              <Dropdown
                disabled={invalido}
                value={STATUS.find((s) => s.valor === rascunho.status)?.nome}
                selectedOptions={[rascunho.status]}
                onOptionSelect={(_, d) => mudar({ status: d.optionValue as Status })}
              >
                {STATUS.map((s) => <Option key={s.valor} value={s.valor}>{s.nome}</Option>)}
              </Dropdown>
            </Field>
            <Field label="Prazo">
              <DatePicker
                disabled={invalido}
                placeholder="Sem prazo"
                value={rascunho.prazo ? dataDe(rascunho.prazo) : null}
                formatDate={(d) => d?.toLocaleDateString('pt-BR') ?? ''}
                onSelectDate={(d) => mudar({ prazo: d ? isoDe(d) : null })}
                strings={TEXTOS_DATA}
              />
              {rascunho.prazo && <Button size="small" appearance="transparent" onClick={() => mudar({ prazo: null })}>Remover prazo</Button>}
            </Field>
          </>
        )}
        <Field label="Branch">
          <Dropdown
            disabled={invalido}
            value={rascunho.branch ?? 'Nenhuma'}
            selectedOptions={[rascunho.branch ?? '']}
            onOptionSelect={(_, d) => mudar({ branch: d.optionValue || null })}
          >
            <Option value="">Nenhuma</Option>
            {opcoesBranch.map((b) => <Option key={b} value={b} text={b}>{branches.includes(b) ? b : `${b} (removida)`}</Option>)}
          </Dropdown>
        </Field>
      </div>

      <div className="linha-flex">
        <TabList size="small" selectedValue={modo} onTabSelect={(_, d) => setModo(d.value as 'editar' | 'ver')}>
          <Tab value="editar">Escrever</Tab>
          <Tab value="ver">Visualizar</Tab>
        </TabList>
        <Button size="small" appearance="subtle" icon={<Image20Regular />} disabled={invalido} onClick={() => arquivos.current?.click()}>
          Anexar imagem
        </Button>
        <input
          ref={arquivos} type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden
          onChange={(e) => { void anexar([...(e.target.files ?? [])]); e.target.value = ''; }}
        />
      </div>
      {modo === 'editar' ? (
        <Textarea
          resize="vertical" disabled={invalido}
          aria-label={tipo === 'tarefa' ? 'Descrição' : 'Texto da nota'}
          placeholder="Markdown. Cole um print com Ctrl+V ou arraste uma imagem para cá."
          value={rascunho.corpo}
          textarea={{ ref: area, onPaste: colar }}
          onChange={(_, d) => mudar({ corpo: d.value })}
        />
      ) : (
        <Markdown projeto={repo.id} texto={rascunho.corpo} />
      )}

      {tipo === 'tarefa' && base && (
        <div className="commits-da-tarefa" role="group" aria-label="Commits desta tarefa">
          <span className="rotulo-campo">Commits</span>
          {base.commits.map((c) => (
            <button key={c.hash} className="commit-ligado" title="Ver as mudanças deste commit" onClick={() => verCommit(c.hash)}>
              <BranchCompare16Regular />
              <code className="hash">{c.hash.slice(0, 7)}</code>
              <span className="corta">{c.titulo || 'Ver commit'}</span>
            </button>
          ))}
          {base.commits.length === 0 && (
            <span className="fraco">
              Nenhum ainda. <button className="ligacao-texto" onClick={() => verCommit()}>Abra os commits</button> e arraste esta tarefa até o que a resolveu.
            </span>
          )}
        </div>
      )}

      <div className="linha-flex">
        <Button appearance="primary" icon={<Save20Regular />} disabled={invalido || ocupado || !rascunho.titulo.trim() || (!!base && !sujo)} onClick={() => void salvar()}>
          {base ? 'Salvar' : 'Criar'}
        </Button>
        {acoes}
        {base && (
          <>
            <Button icon={<Bot20Regular />} disabled={sujo} title={sujo ? 'Salve antes de copiar' : 'Copia um pedido pronto para a sua IA'}
              onClick={() => void tentar(() => api.copiarParaIa(repo.id, tipo, base.arquivo), 'Pedido copiado')}>
              Copiar para IA
            </Button>
            <Button icon={<DocumentText20Regular />} onClick={() => void tentar(() => api.abrirItem(repo.id, tipo, base.arquivo))}>Abrir arquivo</Button>
            <Button appearance="subtle" icon={<Delete20Regular />} onClick={() => void excluir()}>Excluir</Button>
          </>
        )}
      </div>
    </section>
  );
}
