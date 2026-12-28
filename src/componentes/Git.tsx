// Branches, merge e rebase: o que roda em cada clique, as perguntas antes e as janelas.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Button, Checkbox, Dialog, DialogActions, DialogBody, DialogContent, DialogSurface, DialogTitle, Field, Input, Radio, RadioGroup, Select, Spinner,
} from '@fluentui/react-components';
import { ArrowDown16Regular, ArrowUp16Regular } from '@fluentui/react-icons';
import { api } from '../api';
import { useCentral } from '../central';
import { useApp } from '../contexto';
import { tx } from '../i18n';
import type { AcaoGit, Passo, Previa, Ramos, Repo, Sessao } from '../tipos';

export type JanelaGit =
  | { tipo: 'trocar'; branch: string }
  | { tipo: 'criar'; de?: string; deNome?: string }
  | { tipo: 'renomear'; branch: string }
  | { tipo: 'juntar'; branch: string }
  | { tipo: 'rebase'; base?: string }
  | { tipo: 'organizar' }
  | { tipo: 'etiquetar'; hash: string }
  | { tipo: 'guardar' };

export interface Git {
  ramos: Ramos | null;
  ocupado: boolean;
  agir: (acao: AcaoGit) => Promise<boolean>;
  abrir: (janela: JanelaGit) => void;
  trocar: (branch: string) => void;
  excluir: (branch: string) => void;
  reverter: (hash: string, titulo: string) => void;
  copiar: (hashes: string[]) => void;
  desfazer: () => void;
  cancelar: () => void;
  janelas: ReactNode;
}

/** Mudam os arquivos da pasta: com uma IA no meio de algo nela, o app pergunta antes. */
const MEXEM: AcaoGit['tipo'][] = ['trocar', 'juntar', 'rebase', 'organizar', 'copiar', 'reverter', 'desfazer', 'cancelar', 'restaurar', 'guardar', 'trazer'];

/**
 * A pergunta antes de mexer nos arquivos, ou `null` se não há o que interromper. Sessão parada ou terminada não conta;
 * "aberta" é quando a ferramenta não diz o que está fazendo, e aí o app pergunta por segurança.
 */
export function riscoDaIa(sessoes: Sessao[], projeto: string) {
  const aqui = sessoes.filter((s) => s.projeto === projeto && s.viva);
  if (aqui.some((s) => s.situacao === 'trabalhando')) {
    return { titulo: tx('Há uma IA trabalhando aqui'), texto: tx('Isso muda os arquivos que ela está usando. Melhor esperar ela terminar.') };
  }
  if (aqui.some((s) => s.situacao === 'esperando')) {
    return { titulo: tx('Há uma IA esperando você aqui'), texto: tx('Ela parou no meio de uma tarefa, e isso muda os arquivos que ela está usando. Melhor responder e esperar ela terminar.') };
  }
  const aberta = aqui.find((s) => s.situacao === 'aberta');
  if (aberta) {
    return { titulo: tx('Há uma IA aberta aqui'), texto: tx('Não dá para saber se o {0} está no meio de uma tarefa. Isso muda os arquivos da pasta.', aberta.ferramentaNome) };
  }
  return null;
}

export function useGit(repo: Repo | undefined): Git {
  const { panorama, atualizar, avisar, tentar, perguntar } = useApp();
  const central = useCentral();
  const [ramos, setRamos] = useState<Ramos | null>(null);
  const [janela, setJanela] = useState<JanelaGit | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const id = repo?.id;

  const carregar = useCallback(async () => {
    if (!id) return;
    // Sem a lista, o resto do projeto continua funcionando.
    const lido = await api.ramos(id).catch(() => null);
    setRamos(lido ?? null);
  }, [id]);
  useEffect(() => { setRamos(null); setJanela(null); }, [id]);
  useEffect(() => void carregar(), [carregar, panorama]);

  const agir = async (acao: AcaoGit) => {
    if (!id) return false;
    const mexe = MEXEM.includes(acao.tipo) || (acao.tipo === 'criar' && acao.trocar);
    const risco = mexe ? riscoDaIa(central.painel.sessoes, id) : null;
    if (risco && !(await perguntar({ ...risco, confirmar: tx('Fazer mesmo assim') }))) return false;
    setOcupado(true);
    const ok = await tentar(async () => avisar(await api.operarRamos(id, acao), 'success'));
    await atualizar();
    await carregar();
    setOcupado(false);
    return ok;
  };

  const confirmar = async (titulo: string, texto: string, botao: string, acao: AcaoGit) => {
    if (await perguntar({ titulo, texto, confirmar: botao })) await agir(acao);
  };

  return {
    ramos, ocupado, agir, abrir: setJanela,
    trocar: (branch) => (repo?.alteracoes ? setJanela({ tipo: 'trocar', branch }) : void agir({ tipo: 'trocar', branch, guardar: false })),
    excluir: (branch) => void confirmar(tx('Excluir a branch {0}?', branch), tx('Só sai se todos os commits dela já estiverem em outra branch.'), tx('Excluir'), { tipo: 'excluir', branch }),
    reverter: (hash, titulo) => void confirmar(tx('Reverter este commit?'), tx('Cria um commit novo que desfaz "{0}". O histórico não é reescrito.', titulo), tx('Reverter'), { tipo: 'reverter', hash }),
    copiar: (hashes) => void confirmar(tx('Copiar para {0}?', repo?.branch), tx('Faz uma cópia de {0} commit(s) na branch atual (cherry-pick).', hashes.length), tx('Copiar commits'), { tipo: 'copiar', hashes }),
    desfazer: () => void confirmar(tx('Desfazer a última operação?'), tx('A branch volta para "{0}". Se houver algo sem commit que seria perdido, nada é feito.', ramos?.desfazer), tx('Desfazer'), { tipo: 'desfazer' }),
    cancelar: () => void confirmar(tx('Cancelar a operação?'), tx('Tudo volta a como estava antes, inclusive o que você já resolveu nela.'), tx('Cancelar a operação'), { tipo: 'cancelar' }),
    janelas: janela && repo && ramos
      ? <Janela key={JSON.stringify(janela)} janela={janela} repo={repo} ramos={ramos} agir={agir} fechar={() => setJanela(null)} />
      : null,
  };
}

interface PropsJanela {
  janela: JanelaGit;
  repo: Repo;
  ramos: Ramos;
  agir: (acao: AcaoGit) => Promise<boolean>;
  fechar: () => void;
}

function Moldura({ titulo, children, acoes, fechar }: { titulo: string; children: ReactNode; acoes: ReactNode; fechar: () => void }) {
  return (
    <Dialog open onOpenChange={(_, d) => !d.open && fechar()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogContent><div className="git-janela">{children}</div></DialogContent>
          <DialogActions><Button onClick={fechar}>{tx('Cancelar')}</Button>{acoes}</DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function Janela(props: PropsJanela) {
  const { janela, repo, ramos, fechar } = props;
  // A janela fecha antes de agir: uma pergunta nunca abre por cima de outra.
  const enviar = (acao: AcaoGit) => { fechar(); void props.agir(acao); };

  if (janela.tipo === 'trocar') {
    return (
      <Moldura
        titulo={tx('Trocar para {0}', janela.branch)} fechar={fechar}
        acoes={(
          <>
            <Button onClick={() => enviar({ tipo: 'trocar', branch: janela.branch, guardar: true })}>{tx('Guardar e trocar')}</Button>
            <Button appearance="primary" onClick={() => enviar({ tipo: 'trocar', branch: janela.branch, guardar: false })}>{tx('Trocar levando junto')}</Button>
          </>
        )}
      >
        <p>{tx('Há {0} alteração(ões) sem commit em {1}.', repo.alteracoes, repo.branch)}</p>
        <p>{tx('Levar junto: os arquivos continuam alterados na outra branch, se o git conseguir sem sobrescrever nada.')}</p>
        <p>{tx('Guardar: ficam separadas na aba Branches, para restaurar quando quiser.')}</p>
      </Moldura>
    );
  }
  if (janela.tipo === 'juntar') return <Juntar {...props} branch={janela.branch} enviar={enviar} />;
  if (janela.tipo === 'rebase') return <Rebase {...props} inicial={janela.base} enviar={enviar} />;
  if (janela.tipo === 'organizar') return <Organizar {...props} enviar={enviar} />;
  return <Nome janela={janela} ramos={ramos} enviar={enviar} fechar={fechar} />;
}

function Nome({ janela, ramos, enviar, fechar }: {
  janela: Extract<JanelaGit, { tipo: 'criar' | 'renomear' | 'etiquetar' | 'guardar' }>; ramos: Ramos; enviar: (a: AcaoGit) => void; fechar: () => void;
}) {
  const [nome, setNome] = useState(janela.tipo === 'renomear' ? janela.branch : '');
  const [de, setDe] = useState(janela.tipo === 'criar' ? (janela.de ?? '') : '');
  const [trocar, setTrocar] = useState(true);
  const limpo = nome.trim();
  const titulo = { criar: tx('Nova branch'), renomear: tx('Renomear a branch'), etiquetar: tx('Nova tag'), guardar: tx('Guardar alterações') }[janela.tipo];
  const acao = (): AcaoGit =>
    janela.tipo === 'criar' ? { tipo: 'criar', nome: limpo, de: de || null, trocar }
      : janela.tipo === 'renomear' ? { tipo: 'renomear', branch: janela.branch, nome: limpo }
        : janela.tipo === 'etiquetar' ? { tipo: 'etiquetar', hash: janela.hash, nome: limpo }
          : { tipo: 'guardar', mensagem: limpo };
  const pode = janela.tipo === 'guardar' || (!!limpo && (janela.tipo !== 'renomear' || limpo !== janela.branch));
  return (
    <Moldura titulo={titulo} fechar={fechar} acoes={<Button appearance="primary" disabled={!pode} onClick={() => enviar(acao())}>{janela.tipo === 'guardar' ? tx('Guardar') : tx('Salvar')}</Button>}>
      <Field label={janela.tipo === 'guardar' ? tx('Descrição (opcional)') : tx('Nome')}>
        <Input value={nome} autoFocus onChange={(_, d) => setNome(d.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pode) enviar(acao()); }} />
      </Field>
      {janela.tipo === 'guardar' && <p>{tx('A pasta volta ao último commit. Nada é apagado: restaure pela aba Branches.')}</p>}
      {janela.tipo === 'criar' && (
        <>
          <Field label={tx('A partir de')}>
            <Select value={de} onChange={(_, d) => setDe(d.value)}>
              <option value="">{tx('Onde estou agora')}</option>
              {janela.de && !ramos.locais.some((r) => r.nome === janela.de) && <option value={janela.de}>{janela.deNome ?? janela.de}</option>}
              {[...ramos.locais, ...ramos.remotas].map((r) => <option key={r.nome} value={r.nome}>{r.nome}</option>)}
            </Select>
          </Field>
          <Checkbox checked={trocar} label={tx('Trocar para ela')} onChange={(_, d) => setTrocar(d.checked === true)} />
        </>
      )}
    </Moldura>
  );
}

/** A prévia vem do Rust sem tocar em nada. */
function usePrevia(ler: () => Promise<Previa>, chave: string) {
  const [estado, setEstado] = useState<{ chave: string; previa?: Previa; erro?: string }>({ chave: '' });
  useEffect(() => {
    let vivo = true;
    ler().then((previa) => vivo && setEstado({ chave, previa }), (e) => vivo && setEstado({ chave, erro: String(e) }));
    return () => { vivo = false; };
  }, [chave]);
  return estado.chave === chave ? estado : { chave };
}

const Commits = ({ previa }: { previa: Previa }) => (
  <ul className="git-commits">
    {previa.commits.slice(0, 30).map((c) => <li key={c.hash} className="corta"><code className="hash">{c.hash.slice(0, 7)}</code> {c.titulo}</li>)}
    {previa.commits.length > 30 && <li className="fraco">{tx('e mais {0}', previa.commits.length - 30)}</li>}
  </ul>
);

const semCommit = (repo: Repo) => !!repo.alteracoes && <p className="git-aviso">{tx('Há alterações sem commit. Faça o commit ou guarde-as antes.')}</p>;

function Juntar({ repo, branch, enviar, fechar }: PropsJanela & { branch: string; enviar: (a: AcaoGit) => void }) {
  const [modo, setModo] = useState('normal');
  const { previa, erro } = usePrevia(() => api.previaMerge(repo.id, branch), branch);
  const conflitos = previa?.conflitos ?? [];
  const nada = !!previa && previa.commits.length === 0;
  const impede = !previa || nada || !!repo.alteracoes || (modo === 'unico' && conflitos.length > 0);
  return (
    <Moldura
      titulo={tx('Juntar {0} em {1}', branch, repo.branch)} fechar={fechar}
      acoes={<Button appearance="primary" disabled={impede} onClick={() => enviar({ tipo: 'juntar', branch, unico: modo === 'unico' })}>{tx('Juntar')}</Button>}
    >
      {erro && <p className="git-aviso">{erro}</p>}
      {!previa && !erro && <Spinner size="tiny" />}
      {nada && <p>{tx('Não há nada novo para juntar.')}</p>}
      {previa && !nada && (
        <>
          <p>{tx('Entram {0} commit(s), mudando {1} arquivo(s).', previa.commits.length, previa.arquivos.length)}</p>
          <Commits previa={previa} />
          {previa.conflitos === null && <p className="fraco">{tx('Este git não sabe prever conflitos (precisa da versão 2.38).')}</p>}
          {conflitos.length > 0
            ? <div className="git-aviso">{tx('Conflitos previstos em:')}<ul>{conflitos.map((c) => <li key={c}>{c}</li>)}</ul></div>
            : previa.conflitos && <p>{tx('Sem conflitos previstos.')}</p>}
          <RadioGroup value={modo} onChange={(_, d) => setModo(d.value)}>
            <Radio value="normal" label={tx('Merge normal')} />
            <Radio value="unico" label={tx('Em um commit só (squash)')} />
          </RadioGroup>
          {semCommit(repo)}
        </>
      )}
    </Moldura>
  );
}

const enviados = () => <p className="git-aviso">{tx('Há commits já enviados ao remoto nesse trecho, e reescrevê-los exigiria um push forçado. Use merge.')}</p>;

function Rebase({ repo, ramos, inicial, enviar, fechar }: PropsJanela & { inicial?: string; enviar: (a: AcaoGit) => void }) {
  const bases = [...ramos.locais, ...ramos.remotas].map((r) => r.nome).filter((n) => n !== ramos.atual);
  const [base, setBase] = useState(inicial ?? (ramos.principal && ramos.principal !== ramos.atual ? ramos.principal : bases[0]) ?? '');
  const [aPartir, setAPartir] = useState('');
  const { previa, erro } = usePrevia(() => api.previaRebase(repo.id, base), base);
  const todos = previa?.commits ?? [];
  const corte = todos.findIndex((c) => c.hash === aPartir);
  const levados = corte < 0 ? todos : todos.slice(0, corte + 1);
  const jaEnviado = levados.some((c) => c.enviado);
  return (
    <Moldura
      titulo={tx('Rebase de {0}', repo.branch)} fechar={fechar}
      acoes={<Button appearance="primary" disabled={!previa || jaEnviado || !!repo.alteracoes} onClick={() => enviar({ tipo: 'rebase', base, aPartir: aPartir || null })}>{tx('Fazer rebase')}</Button>}
    >
      <Field label={tx('Para cima de')}>
        <Select value={base} onChange={(_, d) => { setBase(d.value); setAPartir(''); }}>
          {bases.map((n) => <option key={n} value={n}>{n}</option>)}
        </Select>
      </Field>
      <Field label={tx('O que levar')}>
        <Select value={aPartir} onChange={(_, d) => setAPartir(d.value)}>
          <option value="">{tx('A branch inteira')}</option>
          {todos.map((c) => <option key={c.hash} value={c.hash}>{tx('A partir de {0}', `${c.hash.slice(0, 7)} ${c.titulo}`)}</option>)}
        </Select>
      </Field>
      {erro && <p className="git-aviso">{erro}</p>}
      {!previa && !erro && <Spinner size="tiny" />}
      {previa && <><p>{tx('{0} commit(s) mudam de lugar.', levados.length)}</p><Commits previa={{ ...previa, commits: levados }} /></>}
      {jaEnviado && enviados()}
      {semCommit(repo)}
    </Moldura>
  );
}

interface Linha extends Passo {
  titulo: string;
  antigo: string;
}

/** Do mais novo para o mais antigo, como no gráfico; o Rust recebe na ordem inversa. */
function Organizar({ repo, enviar, fechar }: PropsJanela & { enviar: (a: AcaoGit) => void }) {
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [erro, setErro] = useState('');
  useEffect(() => {
    api.previaRebase(repo.id, null).then((p) => {
      const juncao = p.commits.findIndex((c) => c.juncao);
      const lista = juncao < 0 ? p.commits : p.commits.slice(0, juncao);
      setLinhas(lista.map((c) => ({ hash: c.hash, acao: 'manter', mensagem: null, titulo: c.titulo, antigo: c.titulo })));
    }, (e) => setErro(String(e)));
  }, [repo.id]);
  const mudar = (i: number, x: Partial<Linha>) => setLinhas((l) => l!.map((v, n) => (n === i ? { ...v, ...x } : v)));
  const mover = (i: number, passo: number) => setLinhas((l) => {
    const nova = [...l!];
    [nova[i], nova[i + passo]] = [nova[i + passo], nova[i]];
    return nova;
  });
  const passos = () => [...linhas!].reverse().map(({ hash, acao, titulo, antigo }) => ({ hash, acao, mensagem: titulo.trim() && titulo !== antigo ? titulo : null }));
  const mudou = !!linhas && passos().some((p, i) => p.acao !== 'manter' || p.mensagem || p.hash !== linhas[linhas.length - 1 - i]?.hash);
  const [original, setOriginal] = useState('');
  useEffect(() => { if (linhas && !original) setOriginal(linhas.map((l) => l.hash).join()); }, [linhas, original]);
  const reordenou = !!linhas && !!original && linhas.map((l) => l.hash).join() !== original;
  // O mais antigo que sobra não tem com quem se juntar.
  const primeiro = linhas ? [...linhas].reverse().find((l) => l.acao !== 'tirar') : undefined;
  const pode = !!linhas && (mudou || reordenou) && !!primeiro && primeiro.acao !== 'juntar' && !repo.alteracoes;
  return (
    <Moldura titulo={tx('Organizar commits')} fechar={fechar} acoes={<Button appearance="primary" disabled={!pode} onClick={() => enviar({ tipo: 'organizar', passos: passos() })}>{tx('Aplicar')}</Button>}>
      {erro && <p className="git-aviso">{erro}</p>}
      {!linhas && !erro && <Spinner size="tiny" />}
      {linhas?.length === 0 && <p>{tx('Não há commits sem push para organizar. Os já enviados não podem ser reescritos.')}</p>}
      {linhas && linhas.length > 0 && <p className="fraco">{tx('Só os commits sem push. O mais novo fica em cima.')}</p>}
      <ul className="git-passos">
        {linhas?.map((l, i) => (
          <li key={l.hash}>
            <Button size="small" appearance="subtle" icon={<ArrowUp16Regular />} aria-label={tx('Subir {0}', l.antigo)} disabled={i === 0} onClick={() => mover(i, -1)} />
            <Button size="small" appearance="subtle" icon={<ArrowDown16Regular />} aria-label={tx('Descer {0}', l.antigo)} disabled={i === linhas.length - 1} onClick={() => mover(i, 1)} />
            <Select size="small" aria-label={tx('O que fazer com {0}', l.antigo)} value={l.acao} onChange={(_, d) => mudar(i, { acao: d.value as Passo['acao'] })}>
              <option value="manter">{tx('Manter')}</option>
              <option value="juntar">{tx('Juntar com o de baixo')}</option>
              <option value="tirar">{tx('Tirar')}</option>
            </Select>
            <Input size="small" aria-label={tx('Mensagem de {0}', l.antigo)} value={l.titulo} disabled={l.acao !== 'manter'} onChange={(_, d) => mudar(i, { titulo: d.value })} />
          </li>
        ))}
      </ul>
      {semCommit(repo)}
    </Moldura>
  );
}
