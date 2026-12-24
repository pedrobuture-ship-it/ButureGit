/** Arquivos que a pessoa costuma mostrar para a IA. Ficam na pasta de dados, fora do Git. */
import { CenaVazia } from './CenaVazia';
import { encenar } from '../cenas';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Menu, MenuDivider,
  MenuItem, MenuList, MenuPopover, MenuTrigger, ProgressBar, SearchBox, Select, Spinner,
} from '@fluentui/react-components';
import {
  Add20Regular, Bot20Regular, Dismiss16Regular, Dismiss20Regular, DocumentPdfRegular, DocumentRegular, FolderOpen20Regular, ImageRegular,
  MoreHorizontal16Regular, Pin16Filled, VideoRegular,
} from '@fluentui/react-icons';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { cancelar, enviar, escolher, useEnvios } from '../envios';
import type { Documento, Repo } from '../tipos';
import { haQuanto, semAcento, tamanhoLegivel } from '../util';
import { useEntrega } from './AcoesDeSessao';
import { tocar } from '../sons';
import { tx, local } from '../i18n';

const ICONES = { imagem: ImageRegular, video: VideoRegular, pdf: DocumentPdfRegular, outro: DocumentRegular };
const tipos = (): [Documento['especie'], string][] => [['imagem', tx('Imagens')], ['video', tx('Vídeos')], ['pdf', 'PDFs'], ['outro', tx('Outros')]];
const ORDENS = {
  data: (a: Documento, b: Documento) => b.quando - a.quando,
  nome: (a: Documento, b: Documento) => a.nome.localeCompare(b.nome, local(), { numeric: true }),
  tamanho: (a: Documento, b: Documento) => b.tamanho - a.tamanho,
};

// Poucas miniaturas por vez: cada uma pode custar um ffmpeg.
let livres = 3;
const fila: (() => void)[] = [];
async function naFila<T>(trabalho: () => Promise<T>): Promise<T> {
  if (livres > 0) livres--;
  else await new Promise<void>((ok) => fila.push(ok));
  try {
    return await trabalho();
  } finally {
    const proximo = fila.shift();
    if (proximo) proximo();
    else livres++;
  }
}

function Miniatura({ projeto, d }: { projeto: string; d: Documento }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [imagem, setImagem] = useState<string | null>(null);
  useEffect(() => {
    if (d.especie !== 'imagem' && d.especie !== 'video') return;
    let vale = true;
    // Só quando o cartão aparece na tela.
    const olho = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      olho.disconnect();
      void naFila(async () => (vale ? api.miniaturaDocumento(projeto, d.nome) : null)).then((i) => vale && setImagem(i), () => {});
    });
    olho.observe(caixa.current!);
    return () => {
      vale = false;
      olho.disconnect();
    };
  }, [projeto, d.nome, d.quando, d.especie]);
  const Icone = ICONES[d.especie];
  return <div ref={caixa} className="miniatura">{imagem ? <img src={imagem} alt="" draggable={false} /> : <Icone aria-hidden />}</div>;
}

function Renomear({ repo, nome, aoFechar }: { repo: Repo; nome: string; aoFechar: (mudou: boolean) => void }) {
  const { tentar } = useApp();
  const [novo, setNovo] = useState(nome);
  const salvar = async () => {
    if (await tentar(() => api.renomearDocumento(repo.id, nome, novo))) aoFechar(true);
  };
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && aoFechar(false)}>
      <DialogSurface>
        <form onSubmit={(e) => { e.preventDefault(); void salvar(); }}>
          <DialogBody>
            <DialogTitle>{tx('Renomear')}</DialogTitle>
            <DialogContent><Field label={tx('Nome do arquivo')}><Input value={novo} onChange={(_, d) => setNovo(d.value)} autoFocus /></Field></DialogContent>
            <DialogActions>
              <Button type="submit" appearance="primary" disabled={!novo.trim() || novo.trim() === nome}>{tx('Renomear')}</Button>
              <Button onClick={() => aoFechar(false)}>{tx('Cancelar')}</Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}

function Ver({ repo, nome, aoFechar }: { repo: Repo; nome: string; aoFechar: () => void }) {
  const { tentar } = useApp();
  const [imagem, setImagem] = useState<string | null>(null);
  useEffect(() => {
    void tentar(async () => setImagem(await api.verDocumento(repo.id, nome))).then((ok) => ok || aoFechar());
  }, [repo.id, nome]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && aoFechar()}>
      <DialogSurface className="janela-imagem">
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" aria-label={tx('Fechar a imagem')} icon={<Dismiss20Regular />} onClick={aoFechar} />}>{nome}</DialogTitle>
          <DialogContent>{imagem ? <img src={imagem} alt={nome} /> : <Spinner size="tiny" label={tx('Abrindo')} />}</DialogContent>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

export function Documentos({ repo }: { repo: Repo }) {
  const { revisao, tentar, perguntar, avisar, atualizar } = useApp();
  const central = useCentral();
  const { destino } = useEntrega(repo);
  const [lista, setLista] = useState<Documento[] | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState<Documento['especie'] | ''>('');
  const [ordem, setOrdem] = useState<keyof typeof ORDENS>('data');
  const [janela, setJanela] = useState<{ qual: 'ver' | 'renomear'; nome: string } | null>(null);
  const [soltando, setSoltando] = useState(false);
  const envios = useEnvios(repo.id);
  // Um arquivo novo a caminho: o arquivista guarda.
  const enviando = useRef(envios.length);
  useEffect(() => {
    if (envios.length > enviando.current) encenar({ tipo: 'arquivo' });
    enviando.current = envios.length;
  }, [envios.length]);

  // Só a resposta do pedido mais recente vale.
  const pedido = useRef(0);
  const carregar = useCallback(async () => {
    const meu = ++pedido.current;
    await tentar(async () => {
      const nova = await api.documentos(repo.id);
      if (meu !== pedido.current) return;
      setLista(nova);
      setMarcados((m) => m.filter((n) => nova.some((d) => d.nome === n)));
    });
  }, [repo.id, tentar]);
  // Cada cópia que termina muda a quantidade em andamento.
  useEffect(() => void carregar(), [carregar, revisao, envios.length]);

  /** Faz e atualiza a lista e o número na aba. */
  const mudar = async (acao: () => Promise<unknown>) => {
    const ok = await tentar(acao);
    await carregar();
    void atualizar();
    return ok;
  };
  const receber = (arquivos: File[]) => arquivos.length > 0 && void mudar(() => enviar(repo.id, arquivos));

  // Colar em qualquer lugar da aba, menos em campos e no terminal.
  const receberRef = useRef(receber);
  receberRef.current = receber;
  useEffect(() => {
    const colar = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return;
      const arquivos = [...(e.clipboardData?.files ?? [])];
      if (!arquivos.length) return;
      e.preventDefault();
      receberRef.current(arquivos);
    };
    window.addEventListener('paste', colar);
    return () => window.removeEventListener('paste', colar);
  }, []);

  const visiveis = useMemo(() => {
    const alvo = semAcento(busca.trim());
    return (lista ?? [])
      .filter((d) => (!tipo || d.especie === tipo) && semAcento(d.nome).includes(alvo))
      .sort((a, b) => Number(b.fixado) - Number(a.fixado) || ORDENS[ordem](a, b));
  }, [lista, busca, tipo, ordem]);

  if (!lista) return null;
  const total = lista.reduce((s, d) => s + d.tamanho, 0);
  // Marcados que o filtro escondeu não vão junto sem a pessoa ver.
  const escolhidos = visiveis.filter((d) => marcados.includes(d.nome));
  const temVideo = escolhidos.some((d) => d.especie === 'video');

  async function mandar(texto: () => Promise<string>) {
    if (destino) {
      if (central.cheio === 'app') central.setCheio('nada');
      return central.escreverNaSessao(destino, texto);
    }
    const ok = await perguntar({
      titulo: tx('Abrir uma sessão?'), confirmar: tx('Abrir sessão'),
      texto: tx('Nenhuma sessão de {0} está aberta no painel do app. Quando ela estiver pronta, mande os arquivos de novo.', repo.nome),
    });
    if (ok) await central.novaRapida(repo.id, repo.nome);
  }
  const mandarNomes = (nomes: string[]) => mandar(() => api.pedidoDocumentos(repo.id, nomes));
  const mandarQuadros = (nome: string, quantos: number) => mandar(() => {
    avisar(tx('Tirando os quadros do vídeo…'), 'info');
    return api.quadrosDocumento(repo.id, nome, quantos);
  });

  async function excluir(nomes: string[]) {
    const ok = await perguntar({
      titulo: nomes.length === 1 ? tx('Excluir o arquivo?') : tx('Excluir {0} arquivos?', nomes.length), confirmar: tx('Excluir'),
      texto: tx('{0} para a lixeira do sistema.', nomes.length === 1 ? tx('"{0}" vai', nomes[0]) : tx('Eles vão')),
    });
    if (ok && (await mudar(async () => { for (const n of nomes) await api.excluirDocumento(repo.id, n); }))) tocar('papel');
  }

  const abrir = (d: Documento) => (d.especie === 'imagem' ? setJanela({ qual: 'ver', nome: d.nome }) : void tentar(() => api.abrirDocumento(repo.id, d.nome)));
  const marcar = (nome: string, valor: boolean) => setMarcados((m) => (valor ? [...m, nome] : m.filter((n) => n !== nome)));

  const itens = (d: Documento): ReactNode => (
    <>
      <MenuItem onClick={() => void mandarNomes([d.nome])}>{tx('Mandar para a IA')}</MenuItem>
      {d.especie === 'video' && (
        <Menu>
          <MenuTrigger disableButtonEnhancement><MenuItem>{tx('Mandar quadros do vídeo')}</MenuItem></MenuTrigger>
          <MenuPopover>
            <MenuList>{[4, 8, 12].map((n) => <MenuItem key={n} onClick={() => void mandarQuadros(d.nome, n)}>{tx('{0} imagens', n)}</MenuItem>)}</MenuList>
          </MenuPopover>
        </Menu>
      )}
      <MenuItem onClick={() => void tentar(() => api.copiarCaminhos(repo.id, [d.nome]), tx('Caminho copiado'))}>{tx('Copiar caminho')}</MenuItem>
      <MenuDivider />
      {d.especie !== 'outro' && <MenuItem onClick={() => void tentar(() => api.abrirDocumento(repo.id, d.nome))}>{tx('Abrir no programa do sistema')}</MenuItem>}
      <MenuItem onClick={() => void tentar(() => api.mostrarDocumentos(repo.id))}>{tx('Mostrar na pasta')}</MenuItem>
      <MenuItem onClick={() => void mudar(() => api.fixarDocumento(repo.id, d.nome, !d.fixado))}>{d.fixado ? tx('Desafixar') : tx('Fixar no topo')}</MenuItem>
      <MenuItem onClick={() => setJanela({ qual: 'renomear', nome: d.nome })}>{tx('Renomear…')}</MenuItem>
      <MenuItem onClick={() => void excluir([d.nome])}>{tx('Excluir')}</MenuItem>
    </>
  );

  // Um cartão arrastado para o terminal não é um arquivo novo.
  const deFora = (e: DragEvent) => !central.arrastoRef.current && e.dataTransfer.types.includes('Files');

  return (
    <div
      className="documentos"
      onDragOver={(e) => { if (deFora(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setSoltando(true); } }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setSoltando(false)}
      onDrop={(e) => {
        setSoltando(false);
        if (!deFora(e)) return;
        e.preventDefault();
        receber([...e.dataTransfer.files]);
      }}
    >
      <div className="linha-flex">
        <Button appearance="primary" icon={<Add20Regular />} onClick={() => void mudar(() => escolher(repo.id))}>{tx('Adicionar')}</Button>
        {escolhidos.length > 0 && (
          <>
            <Button icon={<Bot20Regular />} onClick={() => void mandarNomes(escolhidos.map((d) => d.nome))}>{tx('Mandar para a IA ({0})', escolhidos.length)}</Button>
            <Button appearance="subtle" onClick={() => void excluir(escolhidos.map((d) => d.nome))}>{tx('Excluir')}</Button>
            <Button appearance="subtle" onClick={() => setMarcados([])}>{tx('Desmarcar')}</Button>
          </>
        )}
        <span style={{ flex: 1 }} />
        <span className="fraco">{lista.length} {lista.length === 1 ? tx('arquivo') : tx('arquivos')} · {tamanhoLegivel(total)}</span>
        <Button appearance="subtle" icon={<FolderOpen20Regular />} aria-label={tx('Mostrar na pasta')} title={tx('Mostrar na pasta')} onClick={() => void tentar(() => api.mostrarDocumentos(repo.id))} />
      </div>
      {temVideo && <div className="fraco">{tx('O Claude Code não assiste a vídeos. No menu do vídeo, use "Mandar quadros do vídeo".')}</div>}
      {lista.length > 0 && (
        <div className="filtros-sessoes">
          <SearchBox aria-label={tx('Buscar documentos')} placeholder={tx('Buscar pelo nome')} value={busca} onChange={(_, d) => setBusca(d.value)} />
          <Select aria-label={tx('Filtrar por tipo')} value={tipo} onChange={(_, d) => setTipo(d.value as Documento['especie'] | '')}>
            <option value="">{tx('Todos os tipos')}</option>
            {tipos().map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
          </Select>
          <Select aria-label={tx('Ordenar')} value={ordem} onChange={(_, d) => setOrdem(d.value as keyof typeof ORDENS)}>
            <option value="data">{tx('Mais novos')}</option>
            <option value="nome">{tx('Nome')}</option>
            <option value="tamanho">{tx('Maiores')}</option>
          </Select>
        </div>
      )}
      {envios.length > 0 && (
        <div className="painel envios" role="group" aria-label={tx('Cópias em andamento')}>
          {envios.map((e) => (
            <div key={e.chave} className="envio">
              <span className="corta">{e.nome}</span>
              {e.erro ? <span className="erro-envio">{e.erro}</span> : (
                <>
                  <ProgressBar aria-label={tx('Copiando {0}', e.nome)} value={e.total ? e.feito / e.total : undefined} />
                  <span className="fraco">{tx('{0} de {1}', tamanhoLegivel(e.feito), tamanhoLegivel(e.total))}</span>
                </>
              )}
              <Button size="small" appearance="subtle" icon={<Dismiss16Regular />} aria-label={`${e.erro ? tx('Fechar o aviso de') : tx('Cancelar')} ${e.nome}`} onClick={() => cancelar(e)} />
            </div>
          ))}
        </div>
      )}
      {visiveis.length === 0 ? (
        <div className="painel vazio">
          <CenaVazia cena={lista.length ? 'lupa' : 'arquivista'}>
            {lista.length ? tx('Nenhum arquivo com esses filtros.') : tx('Guarde aqui o que você sempre mostra para a IA: fotos, vídeos, PDFs, qualquer arquivo. Clique em Adicionar ou arraste para cá.')}
          </CenaVazia>
        </div>
      ) : (
        <div className="grade-documentos">
          {visiveis.map((d) => (
            <Menu openOnContext key={d.nome}>
              <MenuTrigger disableButtonEnhancement>
                <article
                  className={marcados.includes(d.nome) ? 'painel cartao-documento marcado' : 'painel cartao-documento'} aria-label={d.nome} draggable
                  onDragStart={(e) => {
                    const nomes = marcados.includes(d.nome) ? escolhidos.map((x) => x.nome) : [d.nome];
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('application/x-buturegit-documento', d.nome);
                    central.setArrasto({ projeto: repo.id, arquivo: '', titulo: nomes.length === 1 ? d.nome : tx('{0} arquivos', nomes.length), documentos: nomes });
                  }}
                  onDragEnd={() => central.setArrasto(null)}
                >
                  <button className="abrir-documento" title={d.nome} aria-label={tx('Abrir {0}', d.nome)} onClick={() => abrir(d)}>
                    <Miniatura projeto={repo.id} d={d} />
                    <span className="nome-documento">{d.fixado && <Pin16Filled aria-label={tx('Fixado')} />}<span className="corta">{d.nome}</span></span>
                  </button>
                  <Checkbox className="marcar-documento" aria-label={tx('Marcar {0}', d.nome)} checked={marcados.includes(d.nome)} onChange={(_, x) => marcar(d.nome, !!x.checked)} />
                  <div className="rodape-documento">
                    <span className="fraco corta">{tamanhoLegivel(d.tamanho)} · {haQuanto(d.quando / 1000)}</span>
                    <Menu>
                      <MenuTrigger disableButtonEnhancement>
                        <Button size="small" appearance="subtle" icon={<MoreHorizontal16Regular />} aria-label={tx('Mais ações para {0}', d.nome)} />
                      </MenuTrigger>
                      <MenuPopover><MenuList>{itens(d)}</MenuList></MenuPopover>
                    </Menu>
                  </div>
                </article>
              </MenuTrigger>
              <MenuPopover><MenuList>{itens(d)}</MenuList></MenuPopover>
            </Menu>
          ))}
        </div>
      )}
      {soltando && <div className="solte sobre">{tx('Solte para guardar em Documentos')}</div>}
      {janela?.qual === 'ver' && <Ver repo={repo} nome={janela.nome} aoFechar={() => setJanela(null)} />}
      {janela?.qual === 'renomear' && <Renomear repo={repo} nome={janela.nome} aoFechar={(mudou) => { setJanela(null); if (mudou) void carregar(); }} />}
    </div>
  );
}
