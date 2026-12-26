import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/** O site é montado uma vez em uma pasta temporária e servido por um endereço que só existe no teste. */
const SAIDA = mkdtempSync(join(tmpdir(), 'site-'));
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4',
};
const textos = (l: string) => JSON.parse(readFileSync(`site/textos/${l}.json`, 'utf8')) as Record<string, string>;

test.describe.configure({ mode: 'serial' });
test.beforeAll(() => {
  execFileSync('npx', ['vite', 'build', '--config', 'site/vite.config.ts', '--outDir', SAIDA, '--emptyOutDir'], { shell: process.platform === 'win32' });
});

async function abrir(page: Page, caminho = 'index.html') {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));
  await page.route('http://site.test/**', (rota) => {
    const arquivo = join(SAIDA, decodeURIComponent(new URL(rota.request().url()).pathname));
    if (!existsSync(arquivo) || !statSync(arquivo).isFile()) return rota.fulfill({ status: 404, body: '' });
    return rota.fulfill({ body: readFileSync(arquivo), contentType: TIPOS[extname(arquivo)] });
  });
  await page.goto(`http://site.test/${caminho}`);
  return erros;
}
/** Rola a página inteira para as imagens preguiçosas carregarem e devolve as que quebraram. */
async function imagensQuebradas(page: Page) {
  for (const img of await page.locator('img').all()) await img.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForLoadState('networkidle');
  return page.evaluate(() => [...document.images].filter((i) => !i.complete || !i.naturalWidth).map((i) => i.src));
}

test('site: os dois idiomas têm os mesmos textos, nenhum vazio', () => {
  const [pt, en] = [textos('pt'), textos('en')];
  expect(Object.keys(en).sort()).toEqual(Object.keys(pt).sort());
  for (const t of [pt, en]) for (const [chave, valor] of Object.entries(t)) expect(valor.trim(), chave).not.toBe('');
});

for (const [lingua, caminho] of [['pt', 'index.html'], ['en', 'en/index.html']] as const) {
  test(`site em ${lingua}: sala, Git, escritório, limite e download`, async ({ page }) => {
    const t = textos(lingua);
    await page.setViewportSize({ width: 1280, height: 900 });
    const erros = await abrir(page, caminho);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(t['hero.titulo']);
    await expect(page.locator('body')).not.toContainText('{{');

    await page.getByRole('button', { name: t['sala.claude'] }).click();
    await page.getByRole('button', { name: t['sala.antigravity'] }).click();
    await expect(page.locator('#mesas img')).toHaveCount(2);
    await expect(page.getByRole('button', { name: t['sala.responder'] })).toBeVisible({ timeout: 8000 });
    await page.getByRole('button', { name: t['sala.responder'] }).click();
    await expect(page.locator('#mesas .esperando')).toHaveCount(0);

    await expect(page.locator('#grafo li')).toHaveCount(15);
    await expect(page.locator('#detalhe .linha.mais').first()).toBeVisible();
    await page.locator('#grafo button').last().click();
    await expect(page.locator('#detalhe h3')).toHaveText(await page.locator('#grafo button .titulo').last().innerText());
    await page.locator('#bilhete').dragTo(page.locator('#grafo button').nth(2));
    await expect(page.locator('#grafo .ref.feita')).toHaveCount(1);
    await page.getByRole('button', { name: t['git.desfazer'] }).click();
    await expect(page.locator('#grafo .ref.feita')).toHaveCount(0);
    await page.getByRole('button', { name: t['git.ligar'] }).click();
    await expect(page.locator('#grafo .ref.feita')).toHaveCount(1);

    await page.locator('#baias button').nth(5).click();
    await expect(page.locator('#explicacao')).toHaveText(t['escritorio.5']);
    await page.getByRole('button', { name: t['limite.botao'] }).click();
    await expect(page.locator('#palco-limite')).toHaveClass(/trocado/);

    await expect(page.locator('#trailer video source')).toHaveAttribute('src', new RegExp(`video/trailer-${lingua}\\.mp4$`));

    await expect(page.getByRole('link', { name: t['hero.codigo'], exact: true }).first())
      .toHaveAttribute('href', 'https://github.com/pedrobuture-ship-it/ButureGit');
    // Os três instaladores, com os nomes que o GitHub gera.
    const links = page.locator('#download').getByRole('link', { name: t['download.baixar'], exact: true });
    const base = 'https://github.com/pedrobuture-ship-it/ButureGit/releases/download/v0.13.1/';
    await expect(links).toHaveCount(3);
    expect(await links.evaluateAll((l) => l.map((a) => a.getAttribute('href')))).toEqual(
      ['ButureGit_0.13.1_x64-setup.exe', 'ButureGit_0.13.1_amd64.deb', 'buturegit-0.13.1-1-x86_64.pkg.tar.zst'].map((n) => base + n));
    await expect(page.getByRole('button', { name: t['som.ligar'] })).toHaveAttribute('aria-pressed', 'false');

    expect(await imagensQuebradas(page)).toEqual([]);
    if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/site-${lingua}.png`, fullPage: true });
    expect(erros).toEqual([]);
  });
}

test('site no celular: nada sai para o lado, e o idioma troca pelo botão', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  const erros = await abrir(page);
  await page.locator('#git').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/site-celular.png`, fullPage: true });
  await page.locator('#idioma').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.locator('#idioma').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
  expect(erros).toEqual([]);
});
