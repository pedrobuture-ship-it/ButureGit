import { expect, test, type Page } from '@playwright/test';

/** Troca o lado Rust por um simulado, direto no ponto por onde o Tauri conversa. */
async function abrir(page: Page) {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));

  await page.addInitScript(() => {
    const dia = (n: number) => {
      const d = new Date(Date.now() + n * 86_400_000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const repo = (id: string, extra: object) => ({
      id, nome: id, caminho: `/repos/${id}`, branch: 'main', commits: 10, ultimoCommit: Date.now() / 1000 - 3600,
      alteracoes: 0, semPush: 0, atras: 0, remoto: 'https://github.com/a/b.git', pagina: 'https://github.com/a/b',
      branches: [{ nome: 'main', ultimoCommit: 1, upstream: 'origin/main', situacao: '' }], worktrees: [],
      ultimoFetch: null, primeiroCommit: 'abc', erro: null, tarefasAbertas: 0, tarefasTotal: 0, notas: 0, favorito: false, ...extra,
    });
    const tarefa = (arquivo: string, titulo: string, prazo: string | null, prioridade = 'media') => ({
      projeto: 'alfa', tipo: 'tarefa', arquivo, titulo, prioridade, status: 'a-fazer', prazo, branch: 'sumida',
      criada: dia(-9), concluida: null, corpo: 'texto', versao: '1', aviso: null,
    });
    const estado = {
      chamadas: [] as { cmd: string; args: any }[],
      repos: [
        repo('alfa', { semPush: 2, tarefasAbertas: 3, tarefasTotal: 3 }),
        repo('beta', { remoto: null, pagina: null, alteracoes: 4, commits: 5 }),
      ],
      tarefas: [
        tarefa('0001-velha.md', 'Velha', dia(-2)),
        tarefa('0002-hoje.md', 'De hoje', dia(0), 'urgente'),
        tarefa('0003-solta.md', 'Solta', null),
      ],
      ouvintes: {} as Record<string, number>,
      commits: [] as any[],
    };
    const agora = Math.floor(Date.now() / 1000);
    const commit = (n: number, titulo: string, pais: number[], coluna: number, extra: object = {}) => ({
      hash: String(n).repeat(40), pais: pais.map((p) => String(p).repeat(40)), autor: n === 2 ? 'Beto' : 'Ana',
      data: agora - (10 - n) * 3600, registrado: agora - (10 - n) * 3600, titulo, refs: [], semPush: false, coluna, tracos: [], ...extra,
    });
    estado.commits = [
      commit(4, 'Junta a branch do login', [3, 2], 0, { refs: [{ nome: 'main', tipo: 'atual' }], semPush: true }),
      commit(3, 'Ajusta o rodapé', [1], 0),
      commit(2, 'Corrige o login', [1], 1),
      commit(1, 'Primeiro commit', [], 0, { refs: [{ nome: 'v1', tipo: 'tag' }] }),
    ];
    const callbacks = new Map<number, (x: unknown) => void>();
    let proximo = 1;
    const comandos: Record<string, (a: any) => unknown> = {
      config_ler: () => ({
        pastas: ['/repos'], incluirOcultas: false, profundidade: 6, ocultos: [], favoritos: [], pastaDados: '/dados',
        tema: 'sistema', diasParado: 30, programas: { editor: 'kate', terminal: 'konsole', arquivos: 'dolphin', lazygit: 'lazygit' },
      }),
      panorama: () => ({ repos: estado.repos, orfaos: [], varridoEm: 0 }),
      itens: (a) => (a.tipo === 'tarefa' && a.projeto === 'alfa' ? estado.tarefas : []),
      todas_tarefas: () => ({ projetos: [{ id: 'alfa', nome: 'alfa', caminho: '/repos/alfa' }], tarefas: estado.tarefas }),
      salvar_item: (a) => {
        const atual = estado.tarefas.find((t) => t.arquivo === a.arquivo)!;
        if (atual.versao !== a.versao) throw { mensagem: 'O arquivo mudou no disco.', atual };
        Object.assign(atual, a.edicao, { versao: atual.versao + '+' });
        return { ...atual };
      },
      historico: (a) => {
        const lista = estado.commits.filter((c) => !a.branch || c.refs.some((r) => r.nome === a.branch)).slice(0, a.limite);
        return { commits: lista, total: estado.commits.length, colunas: 2 };
      },
      commit: (a) => {
        const c = estado.commits.find((x) => x.hash.startsWith(a.hash))!;
        return {
          ...c, mensagem: `${c.titulo}\n\nCorpo de ${c.titulo}`,
          arquivos: [
            { caminho: 'src/login.ts', antigo: null, situacao: 'M', mais: 1, menos: 1, submodulo: false },
            { caminho: 'logo.png', antigo: null, situacao: 'A', mais: null, menos: null, submodulo: false },
          ],
        };
      },
      diff: (a) => a.caminho === 'logo.png'
        ? { binario: true, blocos: [], totalLinhas: 0, cortado: false }
        : {
            binario: false, totalLinhas: 3, cortado: false,
            blocos: [{ cabecalho: '@@ -1,2 +1,2 @@', linhas: [
              { tipo: ' ', antes: 1, depois: 1, texto: 'const a = 1;' },
              { tipo: '-', antes: 2, depois: null, texto: 'return "<velho>";' },
              { tipo: '+', antes: null, depois: 2, texto: 'return "<novo>";' },
            ] }],
          },
      planejar_push: () => ({ branch: 'main', remoto: 'origin', destino: 'main', commits: 2, criaUpstream: false }),
      push: () => 'enviado',
    };
    (window as any).__simulado = {
      estado,
      mudarNoDisco(arquivo: string, parte: object) {
        estado.tarefas = estado.tarefas.map((t) => (t.arquivo === arquivo ? { ...t, ...parte, versao: t.versao + 'x' } : t));
        callbacks.get(estado.ouvintes['dados-mudaram'])?.({ event: 'dados-mudaram', id: 0, payload: null });
      },
    };
    (window as any).__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
    (window as any).__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback: (f: (x: unknown) => void) => {
        callbacks.set(proximo, f);
        return proximo++;
      },
      unregisterCallback: () => {},
      invoke: async (cmd: string, args: any) => {
        if (cmd === 'plugin:event|listen') {
          estado.ouvintes[args.event] = args.handler;
          return args.handler;
        }
        if (cmd.startsWith('plugin:')) return false;
        estado.chamadas.push({ cmd, args });
        return structuredClone(comandos[cmd]?.(args));
      },
    };
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  return erros;
}

const chamadas = (page: Page, cmd: string) =>
  page.evaluate((c) => (window as any).__simulado.estado.chamadas.filter((x: any) => x.cmd === c), cmd);

const abrirTarefas = async (page: Page) => {
  await page.getByRole('cell', { name: /alfa/ }).click();
  await page.getByRole('tab', { name: /Tarefas/ }).click();
};

test('totais e filtro por alerta', async ({ page }) => {
  const erros = await abrir(page);
  await expect(page.locator('.cartao', { hasText: 'Commits' })).toContainText('15');
  await page.getByRole('button', { name: /Sem remoto/ }).click();
  await expect(page.getByText('1 de 2')).toBeVisible();
  await expect(page.getByRole('cell', { name: /alfa/ })).toHaveCount(0);
  expect(erros).toEqual([]);
});

test('edição externa com alterações pendentes vira conflito', async ({ page }) => {
  const erros = await abrir(page);
  await abrirTarefas(page);
  await expect(page.getByText('(branch removida)').first()).toBeVisible();
  await page.getByRole('button', { name: /Velha/ }).click();
  await page.getByLabel('Título').fill('Meu título');
  await page.evaluate(() => (window as any).__simulado.mudarNoDisco('0001-velha.md', { titulo: 'Título da IA' }));
  await expect(page.getByText('Qual versão fica?')).toBeVisible();
  await expect(page.getByLabel('Título')).toHaveValue('Meu título');
  await page.getByRole('button', { name: 'Usar a do disco' }).click();
  await expect(page.getByLabel('Título')).toHaveValue('Título da IA');
  expect(erros).toEqual([]);
});

test('sem alterações pendentes, a edição externa entra sozinha; Ctrl+S salva', async ({ page }) => {
  await abrir(page);
  await abrirTarefas(page);
  await page.getByRole('button', { name: /Velha/ }).click();
  await page.evaluate(() => (window as any).__simulado.mudarNoDisco('0001-velha.md', { titulo: 'Atualizada fora' }));
  await expect(page.getByLabel('Título')).toHaveValue('Atualizada fora');
  await page.getByLabel('Título').fill('Salva no app');
  await page.getByLabel('Título').press('Control+s');
  await expect(page.getByRole('button', { name: /Salva no app/ })).toBeVisible();
  await expect(page.getByText('removido do disco')).toHaveCount(0);
});

test('sair com alterações pede confirmação', async ({ page }) => {
  await abrir(page);
  await abrirTarefas(page);
  await page.getByRole('button', { name: /Velha/ }).click();
  await page.getByLabel('Título').fill('Não salvo');
  await page.getByRole('button', { name: /Solta/ }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByLabel('Título')).toHaveValue('Não salvo');
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
});

test('push só acontece depois de confirmar', async ({ page }) => {
  await abrir(page);
  await page.getByRole('cell', { name: /alfa/ }).click();
  await page.getByRole('button', { name: 'Push', exact: true }).click();
  await expect(page.getByText('Enviar 2 commit(s) da branch main para origin/main.')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  expect(await chamadas(page, 'push')).toHaveLength(0);
  await page.getByRole('button', { name: 'Push', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Push' }).click();
  await expect(page.getByText('Push concluído')).toBeVisible();
  expect(await chamadas(page, 'push')).toHaveLength(1);
});

test('tarefas agrupadas por prazo, no tema escuro também', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const erros = await abrir(page);
  await page.getByRole('navigation').getByRole('button', { name: 'Tarefas' }).click();
  for (const grupo of ['Atrasadas', 'Hoje', 'Sem prazo']) await expect(page.getByRole('heading', { name: new RegExp(grupo) })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Próximas/ })).toHaveCount(0);
  expect(erros).toEqual([]);
});

const abrirCommits = async (page: Page) => {
  await page.getByRole('cell', { name: /alfa/ }).click();
  await page.getByRole('tab', { name: /Commits/ }).click();
  await expect(page.getByRole('option')).toHaveCount(4);
};

test('commits: detalhe, diff, teclado e filtros', async ({ page }) => {
  const erros = await abrir(page);
  await abrirCommits(page);
  await expect(page.getByRole('heading', { name: 'Junta a branch do login' })).toBeVisible();
  await expect(page.locator('.diff-linha.mais')).toContainText('return "<novo>";');
  await expect(page.locator('.diff-linha.menos')).toContainText('return "<velho>";');
  await page.getByRole('button', { name: /logo\.png/ }).click();
  await expect(page.getByText('Arquivo binário')).toBeVisible();
  await page.getByRole('listbox', { name: 'Commits' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('heading', { name: 'Ajusta o rodapé' })).toBeVisible();
  await page.getByPlaceholder('Mensagem, autor ou hash').fill('login');
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.getByPlaceholder('Mensagem, autor ou hash').fill('');
  await page.getByRole('button', { name: 'Sem push' }).click();
  await expect(page.getByRole('option')).toHaveCount(1);
  expect(erros).toEqual([]);
});
