/** O que se mexe no site. Nada é guardado no navegador, e o som começa desligado. */
import { LADO, olharPara, quadro, separar, type Estado } from '../src/lemure/animacao';
import poses from '../src/lemure/poses.png';
import { CORES, pintar } from '../src/escritorio/pintar';
import codandoA from '../src/escritorio/codando-a.png';
import codandoARoupa from '../src/escritorio/codando-a-roupa.png';
import codandoB from '../src/escritorio/codando-b.png';
import codandoBRoupa from '../src/escritorio/codando-b-roupa.png';
import acenandoA from '../src/escritorio/acenando-a.png';
import acenandoARoupa from '../src/escritorio/acenando-a-roupa.png';
import acenandoB from '../src/escritorio/acenando-b.png';
import acenandoBRoupa from '../src/escritorio/acenando-b-roupa.png';
import grafoPt from './dados/grafo-pt.json';
import grafoEn from './dados/grafo-en.json';

interface Commit { hash: string; pais: string[]; autor: string; data: number; titulo: string; refs: { nome: string; tipo: string }[]; semPush: boolean; coluna: number }
interface Diff { blocos: { cabecalho: string; linhas: { tipo: string; texto: string }[] }[] }
interface Grafo {
  historico: { commits: Commit[] };
  alvo: string;
  todos: Record<string, { arquivos: { caminho: string; mais: number | null; menos: number | null }[]; diffs: Record<string, Diff> }>;
}

const { textos, config } = JSON.parse(document.getElementById('dados')!.textContent!) as {
  textos: Record<string, string>;
  config: { disponivel: boolean; versao: string; repositorio: string };
};
const lingua = document.documentElement.dataset.lingua as 'pt' | 'en';
const tx = (chave: string, ...valores: string[]) => valores.reduce((t, v, i) => t.replace(`{${i}}`, v), textos[chave]);
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const todos = <T extends HTMLElement = HTMLElement>(s: string) => [...document.querySelectorAll<T>(s)];
const quieto = window.matchMedia('(prefers-reduced-motion: reduce)');
function criar<K extends keyof HTMLElementTagNameMap>(nome: K, classe = '', texto = ''): HTMLElementTagNameMap[K] {
  const el = document.createElement(nome);
  el.className = classe;
  el.textContent = texto;
  return el;
}

// ---- som ----
const sons = import.meta.glob<string>('./sons/*.mp3', { eager: true, query: '?url', import: 'default' });
let comSom = false;
function tocar(nome: string) {
  if (!comSom) return;
  const audio = new Audio(sons[`./sons/${nome}.mp3`]);
  audio.volume = 0.6;
  void audio.play().catch(() => {});
}
$('#som').addEventListener('click', (e) => {
  comSom = !comSom;
  const botao = e.currentTarget as HTMLButtonElement;
  botao.setAttribute('aria-pressed', String(comSom));
  botao.textContent = tx(comSom ? 'som.desligar' : 'som.ligar');
  tocar('clique');
});

// ---- o Buture da recepção: o mesmo desenho do app, com os olhos no ponteiro ----
function recepcao() {
  const tela = $<HTMLCanvasElement>('#buture');
  const imagem = new Image();
  imagem.onload = () => {
    const atlas = document.createElement('canvas');
    atlas.width = imagem.width;
    atlas.height = imagem.height;
    const c = atlas.getContext('2d', { willReadFrequently: true })!;
    c.drawImage(imagem, 0, 0);
    const camadas = separar(c.getImageData(0, 0, atlas.width, atlas.height).data);
    const desenho = tela.getContext('2d')!;
    let ponteiro: [number, number] | null = null;
    let estado: Estado = 'falando';
    let desde = performance.now();
    const passar = (novo: Estado) => { estado = novo; desde = performance.now(); };
    window.addEventListener('pointermove', (e) => { ponteiro = [e.clientX, e.clientY]; });
    $('.cutucar').addEventListener('click', () => { passar('apanhou'); tocar('feliz'); });
    const pintarQuadro = () => {
      if (!document.hidden) {
        const t = performance.now() - desde;
        if ((estado === 'falando' && t > 1800) || (estado === 'apanhou' && t > 900)) passar('parado');
        let olhar: [number, number] = [0, 0];
        if (ponteiro) {
          const r = tela.getBoundingClientRect();
          olhar = olharPara(ponteiro[0] - (r.left + (r.width * 47.5) / LADO), ponteiro[1] - (r.top + (r.height * 32) / LADO));
        }
        desenho.putImageData(new ImageData(new Uint8ClampedArray(quadro(camadas, estado, quieto.matches ? 0 : performance.now() - desde, olhar)), LADO, LADO), 0, 0);
        tela.dataset.estado = estado;
      }
      if (!quieto.matches) window.setTimeout(pintarQuadro, 60);
    };
    pintarQuadro();
  };
  imagem.src = poses;
}

// ---- a sala das IAs ----
interface Mesa { ia: string | null; esperando: boolean; quadros: { codando: string[]; acenando: string[] } | null }
const MESAS = 4;
const mesas: Mesa[] = Array.from({ length: MESAS }, () => ({ ia: null, esperando: false, quadros: null }));
let chamada: number | undefined;

function desenharMesas() {
  $('#mesas').replaceChildren(...mesas.map((m) => {
    const li = criar('li', m.esperando ? 'mesa esperando' : 'mesa');
    if (!m.ia || !m.quadros) {
      li.append(criar('span', 'vazia', tx('sala.vazia')));
      return li;
    }
    const img = criar('img');
    img.alt = '';
    img.width = 220;
    img.height = 212;
    img.src = (m.esperando ? m.quadros.acenando : m.quadros.codando)[0];
    li.append(img, criar('strong', '', m.ia), criar('span', 'situacao', tx(m.esperando ? 'sala.esperando' : 'sala.trabalhando')));
    if (m.esperando) {
      const botao = criar('button', 'botao', tx('sala.responder'));
      botao.type = 'button';
      botao.addEventListener('click', () => { m.esperando = false; tocar('clique'); desenharMesas(); });
      li.append(botao);
    }
    return li;
  }));
}
async function sentar(ia: string) {
  const i = mesas.findIndex((m) => !m.ia);
  if (i < 0) { $('#aviso-sala').textContent = tx('sala.cheia'); return; }
  const m = mesas[i];
  m.ia = ia;
  const cor = CORES[(i * 2 + (ia === 'Claude' ? 0 : 1)) % CORES.length];
  const de = async (base: string, roupa: string) => pintar(base, roupa, cor).catch(() => base);
  const quadros = {
    codando: await Promise.all([de(codandoA, codandoARoupa), de(codandoB, codandoBRoupa)]),
    acenando: await Promise.all([de(acenandoA, acenandoARoupa), de(acenandoB, acenandoBRoupa)]),
  };
  if (m.ia !== ia) return; // a sala foi esvaziada enquanto pintava
  m.quadros = quadros;
  tocar('papel');
  $('#aviso-sala').textContent = tx('sala.sentou', ia);
  desenharMesas();
  window.clearTimeout(chamada);
  // Depois de um tempo, um deles precisa da pessoa.
  chamada = window.setTimeout(() => {
    const trabalhando = mesas.filter((x) => x.quadros && !x.esperando);
    if (!trabalhando.length || mesas.some((x) => x.esperando)) return;
    const quem = trabalhando[0];
    quem.esperando = true;
    tocar('chamado');
    $('#aviso-sala').textContent = tx('sala.chamou', quem.ia!);
    desenharMesas();
  }, 3500);
}
todos('[data-ia]').forEach((b) => b.addEventListener('click', () => void sentar(b.dataset.ia!)));
$('#esvaziar').addEventListener('click', () => {
  window.clearTimeout(chamada);
  mesas.forEach((m) => Object.assign(m, { ia: null, esperando: false, quadros: null }));
  $('#aviso-sala').textContent = '';
  tocar('clique');
  desenharMesas();
});
let passo = 0;
window.setInterval(() => {
  if (quieto.matches || document.hidden) return;
  passo++;
  todos<HTMLImageElement>('#mesas img').forEach((img) => {
    const m = mesas[[...$('#mesas').children].indexOf(img.parentElement!)];
    if (!m?.quadros) return;
    img.src = m.esperando ? m.quadros.acenando[Math.floor(passo / 3) % 2] : m.quadros.codando[passo % 2];
  });
}, 160);

// ---- o Git desenhado ----
const grafo = (lingua === 'en' ? grafoEn : grafoPt) as unknown as Grafo;
const ALTURA = 34;
const x = (coluna: number) => 16 + coluna * 22;
const data = new Intl.DateTimeFormat(lingua === 'en' ? 'en-US' : 'pt-BR', { dateStyle: 'short', timeStyle: 'short' });
let aberto = grafo.alvo;
const ligadas = new Set<string>();

function desenharGrafo() {
  const commits = grafo.historico.commits;
  const onde = new Map(commits.map((c, i) => [c.hash, i]));
  const NS = 'http://www.w3.org/2000/svg';
  const no = (nome: string, atributos: Record<string, string | number>) => {
    const el = document.createElementNS(NS, nome);
    Object.entries(atributos).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  };
  const svg = no('svg', { class: 'trilhos', width: x(2), height: commits.length * ALTURA, 'aria-hidden': 'true' });
  commits.forEach((c, i) => c.pais.forEach((pai) => {
    const j = onde.get(pai);
    if (j === undefined) return;
    const [x1, y1, x2, y2] = [x(c.coluna), i * ALTURA + ALTURA / 2, x(commits[j].coluna), j * ALTURA + ALTURA / 2];
    const d = x1 === x2 ? `M${x1} ${y1}V${y2}` : x2 > x1
      ? `M${x1} ${y1}C${x1} ${y1 + ALTURA} ${x2} ${y1} ${x2} ${y1 + ALTURA}V${y2}`
      : `M${x1} ${y1}V${y2 - ALTURA}C${x1} ${y2} ${x2} ${y2 - ALTURA} ${x2} ${y2}`;
    const traco = no('path', { d, pathLength: 1, class: `col-${Math.max(c.coluna, commits[j].coluna)}` }) as SVGPathElement;
    traco.style.transitionDelay = `${(commits.length - i) * 60}ms`;
    svg.append(traco);
  }));
  commits.forEach((c, i) => svg.append(no('circle', { cx: x(c.coluna), cy: i * ALTURA + ALTURA / 2, r: c.pais.length > 1 ? 4.5 : 6, class: `col-${c.coluna}${c.pais.length > 1 ? ' juncao' : ''}` })));
  const linhas = commits.map((c) => {
    const li = criar('li');
    const botao = criar('button', 'commit');
    botao.type = 'button';
    botao.dataset.hash = c.hash;
    c.refs.filter((r) => r.tipo !== 'remota').forEach((r) => botao.append(criar('span', `ref ${r.tipo}`, r.nome)));
    botao.append(criar('span', 'titulo', c.titulo));
    if (ligadas.has(c.hash)) botao.append(criar('span', 'ref feita', `✓ ${tx('git.tarefa')}`));
    botao.addEventListener('click', () => abrir(c.hash));
    botao.addEventListener('dragover', (e) => { e.preventDefault(); botao.classList.add('sobre'); });
    botao.addEventListener('dragleave', () => botao.classList.remove('sobre'));
    botao.addEventListener('drop', (e) => { e.preventDefault(); ligar(c.hash); });
    li.append(botao);
    return li;
  });
  const lista = $('#grafo');
  lista.replaceChildren(svg, ...linhas);
  marcarAberto();
}
function marcarAberto() {
  todos('#grafo button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.hash === aberto)));
}
function abrir(hash: string) {
  aberto = hash;
  tocar('clique');
  marcarAberto();
  const c = grafo.historico.commits.find((q) => q.hash === hash)!;
  const d = grafo.todos[hash];
  const topo = criar('div', 'detalhe-topo');
  topo.append(criar('h3', '', c.titulo), criar('p', 'nota', `${hash.slice(0, 8)} · ${c.autor} · ${data.format(c.data * 1000)}${c.semPush ? ` · ${tx('git.sempush')}` : ''}`));
  const blocos = d.arquivos.map((a) => {
    const caixa = criar('div', 'arquivo');
    const nome = criar('p', 'arquivo-nome');
    nome.append(criar('code', '', a.caminho), criar('span', 'mais', ` +${a.mais ?? 0}`), criar('span', 'menos', ` −${a.menos ?? 0}`));
    const codigo = criar('pre');
    codigo.tabIndex = 0;
    d.diffs[a.caminho].blocos.forEach((b) => b.linhas.forEach((l) => codigo.append(criar('span', l.tipo === '+' ? 'linha mais' : l.tipo === '-' ? 'linha menos' : 'linha', `${l.tipo} ${l.texto}\n`))));
    caixa.append(nome, codigo);
    return caixa;
  });
  $('#detalhe').replaceChildren(topo, ...blocos);
}
function ligar(hash: string) {
  ligadas.clear();
  ligadas.add(hash);
  tocar('commit');
  const c = grafo.historico.commits.find((q) => q.hash === hash)!;
  const aviso = $('#ligada');
  const desfazer = criar('button', 'botao', tx('git.desfazer'));
  desfazer.type = 'button';
  desfazer.addEventListener('click', () => { ligadas.clear(); aviso.replaceChildren(); $('#bilhete').hidden = false; desenharGrafo(); });
  aviso.replaceChildren(criar('span', '', tx('git.ligada', c.titulo)), desfazer);
  $('#bilhete').hidden = true;
  desenharGrafo();
}
$('#bilhete').addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', tx('git.tarefa')));
$('#ligar').addEventListener('click', () => ligar(aberto));

// ---- o escritório ----
todos<HTMLButtonElement>('#baias button').forEach((b) => {
  const i = b.dataset.baia!;
  b.setAttribute('aria-label', `${tx('escritorio.baia', String(Number(i) + 1))}: ${tx(`escritorio.${i}`)}`);
  b.addEventListener('click', () => {
    todos('#baias button').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    $('#explicacao').textContent = tx(`escritorio.${i}`);
    tocar('papel');
  });
});

// ---- o limite ----
$('#trocar').addEventListener('click', (e) => {
  const botao = e.currentTarget as HTMLButtonElement;
  const trocado = $('#palco-limite').classList.toggle('trocado');
  botao.setAttribute('aria-pressed', String(trocado));
  botao.textContent = tx(trocado ? 'limite.voltar' : 'limite.botao');
  tocar(trocado ? 'feliz' : 'clique');
});

// ---- download ----
const agente = navigator.userAgent;
// O navegador não diz qual Linux é: só marca o .deb quando a distribuição aparece no nome.
const meu = /Windows/.test(agente) ? 'windows' : /Ubuntu|Debian|Mint/.test(agente) ? 'deb' : null;
const ARQUIVOS: Record<string, string> = {
  windows: `ButureGit_${config.versao}_x64-setup.exe`,
  deb: `ButureGit_${config.versao}_amd64.deb`,
  arch: `buturegit-${config.versao}-1-x86_64.pkg.tar.zst`,
};
$('#versao').textContent = tx(config.disponivel ? 'download.texto' : 'download.texto.breve', config.versao);
todos('[data-sistema]').forEach((cartao) => {
  const sistema = cartao.dataset.sistema!;
  if (sistema === meu) {
    cartao.classList.add('destaque');
    cartao.prepend(criar('span', 'selo', tx('download.seu')));
  }
  const acao = cartao.querySelector('.acao')!;
  if (config.disponivel) {
    const a = criar('a', 'botao primario', tx('download.baixar'));
    a.href = `${config.repositorio}/releases/download/v${config.versao}/${ARQUIVOS[sistema]}`;
    acao.replaceChildren(a);
  } else {
    const b = criar('button', 'botao', tx('download.breve'));
    b.type = 'button';
    b.disabled = true;
    acao.replaceChildren(b);
  }
});

// ---- começar ----
recepcao();
desenharMesas();
desenharGrafo();
abrir(grafo.alvo);
new IntersectionObserver((vistos, observador) => {
  if (vistos.some((v) => v.isIntersecting)) {
    $('#grafo').classList.add('desenhado');
    observador.disconnect();
  }
}, { threshold: 0.15 }).observe($('#grafo'));
