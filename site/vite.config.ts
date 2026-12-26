/**
 * O site: duas páginas estáticas (`/` em português, `/en/` em inglês) montadas de um molde só.
 * Usa o desenho e a animação do app direto de `../src`, sem copiar.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const aqui = (caminho: string) => fileURLToPath(new URL(caminho, import.meta.url));
const json = (caminho: string) => JSON.parse(readFileSync(aqui(caminho), 'utf8'));
const escapar = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function paginas(): Plugin {
  return {
    name: 'paginas-do-site',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const lingua = /data-lingua="(\w+)"/.exec(html)![1] as 'pt' | 'en';
        const textos: Record<string, string> = json(`textos/${lingua}.json`);
        const raiz = lingua === 'pt' ? './' : '../';
        const video = `video/trailer-${lingua}.mp4`;
        // O vídeo só entra depois de aprovado; sem ele, a seção avisa que vem em breve.
        const trailer = !process.env.SEM_TRAILER && existsSync(aqui(`estatico/${video}`))
          ? `<video controls preload="none" playsinline poster="/capa-${lingua}.jpg" aria-label="${escapar(textos['trailer.rotulo'])}"><source src="/${video}" type="video/mp4"></video>`
          : `<p class="cartao">${escapar(textos['trailer.breve'])}</p>`;
        const proprios: Record<string, string> = { lingua, repositorio: json('config.json').repositorio, 'outra.pagina': lingua === 'pt' ? 'en/index.html' : '../index.html' };
        const pagina = readFileSync(aqui('pagina.html'), 'utf8').replaceAll('./imagens/', `${raiz}imagens/`);
        const pronta = html.replace('<!--pagina-->', () => pagina).replace(/\{\{([\w.]+)\}\}/g, (_, chave: string) => {
          if (chave === 'trailer.video') return trailer;
          const valor = proprios[chave] ?? textos[chave];
          if (!valor) throw new Error(`falta o texto "${chave}" em ${lingua}`);
          return escapar(valor);
        });
        const dados = JSON.stringify({ textos, config: json('config.json') }).replace(/</g, '\\u003c');
        return pronta.replace('</body>', () => `<script type="application/json" id="dados">${dados}</script>\n</body>`);
      },
    },
  };
}

export default defineConfig({
  root: aqui('.'),
  base: './',
  publicDir: 'estatico',
  plugins: [paginas()],
  server: { port: 4321, fs: { allow: [aqui('..')] } },
  preview: { port: 4321 },
  build: {
    target: 'es2022',
    outDir: 'publico',
    emptyOutDir: true,
    rollupOptions: { input: { pt: aqui('index.html'), en: aqui('en/index.html') } },
  },
});
