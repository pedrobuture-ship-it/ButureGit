/** Página para aprovar as animações, com o mesmo código que o app vai usar. */
import { LADO, olharPara, quadro, separar, type Estado } from '../../src/lemure/animacao';

declare const ATLAS: string;

const NOMES: Record<Estado, [string, string]> = {
  parado: ['Parado', 'nada acontecendo'], codando: ['Codando', 'uma IA rodando'], ansioso: ['Ansioso', 'a IA está demorando'], chamando: ['Esperando você', 'uma IA precisa de você'],
  feliz: ['Feliz', 'tarefa concluída, commit, push'], triste: ['Triste', 'algo falhou'], sonolento: ['Sonolento', 'app parado'],
  dancando: ['Dançando', 'música + botão direito'],
  falando: ['Falando', 'tour e balão'], apontaLado: ['Apontando', 'tour, para o lado'], apontaCima: ['Apontando para cima', 'tour'], apontaBaixo: ['Apontando para baixo', 'tour'], caderno: ['Caderno', 'suas anotações'], apanhou: ['Apanhou', 'um clique'], tonto: ['Tonto', '5 cliques seguidos'],
};
const ESTADOS = Object.keys(NOMES) as Estado[];

const img = new Image();
img.onload = () => {
  const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d')!;
  c.drawImage(img, 0, 0);
  const camadas = separar(c.getImageData(0, 0, img.width, img.height).data);

  const telas: { el: HTMLCanvasElement; estado: () => Estado }[] = [];
  let atual: Estado = 'parado';
  let inicio = performance.now();
  let volta = 0;
  let bpm = 120;
  let cliques: number[] = [];
  let mouse: [number, number] | null = null;
  addEventListener('pointermove', (e) => (mouse = [e.clientX, e.clientY]));

  const trocar = (e: Estado, ms = 0) => {
    atual = e;
    inicio = performance.now();
    clearTimeout(volta);
    if (ms) volta = window.setTimeout(() => trocar('parado'), ms);
    document.querySelectorAll('[data-e]').forEach((b) => b.classList.toggle('ativo', (b as HTMLElement).dataset.e === e));
  };

  const grande = document.querySelector<HTMLCanvasElement>('#grande')!;
  grande.addEventListener('click', () => {
    const agora = Date.now();
    cliques = [...cliques.filter((x) => agora - x < 2500), agora];
    if (cliques.length >= 5) trocar('tonto', 3500);
    else trocar('apanhou', 650);
  });
  grande.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    trocar(atual === 'dancando' ? 'parado' : 'dancando');
  });
  telas.push({ el: grande, estado: () => atual });
  telas.push({ el: document.querySelector<HTMLCanvasElement>('#lateral')!, estado: () => atual });

  const grade = document.querySelector('#grade')!;
  for (const e of ESTADOS) {
    const b = document.createElement('button');
    b.dataset.e = e;
    const el = Object.assign(document.createElement('canvas'), { width: LADO, height: LADO });
    b.append(el, Object.assign(document.createElement('strong'), { textContent: NOMES[e][0] }),
      Object.assign(document.createElement('span'), { textContent: NOMES[e][1] }));
    b.addEventListener('click', () => trocar(e));
    grade.append(b);
    telas.push({ el, estado: () => e });
  }
  document.querySelector<HTMLInputElement>('#bpm')!.addEventListener('input', (e) => {
    bpm = Number((e.target as HTMLInputElement).value);
    document.querySelector('#valor')!.textContent = String(bpm);
  });

  const pintar = (agora: number) => {
    for (const { el, estado } of telas) {
      const e = estado();
      const r = el.getBoundingClientRect();
      const k = r.width / LADO;
      const olhar = mouse ? olharPara(mouse[0] - (r.left + 47.5 * k), mouse[1] - (r.top + 32 * k)) : ([0, 0] as [number, number]);
      // Os quadrinhos repetem o golpe, para dar para ver.
      const t = el === grande || el.id === 'lateral' ? agora - inicio : e === 'apanhou' ? agora % 900 : agora;
      el.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(quadro(camadas, e, t, olhar, bpm)), LADO, LADO), 0, 0);
    }
    requestAnimationFrame(pintar);
  };
  trocar('parado');
  requestAnimationFrame(pintar);
};
img.src = ATLAS;
