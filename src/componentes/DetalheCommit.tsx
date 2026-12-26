import { useEffect, useState } from 'react';
import {
  Button, Menu, MenuItem, MenuList, MenuPopover, MenuTrigger, Popover, PopoverSurface, PopoverTrigger, Spinner, Tab, TabList, Textarea, ToggleButton, Tooltip,
} from '@fluentui/react-components';
import { BranchFork16Regular,
  ArrowMaximize16Regular, ArrowMinimize16Regular, CheckmarkCircle16Filled, CheckmarkCircle16Regular, ChevronDown16Regular, Comment16Regular, ChevronUp16Regular, Circle16Regular, Copy16Regular, LinkAdd16Regular, LinkDismiss16Regular, NoteAdd16Regular,
} from '@fluentui/react-icons';
import { api, mensagemDe } from '../api';
import { abrirMenu } from '../menus/base';
import { useMenuArquivo } from '../menus/arquivo';
import { useApp } from '../contexto';
import type { Arquivo, Detalhe, Item, Revisao } from '../tipos';
import { dataCurta, dataHora, ordenarTarefas } from '../util';
import { Diff } from './Diff';
import { Markdown } from './Markdown';
import { SelosTarefa } from './Selos';
import { tx } from '../i18n';

const SITUACOES: Record<string, string> = { get A() { return tx('adicionado'); }, get M() { return tx('alterado'); }, get D() { return tx('removido'); }, get R() { return tx('renomeado'); }, get C() { return tx('copiado'); }, get T() { return tx('tipo alterado'); } };
const MAXIMO = 300;

function Arquivos({ projeto, arquivos, aberto, abrir }: { projeto: string; arquivos: Arquivo[]; aberto: number; abrir: (i: number) => void }) {
  const menuArquivo = useMenuArquivo(projeto);
  const [todos, setTodos] = useState(false);
  const visiveis = todos ? arquivos : arquivos.slice(0, MAXIMO);
  const soma = (f: (a: Arquivo) => number | null) => arquivos.reduce((s, a) => s + (f(a) ?? 0), 0);
  return (
    <div className="arquivos">
      <div className="fraco">
        {tx('{0} arquivo(s)', arquivos.length)}{' '}<span className="soma-mais">+{soma((a) => a.mais)}</span> <span className="soma-menos">−{soma((a) => a.menos)}</span>
      </div>
      {visiveis.map((a, i) => {
        const corte = a.caminho.lastIndexOf('/') + 1;
        return (
          <button key={a.caminho} className="arquivo" aria-current={i === aberto} title={a.antigo ? `${a.antigo} → ${a.caminho}` : a.caminho} onClick={() => abrir(i)}
            onContextMenu={(e) => abrirMenu(e, menuArquivo(a, { verDiff: () => abrir(i) }))}>
            <span className={`situacao situacao-${a.situacao}`} role="img" aria-label={SITUACOES[a.situacao] ?? a.situacao}>{a.situacao}</span>
            <span className="corta"><span>{a.caminho.slice(corte)}</span> <span className="fraco">{a.caminho.slice(0, corte)}</span></span>
            {a.mais === null ? <span className="fraco">{tx('bin')}</span> : <span className="numeros"><span className="soma-mais">+{a.mais}</span> <span className="soma-menos">−{a.menos}</span></span>}
          </button>
        );
      })}
      {visiveis.length < arquivos.length && <Button size="small" onClick={() => setTodos(true)}>{tx('Mostrar todos ({0})', arquivos.length)}</Button>}
    </div>
  );
}

/** Etiqueta da tarefa; o balão mostra a descrição com as imagens. */
function TarefaLigada({ projeto, tarefa, aoDesligar }: { projeto: string; tarefa: Item; aoDesligar: () => void }) {
  return (
    <Popover withArrow trapFocus positioning="above-start">
      <PopoverTrigger disableButtonEnhancement>
        <Button size="small" className="etiqueta-tarefa" icon={tarefa.status === 'feita' ? <CheckmarkCircle16Filled className="icone-feita" /> : <Circle16Regular />}>
          <span className="corta">{tarefa.titulo}</span>
        </Button>
      </PopoverTrigger>
      <PopoverSurface className="balao-tarefa" aria-label={tarefa.titulo}>
        <h2>{tarefa.titulo}</h2>
        <SelosTarefa tarefa={tarefa} />
        <Markdown projeto={projeto} texto={tarefa.corpo} />
        <Button size="small" icon={<LinkDismiss16Regular />} onClick={aoDesligar}>{tx('Desligar deste commit')}</Button>
      </PopoverSurface>
    </Popover>
  );
}

interface Rascunho {
  texto: string;
  inicial: string;
}

const mudou = (r: Rascunho) => r.texto.trim() !== r.inicial;

function Comentario({ rascunho, aoMudar, aoSalvar, aoFechar }: { rascunho: Rascunho; aoMudar: (texto: string) => void; aoSalvar: () => void; aoFechar: () => void }) {
  return (
    <div className="escrever-comentario">
      <Textarea
        autoFocus aria-label={tx('Comentário da revisão')} placeholder={tx('O que você notou neste commit?')} resize="vertical" value={rascunho.texto}
        onChange={(_, d) => aoMudar(d.value)}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'Enter')) { e.preventDefault(); if (mudou(rascunho)) aoSalvar(); } }}
      />
      <Button size="small" appearance="primary" disabled={!mudou(rascunho)} onClick={aoSalvar}>{tx('Salvar comentário')}</Button>
      <Button size="small" onClick={aoFechar}>{tx('Cancelar')}</Button>
    </div>
  );
}

interface Props {
  projeto: string;
  hash: string;
  tarefas: Item[];
  ligadas: Item[];
  revisao: Revisao | undefined;
  /** Quantos commits os botões vão afetar. */
  quantos: number;
  irParaCommit: (hash: string) => void;
  aoGit: (oque: 'branch' | 'tag' | 'copiar' | 'reverter', titulo: string) => void;
  /** Pedido pelo botão direito na lista. */
  comentarAgora?: boolean;
  aoAbrirComentario?: () => void;
  aoLigar: (tarefa: Item) => void;
  aoDesligar: (tarefa: Item) => void;
  aoCriarTarefa: (detalhe: Detalhe) => void;
  aoRevisar: (revisado: boolean) => void;
  aoComentar: (texto: string) => Promise<unknown>;
  telaCheia: boolean;
  aoTelaCheia: () => void;
}

export function DetalheCommit({ projeto, hash, tarefas, ligadas, revisao, quantos, irParaCommit, comentarAgora, aoAbrirComentario, aoGit, aoLigar, aoDesligar, aoCriarTarefa, aoRevisar, aoComentar, telaCheia, aoTelaCheia }: Props) {
  const { avisar, marcarSujo } = useApp();
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(0);
  const [mensagem, setMensagem] = useState(false);
  const [lados, setLados] = useState(() => localStorage.getItem('diff-lados') === '1');
  useEffect(() => localStorage.setItem('diff-lados', lados ? '1' : '0'), [lados]);
  // Um por commit: trocar de commit no meio de um comentário não perde o texto.
  const [rascunhos, setRascunhos] = useState<Record<string, Rascunho>>({});
  const sujo = Object.values(rascunhos).some(mudou);
  useEffect(() => marcarSujo(sujo), [sujo, marcarSujo]);
  useEffect(() => () => marcarSujo(false), [marcarSujo]);

  useEffect(() => {
    let vivo = true;
    setErro('');
    api.commit(projeto, hash).then(
      (d) => { if (vivo) { setDetalhe(d); setAberto(0); } },
      (e) => vivo && setErro(mensagemDe(e)),
    );
    return () => { vivo = false; };
  }, [projeto, hash]);

  useEffect(() => {
    if (!comentarAgora || !detalhe?.hash.startsWith(hash)) return;
    const texto = revisao?.comentario ?? '';
    setRascunhos((r) => (r[detalhe.hash] ? r : { ...r, [detalhe.hash]: { texto, inicial: texto } }));
    aoAbrirComentario?.();
  }, [comentarAgora, detalhe, hash, revisao, aoAbrirComentario]);

  if (erro) return <div className="vazio">{erro}</div>;
  // Enquanto o próximo não chega, não mostra o anterior com o título trocado.
  if (!detalhe || !detalhe.hash.startsWith(hash)) return <div className="vazio"><Spinner size="tiny" /></div>;
  const arquivo = detalhe.arquivos[aberto];
  const completo = detalhe.hash;
  const rascunho = rascunhos[completo];
  const comentar = () => setRascunhos((r) => ({ ...r, [completo]: { texto: revisao?.comentario ?? '', inicial: revisao?.comentario ?? '' } }));
  const fecharRascunho = () => setRascunhos(({ [completo]: _, ...resto }) => resto);
  const disponiveis = tarefas.filter((t) => t.status !== 'feita' && !t.aviso && !ligadas.includes(t)).sort(ordenarTarefas);
  const corpo = detalhe.mensagem.slice(detalhe.titulo.length).trim();

  return (
    <div className="detalhe">
      <header className="detalhe-topo">
        <div className="detalhe-titulo">
          <h2 title={detalhe.titulo}>{detalhe.titulo}</h2>
          <div className="linha-flex acoes-commit">
            <ToggleButton
              size="small" checked={!!revisao?.revisado} icon={revisao?.revisado ? <CheckmarkCircle16Filled className="icone-feita" /> : <CheckmarkCircle16Regular />}
              title={revisao?.revisado && revisao.data ? tx('Revisado em {0}', dataCurta(revisao.data)) : tx('Atalho na lista: R')}
              onClick={() => aoRevisar(!revisao?.revisado)}
            >
              {revisao?.revisado ? tx('Revisado') : quantos > 1 ? tx('Marcar {0} como revisados', quantos) : tx('Marcar como revisado')}
            </ToggleButton>
            <Button size="small" icon={<Comment16Regular />} aria-expanded={!!rascunho} disabled={!!rascunho} onClick={comentar}>{tx('Comentar')}</Button>
            <Menu>
              <MenuTrigger disableButtonEnhancement>
                <Button size="small" icon={<LinkAdd16Regular />}>{quantos > 1 ? tx('Ligar tarefa a {0} commits…', quantos) : tx('Ligar tarefa…')}</Button>
              </MenuTrigger>
              <MenuPopover className="menu-tarefas">
                <MenuList>
                  {disponiveis.map((t) => <MenuItem key={t.arquivo} onClick={() => aoLigar(t)}>{t.titulo}</MenuItem>)}
                  {disponiveis.length === 0 && <MenuItem disabled>{tx('Nenhuma tarefa aberta')}</MenuItem>}
                </MenuList>
              </MenuPopover>
            </Menu>
            <Button size="small" icon={<NoteAdd16Regular />} onClick={() => aoCriarTarefa(detalhe)}>{tx('Criar tarefa')}</Button>
            <Menu>
              <MenuTrigger disableButtonEnhancement>
                <Button size="small" icon={<BranchFork16Regular />}>Git</Button>
              </MenuTrigger>
              <MenuPopover>
                <MenuList>
                  <MenuItem onClick={() => aoGit('branch', detalhe.titulo)}>{tx('Nova branch daqui…')}</MenuItem>
                  <MenuItem onClick={() => aoGit('tag', detalhe.titulo)}>{tx('Criar tag…')}</MenuItem>
                  <MenuItem onClick={() => aoGit('copiar', detalhe.titulo)}>{quantos > 1 ? tx('Copiar {0} commits para a branch atual', quantos) : tx('Copiar para a branch atual')}</MenuItem>
                  <MenuItem onClick={() => aoGit('reverter', detalhe.titulo)}>{tx('Reverter este commit')}</MenuItem>
                </MenuList>
              </MenuPopover>
            </Menu>
          </div>
        </div>
        <div className="linha-flex fraco">
          <code className="hash">{detalhe.hash.slice(0, 8)}</code>
          <Tooltip content={tx('Copiar o hash completo')} relationship="label">
            <Button size="small" appearance="subtle" icon={<Copy16Regular />} onClick={() => void navigator.clipboard.writeText(detalhe.hash).then(() => avisar(tx('Hash copiado'), 'success'), () => avisar(tx('Não consegui copiar'), 'error'))} />
          </Tooltip>
          <span>{detalhe.autor} · {dataHora(detalhe.data)}</span>
          {detalhe.pais.length > 0 && (
            <span>
              {detalhe.pais.length > 1 ? tx('Merge de') : tx('Pai')}
              {detalhe.pais.map((p) => <button key={p} className="ligacao" onClick={() => irParaCommit(p)}>{p.slice(0, 8)}</button>)}
            </span>
          )}
          {corpo && (
            <Button size="small" appearance="subtle" aria-expanded={mensagem} icon={mensagem ? <ChevronUp16Regular /> : <ChevronDown16Regular />} iconPosition="after" onClick={() => setMensagem(!mensagem)}>
              {tx('Mensagem')}
            </Button>
          )}
        </div>
        {corpo && mensagem && <pre className="mensagem">{corpo}</pre>}
        {rascunho ? (
          <Comentario
            key={completo} rascunho={rascunho}
            aoMudar={(texto) => setRascunhos((r) => ({ ...r, [completo]: { ...rascunho, texto } }))}
            aoSalvar={() => void aoComentar(rascunho.texto.trim()).then((ok) => ok && fecharRascunho())}
            aoFechar={fecharRascunho}
          />
        ) : revisao?.comentario ? (
          <button className="comentario" title={tx('Editar o comentário')} onClick={comentar}><Comment16Regular /><span>{revisao.comentario}</span></button>
        ) : null}
        {ligadas.length > 0 && (
          <div className="linha-flex" role="group" aria-label={tx('Tarefas ligadas')}>
            {ligadas.map((t) => <TarefaLigada key={t.arquivo} projeto={projeto} tarefa={t} aoDesligar={() => aoDesligar(t)} />)}
          </div>
        )}
      </header>
      <div className="detalhe-corpo">
        <Arquivos key={detalhe.hash} projeto={projeto} arquivos={detalhe.arquivos} aberto={aberto} abrir={setAberto} />
        <div className="detalhe-diff">
          {arquivo ? (
            <>
              <div className="diff-titulo">
                <span className="corta" title={arquivo.caminho}>{arquivo.caminho}</span>
                <TabList size="small" selectedValue={lados ? 'lados' : 'unificado'} onTabSelect={(_, d) => setLados(d.value === 'lados')} aria-label={tx('Modo do diff')}>
                  <Tab value="unificado">{tx('Unificado')}</Tab>
                  <Tab value="lados">{tx('Lado a lado')}</Tab>
                </TabList>
                <Tooltip content={telaCheia ? tx('Voltar (Esc)') : tx('Ampliar a revisão')} relationship="label">
                  <Button size="small" appearance="subtle" icon={telaCheia ? <ArrowMinimize16Regular /> : <ArrowMaximize16Regular />} onClick={aoTelaCheia} />
                </Tooltip>
              </div>
              <Diff
                key={`${detalhe.hash}:${arquivo.caminho}`} arquivo={arquivo} lados={lados} versao={detalhe.hash}
                projeto={projeto} aoTrocarModo={() => setLados(!lados)}
                carregar={(completo) => api.diff(projeto, detalhe.hash, arquivo.caminho, arquivo.antigo, completo)}
              />
            </>
          ) : (
            <div className="vazio">{detalhe.pais.length > 1 ? tx('Este merge não mudou arquivos em relação ao primeiro pai.') : tx('Este commit não tem arquivos.')}</div>
          )}
        </div>
      </div>
    </div>
  );
}
