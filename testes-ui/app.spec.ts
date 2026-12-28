import { expect, test, type Page, type Locator } from '@playwright/test';
import { en } from '../src/idiomas/en';

/** Troca o lado Rust por um simulado, direto no ponto por onde o Tauri conversa. */
async function abrir(page: Page, opcoes: { convite?: boolean; semRepos?: boolean; escritorio?: boolean; versao?: string } = {}) {
  const erros: string[] = [];
  page.on('pageerror', (e) => erros.push(e.message));
  page.on('console', (m) => m.type() === 'error' && erros.push(m.text()));

  await page.addInitScript((opcoes) => {
    // O convite do tour só aparece nos testes que falam dele.
    if (!opcoes.convite) localStorage.setItem('guia-convite', 'true');
    // A maioria dos testes usa a Visão geral em tabela.
    if (!opcoes.escritorio && !localStorage.getItem('visao-geral')) localStorage.setItem('visao-geral', 'tabela');
    const dia = (n: number) => {
      const d = new Date(Date.now() + n * 86_400_000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const repo = (id: string, extra: object) => ({
      id, nome: id, caminho: `/repos/${id}`, branch: 'main', commits: 10, ultimoCommit: Date.now() / 1000 - 3600,
      alteracoes: 0, semPush: 0, atras: 0, remoto: 'https://github.com/a/b.git', pagina: 'https://github.com/a/b',
      branches: [{ nome: 'main', ultimoCommit: 1, upstream: 'origin/main', situacao: '' }], worktrees: [],
      ultimoFetch: null, primeiroCommit: 'abc', erro: null, tarefasAbertas: 0, tarefasTotal: 0, notas: 0, documentos: 0, aRevisar: 0, favorito: false, notasNoRepo: false, notasPendentes: 0, notasProblema: null,
      notasNoRemoto: false, notasCopia: false, ...extra,
    });
    const tarefa = (arquivo: string, titulo: string, prazo: string | null, prioridade = 'media') => ({
      projeto: 'alfa', tipo: 'tarefa', arquivo, titulo, prioridade, status: 'a-fazer', prazo, branch: 'sumida',
      criada: dia(-9), concluida: null, corpo: 'texto', versao: '1', aviso: null, commits: [] as any[],
    });
    const estado = {
      chamadas: [] as { cmd: string; args: any }[],
      repos: [
        repo('alfa', { aRevisar: 3, semPush: 2, tarefasAbertas: 3, tarefasTotal: 3 }),
        repo('beta', { remoto: null, pagina: null, alteracoes: 4, commits: 5 }),
      ],
      tarefas: [
        tarefa('0001-velha.md', 'Velha', dia(-2)),
        tarefa('0002-hoje.md', 'De hoje', dia(0), 'urgente'),
        tarefa('0003-solta.md', 'Solta', null),
      ],
      ouvintes: {} as Record<string, number>,
      commits: [] as any[],
      antes: [] as any[],
      revisoes: [] as any[],
      perdidos: [] as any[],
      lateral: {
        grupos: [] as any[], recentes: [] as string[], conversas: [] as any[], aviso: null, icones: {} as Record<string, string>, ordens: {} as Record<string, string[]>,
        secoes: ['abertos', 'favoritos', 'recentes', 'grupos', 'todos'], menu: ['geral', 'tarefas', 'busca', 'sessoes'],
        fixados: [] as string[], ferramentas: {} as Record<string, string>,
      },
      lixeira: [] as any[],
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
    const sessao = (chave: string, situacao: string, extra: object) => ({
      chave, ferramenta: 'claude', ferramentaNome: 'Claude Code', nome: chave, pasta: '/repos/alfa', projeto: 'alfa', situacao,
      esperando: null, inicio: Date.now() - 60000, viva: true, conectavel: true, instrucao: null, terminal: null, sessaoId: null, copias: 1, ...extra,
    });
    (estado as any).painel = {
      sessoes: [
        sessao('em segundo plano', 'trabalhando', {}),
        sessao('em outro terminal', 'ociosa', { conectavel: false, instrucao: 'digite /bg nessa sessão' }),
      ],
      apps: ['Zed'], aviso: null,
      ferramentas: [{ ferramenta: 'claude', nome: 'Claude Code', instalada: true }],
    };
    const documento = (nome: string, especie: string, tamanho: number, dias: number) => ({ nome, especie, tamanho, quando: Date.now() - dias * 86_400_000, fixado: false });
    (estado as any).documentos = [
      documento('tela do bug.png', 'imagem', 2_400_000, 1),
      documento('demonstração.mp4', 'video', 3_400_000_000, 2),
      documento('contrato.pdf', 'pdf', 90_000, 3),
    ];
    const recebidos = new Map<number, { nome: string; tamanho: number }>();
    const PONTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const mudanca = (caminho: string, situacao: string) => ({ caminho, antigo: null, situacao, novo: situacao === 'A', parcial: false, submodulo: false, versao: '1' });
    (estado as any).mudancas = [mudanca('docs/novo.md', 'A'), mudanca('src/login.ts', 'M')];
    (estado as any).antigas = Array.from({ length: 12 }, (_, i) => ({
      ferramenta: i === 1 ? 'antigravity' : 'claude', ferramentaNome: i === 1 ? 'Antigravity CLI' : 'Claude Code', id: `c${i}`,
      titulo: i === 0 ? 'Corrigir o login' : `Conversa ${i}`, pasta: i === 1 ? '/repos/alfa/src' : '/repos/alfa', quando: Date.now() - (i + 1) * 3_600_000,
    }));
    let ocupados: number[] = [];
    const ligarTerminal = (a: any, chave: string | null, encerraAoFechar: boolean, shell = false) => {
      ocupados = encerraAoFechar ? [7] : [];
      setTimeout(() => a.canal.onmessage({ tipo: 'dados', base64: btoa('\x1b[?2004hsessao falsa pronta\r\n') }), 50);
      return { id: 7, chave, projeto: 'alfa', titulo: 'x', encerraAoFechar, shell };
    };
    let proximo = 1;
    const comandos: Record<string, (a: any) => unknown> = {
      config_ler: () => ({
        pastas: ['/repos'], incluirOcultas: false, profundidade: 6, ocultos: [], favoritos: [], pastaDados: '/dados',
        tema: 'sistema', diasParado: 30, gitNome: '', gitEmail: '', avisarSessoes: true, programas: { editor: 'kate', terminal: 'konsole', arquivos: 'dolphin', lazygit: 'lazygit' },
      }),
      ativar_notas: (a) => Object.assign(estado.repos.find((r: any) => r.id === a.projeto)!, { notasNoRepo: true, notasPendentes: 3, notasCopia: true }) && null,
      desativar_notas: (a) => Object.assign(estado.repos.find((r: any) => r.id === a.projeto)!, { notasNoRepo: false, notasPendentes: 0 }) && null,
      destino_das_notas: () => ({ remoto: 'origin', url: 'https://github.com/a/b.git', visibilidade: 'publico', semEscrita: false }),
      planejar_envio: () => ({
        destino: { remoto: 'origin', url: 'https://github.com/a/b.git', visibilidade: 'publico', semEscrita: false },
        liberado: estado.chamadas.some((c) => c.cmd === 'liberar_envio'), atras: 0, haOQueEnviar: true, assinatura: 'x',
        arquivos: [{ situacao: 'A', caminho: 'tarefas/0001-velha.md' }], suspeitas: [{ arquivo: 'notas/x.md', tipo: 'token do GitHub' }],
      }),
      liberar_envio: () => null,
      enviar_notas: () => null,
      receber_notas: (a) => Object.keys(a.escolhas).length
        ? { novidades: 1, conflitos: [] }
        : { novidades: 1, conflitos: [{ caminho: 'tarefas/0001-velha.md', meu: 'texto daqui', deles: null }] },
      painel_sessoes: () => structuredClone((estado as any).painel),
      lateral: () => estado.lateral,
      mudar_lateral: ({ acao: a }) => {
        const l = estado.lateral;
        const grupo = (nome: string) => l.grupos.find((g) => g.nome === nome);
        if (a.acao === 'visitar') l.recentes = [a.projeto, ...l.recentes.filter((r) => r !== a.projeto)];
        if (a.acao === 'criarGrupo') l.grupos.push({ nome: a.nome.trim(), recolhido: false, projetos: [] });
        if (a.acao === 'renomearGrupo') grupo(a.grupo).nome = a.nome.trim();
        if (a.acao === 'excluirGrupo') l.grupos = l.grupos.filter((g) => g.nome !== a.grupo);
        if (a.acao === 'recolher') grupo(a.grupo).recolhido = a.recolhido;
        if (a.acao === 'mover') {
          for (const g of l.grupos) g.projetos = g.projetos.filter((p: string) => p !== a.projeto);
          if (a.grupo) grupo(a.grupo).projetos.push(a.projeto);
        }
        if (a.acao === 'icone') a.icone ? (l.icones[a.projeto] = a.icone) : delete l.icones[a.projeto];
        if (a.acao === 'ordenarProjetos') a.grupo ? (grupo(a.grupo).projetos = a.projetos) : (l.ordens[a.secao] = a.projetos);
        if (a.acao === 'ordenarGrupos') l.grupos = a.grupos.map(grupo);
        // A tela só manda o que está à vista; o resto fica no lugar.
        if (a.acao === 'ordenarSecoes') { const fila = [...a.secoes]; l.secoes = l.secoes.map((s) => (a.secoes.includes(s) ? fila.shift() : s)); }
        if (a.acao === 'ordenarMenu') l.menu = a.menu;
        if (a.acao === 'fixar') l.fixados = a.fixar ? [...l.fixados.filter((f) => f !== a.projeto), a.projeto] : l.fixados.filter((f) => f !== a.projeto);
        if (a.acao === 'ordenarFixados') l.fixados = a.projetos;
        if (a.acao === 'fixarConversa') l.conversas.find((c) => c.sessao === a.sessao).fixada = a.fixar;
        return l;
      },
      marcar: (a) => void Object.assign(estado.repos.find((r: any) => r.id === a.projeto)!, a.marca === 'favorito' ? { favorito: a.valor } : {}),
      retomar_conversa: (a) => ligarTerminal(a, `claude:${a.sessao}`, true),
      abrir_sessao: (a) => ligarTerminal(a, a.chave, false),
      nova_sessao: (a) => ligarTerminal(a, null, true),
      retomar_sessao: (a) => ligarTerminal(a, null, true),
      buscar: () => [],
      escrever_terminal: () => null,
      ler_area: () => 'colado da área',
      escrever_area: () => null,
      redimensionar_terminal: () => null,
      fechar_terminal: () => null,
      abrir_shell: (a) => ligarTerminal(a, null, false, true),
      terminais_ocupados: () => ocupados,
      avisar_sistema: () => null,
      pedido_para_ia: () => 'Leia primeiro as instruções\nDepois leia a tarefa',
      entregar_tarefa: (a) => Object.assign(estado.tarefas.find((t) => t.arquivo === a.arquivo)!, { status: 'fazendo', sessao: a.sessao }),
      documentos: (a) => (a.projeto === 'alfa' ? (estado as any).documentos : []),
      iniciar_documento: (a) => { recebidos.set(++proximo, a); return proximo; },
      pedaco_documento: (a) => { if (recebidos.get(a.id)!.nome === 'ruim.bin') throw { mensagem: 'Disco cheio.' }; return null; },
      concluir_documento: (a) => { const { nome, tamanho } = recebidos.get(a.id)!; (estado as any).documentos.push(documento(nome, 'outro', tamanho, 0)); return nome; },
      cancelar_documento: () => null,
      renomear_documento: (a) => { (estado as any).documentos.find((d: any) => d.nome === a.nome).nome = a.novo; return a.novo; },
      fixar_documento: (a) => { (estado as any).documentos.find((d: any) => d.nome === a.nome).fixado = a.fixar; return null; },
      excluir_documento: (a) => { (estado as any).documentos = (estado as any).documentos.filter((d: any) => d.nome !== a.nome); return null; },
      miniatura_documento: (a) => (a.nome.endsWith('.png') ? PONTO : null),
      ver_documento: () => PONTO,
      abrir_documento: () => null,
      pedido_documentos: (a) => `Veja estes arquivos:\n${a.nomes.map((n: string) => `- "/dados/alfa/documentos/${n}"`).join('\n')}`,
      quadros_documento: () => 'Quadros do vídeo, em ordem:\n- "/dados/q1.jpg" (0:01)',
      uso: () => ({ dias: 20, maisUsados: [{ projeto: 'beta', vezes: 12 }, { projeto: 'alfa', vezes: 3 }] }),
      apagar_uso: () => null,
      notas_recentes: () => [{ projeto: 'alfa', arquivo: '0001-ideia.md', titulo: 'Ideia do rodapé', quando: agora }],
      panorama: () => ({ repos: opcoes.semRepos ? [] : estado.repos, orfaos: [], varridoEm: 0 }),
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
      ligar_commits: (a) => {
        const t = estado.tarefas.find((x) => x.arquivo === a.arquivo)!;
        if (t.versao !== a.versao) throw { mensagem: 'mudou', atual: t };
        estado.antes.push(structuredClone(t));
        for (const h of a.hashes) if (!t.commits.some((c) => c.hash === h)) t.commits.push({ hash: h, titulo: estado.commits.find((c) => c.hash === h).titulo, data: null });
        if (a.concluir) t.status = 'feita';
        t.versao += 'L';
        return { item: { ...t }, desfazer: estado.antes.length };
      },
      desligar_commit: (a) => {
        const t = estado.tarefas.find((x) => x.arquivo === a.arquivo)!;
        estado.antes.push(structuredClone(t));
        t.commits = t.commits.filter((c) => c.hash !== a.hash);
        t.versao += 'D';
        return { item: { ...t }, desfazer: estado.antes.length };
      },
      desfazer: (a) => {
        const antes = estado.antes[a.numero - 1];
        estado.tarefas = estado.tarefas.map((t) => (t.arquivo === antes.arquivo ? { ...antes, versao: antes.versao + 'U' } : t));
        return estado.tarefas.find((t) => t.arquivo === antes.arquivo);
      },
      excluir_item: (a) => {
        const t = estado.tarefas.find((x) => x.arquivo === a.arquivo)!;
        estado.tarefas = estado.tarefas.filter((x) => x !== t);
        estado.lixeira.unshift({ chave: `k-${t.arquivo}`, quando: agora - 60, item: t });
      },
      lixeira: () => estado.lixeira,
      recuperar_item: (a) => {
        const e = estado.lixeira.find((x) => x.chave === a.chave);
        estado.lixeira = estado.lixeira.filter((x) => x !== e);
        estado.tarefas = [...estado.tarefas, e.item];
        return e.item;
      },
      copiar_para_ia: () => null,
      ramos: (a) => {
        const r = estado.repos.find((x: any) => x.id === a.projeto) as any;
        const ramo = (nome: string, extra: object) => ({ nome, ultimoCommit: agora - 3600, upstream: null, situacao: '', aFrente: 0, atras: 0, juntada: false, outraPasta: null, ...extra });
        return {
          atual: r.branch, principal: 'main',
          locais: [ramo('main', { upstream: 'origin/main', juntada: true }), ramo('login', { aFrente: 2, atras: 1 })],
          remotas: [{ nome: 'origin/pagamento', ultimoCommit: agora - 7200 }],
          guardados: [{ hash: 'f'.repeat(40), quando: agora - 60, titulo: 'On main: meio caminho' }],
          etiquetas: [{ nome: 'v1', hash: '1111111' }],
          operacao: (estado as any).operacao ?? null, desfazer: (estado as any).desfazer ?? null,
        };
      },
      previa_merge: () => ({ commits: [{ hash: '2'.repeat(40), titulo: 'Corrige o login', autor: 'Beto', enviado: false, juncao: false }], arquivos: ['src/login.ts'], conflitos: ['src/login.ts'] }),
      previa_rebase: (a) => ({
        commits: [['4', 'quatro'], ['3', 'três']].map(([h, titulo]) => ({ hash: h.repeat(40), titulo, autor: 'Ana', enviado: a.base === 'origin/pagamento', juncao: false })),
        arquivos: [], conflitos: null,
      }),
      operar_ramos: () => 'Pronto.',
      pedido_conflitos: () => 'Resolva os conflitos',
      historico_arquivo: () => [{ hash: '1'.repeat(40), data: 1_700_000_000, autor: 'Ana', titulo: 'Primeira versão' }],
      abrir_arquivo: () => null,
      alteracoes: () => ({ branch: 'main', impedimento: (estado as any).impedimento ?? null, arquivos: (estado as any).mudancas }),
      diff_alteracao: (a) => ({
        binario: false, totalLinhas: 1, cortado: false,
        blocos: [{ cabecalho: '@@ -0,0 +1 @@', linhas: [{ tipo: '+', antes: null, depois: 1, texto: `linha de ${a.caminho}` }] }],
      }),
      commitar: (a) => {
        (estado as any).mudancas = (estado as any).mudancas.filter((m: any) => !a.caminhos.includes(m.caminho));
        const hash = '9'.repeat(40);
        estado.commits.unshift(commit(9, a.mensagem, [4], 0));
        Object.assign(estado.repos[0], { semPush: 3, alteracoes: (estado as any).mudancas.length });
        return hash;
      },
      planejar_push: () => ({ branch: 'main', remoto: 'origin', destino: 'main', commits: 3, criaUpstream: false }),
      push: () => 'enviado',
      conversas: (a) => a.projeto === 'alfa' ? (estado as any).antigas : [],
      retomar_antiga: (a) => ligarTerminal(a, `claude:${a.id}`, true),
      criar_item: (a) => {
        const t = { ...tarefa('0004-nova.md', a.edicao.titulo, null), ...a.edicao };
        estado.tarefas.push(t);
        return { ...t };
      },
      // O commit 1 é anterior à revisão existir: não é cobrado.
      revisoes: () => ({ desde: agora - 8.5 * 3600, lista: estado.revisoes }),
      revisar: (a) => {
        for (const hash of a.hashes) {
          const antes = estado.revisoes.find((r) => r.hash === hash);
          estado.revisoes = estado.revisoes.filter((r) => r.hash !== hash);
          const comentario = a.comentario ?? antes?.comentario ?? '';
          if (a.revisado || comentario) estado.revisoes.push({ hash, titulo: '', data: '2026-12-23', revisado: a.revisado, comentario });
        }
      },
      vinculos_perdidos: () => estado.perdidos,
      religar_commit: (a) => {
        const t = estado.tarefas.find((x) => x.arquivo === a.arquivo)!;
        estado.antes.push(structuredClone(t));
        t.commits = t.commits.map((c) => (c.hash === a.antigo ? { ...c, hash: a.novo } : c));
        t.versao += 'R';
        estado.perdidos = [];
        return { item: { ...t }, desfazer: estado.antes.length };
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
        // Sem a opção, o app não sabe a própria versão e não pergunta nada ao GitHub.
        if (cmd === 'plugin:app|version') return opcoes.versao ?? false;
        if (cmd.startsWith('plugin:')) return false;
        estado.chamadas.push({ cmd, args });
        return structuredClone(comandos[cmd]?.(args));
      },
    };
  }, opcoes);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /^(Visão geral|Overview)$/ })).toBeVisible();
  return erros;
}

const chamadas = (page: Page, cmd: string) =>
  page.evaluate((c) => (window as any).__simulado.estado.chamadas.filter((x: any) => x.cmd === c), cmd);

const abrirTarefas = async (page: Page) => {
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  await page.getByRole('tab', { name: /Tarefas/ }).click();
};

test('totais e filtro por alerta', async ({ page }) => {
  const erros = await abrir(page);
  await expect(page.locator('.totais > div', { hasText: 'Commits' })).toContainText('15');
  await page.getByRole('button', { name: /Sem remoto/ }).click();
  await expect(page.getByText('1 de 2')).toBeVisible();
  await expect(page.getByRole('cell', { name: /repos\/alfa/ })).toHaveCount(0);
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
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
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
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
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

// O Fluent repete o texto dos avisos para leitores de tela: vale só o cartão visível.
const aviso = (page: Page, texto: string) => page.locator('.fui-Toast', { hasText: texto });
const statusDe = (page: Page, arquivo: string) =>
  page.evaluate((a) => (window as any).__simulado.estado.tarefas.find((t: any) => t.arquivo === a).status, arquivo);
const cartao = (page: Page, nome: string) => page.locator('.cartao-tarefa', { hasText: nome });
const linhaCommit = (page: Page, nome: string) => page.getByRole('option', { name: new RegExp(nome) });

test('arrastar a tarefa até o commit conclui, com desfazer e ligar sem concluir', async ({ page }) => {
  const erros = await abrir(page);
  await abrirCommits(page);
  await cartao(page, 'De hoje').dragTo(linhaCommit(page, 'Corrige o login'));
  await expect(aviso(page, 'Tarefa concluída')).toBeVisible();
  expect(await statusDe(page, '0002-hoje.md')).toBe('feita');
  await expect(linhaCommit(page, 'Corrige o login').locator('.selo-tarefa')).toContainText('De hoje');
  await expect(cartao(page, 'De hoje')).toHaveCount(0);
  await expect(page.getByText('1 de 4 commits com tarefa')).toBeVisible();

  await aviso(page, 'Tarefa concluída').getByText('Desfazer').click();
  await expect(aviso(page, 'Tarefa concluída')).toHaveCount(0);
  await expect(cartao(page, 'De hoje')).toBeVisible();
  expect(await statusDe(page, '0002-hoje.md')).toBe('a-fazer');

  await cartao(page, 'De hoje').dragTo(linhaCommit(page, 'Corrige o login'));
  await aviso(page, 'Tarefa concluída').getByText('Ligar sem concluir').click();
  await expect(cartao(page, 'De hoje')).toBeVisible();
  await expect(linhaCommit(page, 'Corrige o login').locator('.selo-tarefa')).toContainText('De hoje');
  expect(await statusDe(page, '0002-hoje.md')).toBe('a-fazer');
  expect(erros).toEqual([]);
});

test('commits: a tarefa abre em uma janela, com tudo da aba Tarefas', async ({ page }) => {
  const erros = await abrir(page);
  await abrirCommits(page);
  await cartao(page, 'Velha').getByRole('button').click();
  const janela = page.getByRole('dialog', { name: 'Tarefa' });
  await expect(janela.getByRole('button', { name: 'Começar sessão com ela' })).toBeVisible();
  await janela.getByLabel('Título').fill('Velha revista');
  await expect(janela.getByRole('button', { name: 'Começar sessão com ela' })).toBeDisabled();

  // Fechar com alterações pergunta; cancelar mantém o que foi escrito.
  await janela.getByRole('button', { name: 'Fechar a janela' }).click();
  await page.getByRole('dialog', { name: 'Descartar alterações?' }).getByRole('button', { name: 'Cancelar' }).click();
  await expect(janela.getByLabel('Título')).toHaveValue('Velha revista');
  await janela.getByRole('button', { name: 'Salvar' }).click();
  await expect(janela).toHaveCount(0);
  await expect(cartao(page, 'Velha revista')).toBeVisible();
  await expect(page.getByRole('listbox', { name: 'Commits' })).toBeVisible();

  // Nova tarefa, com todos os campos.
  await page.getByRole('button', { name: 'Nova', exact: true }).click();
  const nova = page.getByRole('dialog', { name: 'Nova tarefa' });
  await nova.getByLabel('Título').fill('Criada aqui');
  await expect(nova.getByText('Prazo')).toBeVisible();
  await nova.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(nova).toHaveCount(0);
  await expect(cartao(page, 'Criada aqui')).toBeVisible();

  // Botão direito no cartão.
  await cartao(page, 'De hoje').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Marcar como feita' }).click();
  await expect(cartao(page, 'De hoje')).toHaveCount(0);
  expect(await statusDe(page, '0002-hoje.md')).toBe('feita');
  expect(erros).toEqual([]);
});

test('commits: arrastar a tarefa até o terminal só escreve o pedido', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'Sessões', exact: true }).click();
  await page.getByRole('article', { name: 'em segundo plano' }).getByRole('button', { name: 'Abrir' }).click();
  await page.getByRole('button', { name: 'alfa', exact: true }).click();
  await page.getByRole('tab', { name: /Commits/ }).click();
  await expect(page.locator('.area-terminal')).toContainText('sessao falsa pronta');
  await cartao(page, 'Velha').hover();
  await page.mouse.down();
  await page.locator('.area-terminal').hover();
  await page.locator('.area-terminal').hover({ position: { x: 60, y: 60 } });
  await expect(page.getByText('Solte para escrever')).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => (await chamadas(page, 'entregar_tarefa')).length).toBe(1);
  expect(await chamadas(page, 'ligar_commits')).toHaveLength(0);
  await expect(page.locator('.solte')).toHaveCount(0);
  expect(erros).toEqual([]);
});

test('lixeira: excluir pela aba Commits, ver o conteúdo e restaurar', async ({ page }) => {
  const erros = await abrir(page);
  await abrirCommits(page);
  await cartao(page, 'Solta').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Excluir' }).click();
  await page.getByRole('dialog', { name: 'Excluir tarefa?' }).getByRole('button', { name: 'Excluir' }).click();
  await expect(cartao(page, 'Solta')).toHaveCount(0);

  await page.getByRole('button', { name: 'Lixeira' }).click();
  const lixeira = page.getByRole('dialog', { name: 'Lixeira' });
  await expect(lixeira.getByRole('button', { name: /Solta/ })).toBeVisible();
  await expect(lixeira.getByRole('region', { name: 'Conteúdo do item' })).toContainText('texto');
  await lixeira.getByRole('button', { name: 'Restaurar' }).click();
  await expect(lixeira.getByText('Nada na lixeira.')).toBeVisible();
  await lixeira.getByRole('button', { name: 'Fechar a lixeira' }).click();
  await expect(cartao(page, 'Solta')).toBeVisible();

  // Também na aba Tarefas.
  await page.getByRole('tab', { name: /Tarefas/ }).click();
  await page.getByRole('button', { name: 'Lixeira' }).click();
  await expect(lixeira.getByText('Nada na lixeira.')).toBeVisible();
  expect(erros).toEqual([]);
});

test('arrastar vários commits até a tarefa, e abrir o diff pela tarefa', async ({ page }) => {
  const erros = await abrir(page);
  await abrirCommits(page);
  await linhaCommit(page, 'Ajusta o rodapé').click();
  await linhaCommit(page, 'Corrige o login').click({ modifiers: ['Control'] });
  await linhaCommit(page, 'Corrige o login').dragTo(cartao(page, 'Velha'));
  await expect(aviso(page, '“Velha” ligada a 2 commits.')).toBeVisible();
  expect((await chamadas(page, 'ligar_commits'))[0].args.hashes).toEqual(['3'.repeat(40), '2'.repeat(40)]);

  await page.getByRole('switch', { name: 'Mostrar feitas' }).click();
  await cartao(page, 'Velha').getByRole('button').click();
  const grupo = page.getByRole('group', { name: 'Commits desta tarefa' });
  await grupo.getByRole('button', { name: /Corrige o login/ }).click();
  await expect(page.getByRole('heading', { name: 'Corrige o login' })).toBeVisible();
  await expect(page.locator('.diff-linha.mais')).toBeVisible();
  // Desligar mantém a tarefa feita; Ctrl+Z desfaz.
  await page.getByRole('group', { name: 'Tarefas ligadas' }).getByRole('button', { name: 'Velha' }).click();
  await expect(page.getByRole('dialog', { name: 'Velha' })).toContainText('texto');
  await page.getByRole('button', { name: 'Desligar deste commit' }).click();
  await expect(aviso(page, '“Velha” continua feita.')).toBeVisible();
  await page.getByRole('listbox', { name: 'Commits' }).press('Control+z');
  await expect(linhaCommit(page, 'Corrige o login').locator('.selo-tarefa')).toBeVisible();
  expect(erros).toEqual([]);
});

test('pelo teclado: ligar pelo menu, criar tarefa do commit; mudança externa aparece', async ({ page }) => {
  const erros = await abrir(page);
  await abrirCommits(page);
  await page.getByRole('button', { name: 'Ligar tarefa…' }).press('Enter');
  await page.getByRole('menuitem', { name: 'Solta' }).press('Enter');
  await expect(aviso(page, 'Tarefa concluída')).toBeVisible();
  await page.getByRole('button', { name: 'Criar tarefa' }).click();
  await expect(page.getByLabel('Título')).toHaveValue('Rever: Junta a branch do login');
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(cartao(page, 'Rever: Junta')).toBeVisible();
  await page.evaluate(() => (window as any).__simulado.mudarNoDisco('0001-velha.md', { titulo: 'Mudada pela IA', commits: [{ hash: '1111111', titulo: '', data: null }] }));
  await expect(cartao(page, 'Mudada pela IA')).toBeVisible();
  await expect(linhaCommit(page, 'Primeiro commit').locator('.selo-tarefa')).toContainText('Mudada pela IA');
  await page.getByRole('button', { name: 'Sem tarefa' }).click();
  await expect(page.getByRole('option')).toHaveCount(2);
  expect(erros).toEqual([]);
});

test('revisão: da visão geral ao último commit, com comentário guardado', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'Revisar 3 commit(s) de alfa' }).click();
  await expect(page.getByRole('option')).toHaveCount(3);
  await expect(page.getByText('0 de 3 commits revisados')).toBeVisible();

  // R marca e pula para o próximo que falta.
  await page.getByRole('listbox', { name: 'Commits' }).press('r');
  await expect(page.getByRole('heading', { name: 'Ajusta o rodapé' })).toBeVisible();
  await expect(page.getByRole('option')).toHaveCount(2);
  await page.getByRole('button', { name: 'Não revisados' }).click();
  await expect(page.getByText('1 de 3 commits revisados')).toBeVisible();

  // Trocar de commit no meio do comentário não perde o texto.
  await page.getByRole('button', { name: 'Comentar' }).click();
  await page.getByLabel('Comentário da revisão').fill('Falta teste');
  await linhaCommit(page, 'Corrige o login').click();
  await expect(page.getByRole('heading', { name: 'Corrige o login' })).toBeVisible();
  await expect(page.getByLabel('Comentário da revisão')).toHaveCount(0);
  await linhaCommit(page, 'Ajusta o rodapé').click();
  await expect(page.getByLabel('Comentário da revisão')).toHaveValue('Falta teste');
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).last().click();
  await page.getByRole('button', { name: 'Salvar comentário' }).click();
  await expect(page.getByTitle('Editar o comentário')).toHaveText('Falta teste');
  // Comentar não marca como revisado; o comentário vira a descrição da tarefa.
  await expect(page.getByText('1 de 3 commits revisados')).toBeVisible();
  await page.getByRole('button', { name: 'Criar tarefa' }).click();
  await expect(page.getByLabel('Descrição')).toHaveValue('Falta teste');
  // Nada foi mudado: fecha sem perguntar.
  await page.getByRole('button', { name: 'Fechar a janela' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await linhaCommit(page, 'Corrige o login').getByRole('button', { name: 'A revisar' }).click();
  await expect(page.getByText('2 de 3 commits revisados')).toBeVisible();
  expect(erros).toEqual([]);
});

test('diff lado a lado, ampliar e religar depois de um amend', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => {
    const { estado } = (window as any).__simulado;
    estado.tarefas[0].commits = [{ hash: 'abcdef0'.repeat(5), titulo: 'Ajusta o rodapé', data: null }];
    estado.perdidos = [{ arquivo: '0001-velha.md', tarefa: 'Velha', hash: 'abcdef0'.repeat(5), titulo: 'Ajusta o rodapé', sugestao: '3'.repeat(40) }];
  });
  await abrirCommits(page);
  await page.getByRole('tab', { name: 'Lado a lado' }).click();
  await expect(page.locator('.diff-linha.par')).toHaveCount(2);
  const par = page.locator('.diff-linha.par').nth(1);
  await expect(par.locator('.metade').first()).toContainText('<velho>');
  await expect(par.locator('.metade').last()).toContainText('<novo>');
  await page.getByRole('button', { name: 'Ampliar a revisão' }).click();
  await expect(page.getByRole('listbox', { name: 'Commits' })).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox', { name: 'Commits' })).toBeVisible();

  await expect(page.getByText('saiu do histórico')).toBeVisible();
  expect(await chamadas(page, 'religar_commit')).toHaveLength(0);
  await page.getByRole('button', { name: 'Religar' }).click();
  await expect(page.getByText('saiu do histórico')).toHaveCount(0);
  await expect(linhaCommit(page, 'Ajusta o rodapé').locator('.selo-tarefa')).toContainText('Velha');
  expect(erros).toEqual([]);
});

test('um filtro não faz os botões agirem sobre commits escondidos', async ({ page }) => {
  await abrir(page);
  await abrirCommits(page);
  await linhaCommit(page, 'Ajusta o rodapé').click();
  await linhaCommit(page, 'Primeiro commit').click({ modifiers: ['Control'] });
  await linhaCommit(page, 'Corrige o login').click({ modifiers: ['Control'] });
  await expect(page.getByRole('button', { name: 'Marcar 3 como revisados' })).toBeVisible();
  // O commit aberto some da lista, mas os outros dois selecionados continuam nela.
  await page.getByRole('combobox', { name: 'Autor' }).click();
  await page.getByRole('option', { name: 'Ana', exact: true }).click();
  await expect(linhaCommit(page, 'Corrige o login')).toHaveCount(0);
  await page.getByRole('button', { name: 'Marcar como revisado', exact: true }).last().click();
  expect((await chamadas(page, 'revisar'))[0].args.hashes).toEqual(['2'.repeat(40)]);
});

test('cria a ButureGitNotes só depois de confirmar, e desativa', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  const cartao = page.getByRole('region', { name: 'ButureGitNotes' });
  await cartao.getByRole('button', { name: 'Criar ButureGitNotes' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText('nada é enviado');
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  expect(await chamadas(page, 'ativar_notas')).toHaveLength(0);

  await cartao.getByRole('button', { name: 'Criar ButureGitNotes' }).click();
  await dialogo.getByRole('button', { name: 'Criar ButureGitNotes' }).click();
  await expect(cartao).toContainText('3 arquivo(s) das notas ainda não foram enviados');
  await expect(page.getByText('/repos/alfa/ButureGitNotes/')).toBeVisible();

  await cartao.getByRole('button', { name: 'Desativar' }).click();
  await dialogo.getByRole('button', { name: 'Desativar' }).click();
  await expect(cartao.getByRole('button', { name: 'Criar ButureGitNotes' })).toBeVisible();
  expect(erros).toEqual([]);
});

test('enviar notas: público pede liberação, mostra o que vai e o que parece segredo', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  const cartao = page.getByRole('region', { name: 'ButureGitNotes' });
  await cartao.getByRole('button', { name: 'Criar ButureGitNotes' }).click();
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toContainText('é público');
  await dialogo.getByRole('button', { name: 'Criar ButureGitNotes' }).click();

  await cartao.getByRole('button', { name: 'Enviar notas' }).click();
  await expect(dialogo).toContainText('Liberar o envio');
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  expect(await chamadas(page, 'liberar_envio')).toHaveLength(0);
  expect(await chamadas(page, 'enviar_notas')).toHaveLength(0);

  await cartao.getByRole('button', { name: 'Enviar notas' }).click();
  await dialogo.getByRole('button', { name: 'Liberar' }).click();
  const envio = page.getByRole('dialog', { name: 'Enviar as notas?' });
  await expect(envio).toContainText('tarefas/0001-velha.md');
  await expect(envio).toContainText('token do GitHub');
  expect(await chamadas(page, 'enviar_notas')).toHaveLength(0);
  await envio.getByRole('button', { name: 'Enviar mesmo assim' }).click();
  await expect.poll(async () => (await chamadas(page, 'enviar_notas')).length).toBe(1);

  await cartao.getByRole('button', { name: 'Receber notas' }).click();
  await expect(dialogo).toContainText('(apagado)');
  await expect(dialogo.getByRole('button', { name: 'Juntar' })).toBeDisabled();
  await dialogo.getByRole('radio', { name: 'A deste PC' }).check();
  await dialogo.getByRole('button', { name: 'Juntar' }).click();
  await expect(dialogo).toHaveCount(0);
  const [, segunda] = (await chamadas(page, 'receber_notas')) as any[];
  expect(segunda.args.escolhas).toEqual({ 'tarefas/0001-velha.md': 'meu' });
  expect(erros).toEqual([]);
});

test('sessões: abre ao lado da lista, o terminal segue o projeto, fixa e muda de lugar', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'Sessões', exact: true }).click();
  await page.getByRole('article', { name: 'em segundo plano' }).getByRole('button', { name: 'Abrir' }).click();
  const painel = page.getByRole('region', { name: 'Sessões abertas' });
  await expect(painel).toContainText('sessao falsa pronta');
  await expect(page.getByRole('heading', { name: 'Sessões' })).toBeVisible();

  // Abrir de novo leva ao mesmo terminal, com o cursor nele.
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await expect(painel).toHaveCount(0);
  await page.getByRole('button', { name: 'Sessões', exact: true }).click();
  await page.getByRole('article', { name: 'em segundo plano' }).getByRole('button', { name: 'Abrir' }).click();
  await expect(painel.locator('.xterm-helper-textarea')).toBeFocused();
  expect(await chamadas(page, 'abrir_sessao')).toHaveLength(1);

  // No projeto, a tarefa vai para o terminal pelo botão, sem Enter.
  await page.getByRole('button', { name: 'alfa', exact: true }).click();
  await page.getByRole('tab', { name: /Tarefas/ }).click();
  await page.getByRole('button', { name: /Velha/ }).click();
  await page.getByRole('button', { name: 'Enviar para a sessão' }).click();
  await expect.poll(async () => (await chamadas(page, 'entregar_tarefa')).length).toBe(1);
  const escrito = ((await chamadas(page, 'escrever_terminal')) as any[]).map((c) => c.args.dados).join('');
  expect(escrito).toContain('Leia primeiro');
  expect(escrito.startsWith('\x1b[200~') && escrito.endsWith('\x1b[201~')).toBe(true);

  // Arrastando também, com o mouse.
  await page.getByRole('button', { name: /De hoje/ }).hover();
  await page.mouse.down();
  await page.locator('.area-terminal').hover();
  await page.locator('.area-terminal').hover({ position: { x: 60, y: 60 } });
  await expect(page.getByText('Solte para escrever')).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => (await chamadas(page, 'entregar_tarefa')).length).toBe(2);

  // Cada projeto lembra a sua divisão, à direita ou embaixo.
  await page.getByRole('button', { name: 'Ampliar o terminal' }).click();
  await expect(page.getByRole('main')).toBeHidden();
  await page.getByRole('button', { name: 'Voltar à divisão' }).click();
  await page.getByRole('separator', { name: 'Largura do terminal' }).focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('separator', { name: 'Largura do terminal' })).toHaveAttribute('aria-valuenow', '45');
  await page.getByRole('button', { name: 'Terminal embaixo' }).click();
  await page.getByRole('separator', { name: 'Altura do terminal' }).focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('separator', { name: 'Altura do terminal' })).toHaveAttribute('aria-valuenow', '50');
  await page.getByRole('button', { name: 'Terminal à direita' }).click();

  // Sem fixar, o terminal some em outras telas; Ctrl+Tab volta ao projeto com ele.
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await expect(painel).toHaveCount(0);
  await page.keyboard.press('Control+Tab');
  await expect(page.getByRole('heading', { name: 'alfa' })).toBeVisible();
  await expect(painel).toContainText('sessao falsa pronta');

  // Fixado, aparece em todas as telas.
  await painel.getByRole('button', { name: 'Fixar este terminal em todas as telas' }).click();
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await expect(painel).toContainText('sessao falsa pronta');

  // Ctrl+P é do programa no terminal; Ctrl+Shift+P abre o "Ir para".
  await painel.locator('.xterm-helper-textarea').focus();
  await page.keyboard.press('Control+p');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+P');
  await expect(page.getByRole('combobox')).toBeVisible();
  await page.keyboard.press('Escape');

  // Ctrl+' esconde e mostra, inclusive de dentro do terminal.
  await painel.locator('.xterm-helper-textarea').focus();
  await page.keyboard.press("Control+'");
  await expect(painel).toHaveCount(0);
  await page.keyboard.press("Control+'");
  await expect(painel).toContainText('sessao falsa pronta');
  await painel.getByRole('button', { name: 'Soltar o terminal' }).click();
  await expect(painel).toHaveCount(0);

  // Fechar uma conexão em segundo plano não pergunta nada.
  await page.getByRole('button', { name: 'alfa', exact: true }).click();
  await painel.getByRole('button', { name: /^Fechar em segundo plano/ }).click();
  await expect(painel).toHaveCount(0);
  expect(await chamadas(page, 'fechar_terminal')).toHaveLength(1);
  expect(erros).toEqual([]);
});

test('lateral: ícone do projeto e ordem pelo botão direito', async ({ page }) => {
  const erros = await abrir(page);
  const lateral = page.getByRole('navigation', { name: 'Principal' });
  await lateral.getByRole('button', { name: /Todos os projetos/ }).click();
  const todos = lateral.getByRole('group', { name: 'Todos os projetos' });
  const pasta = await todos.getByRole('button', { name: 'beta' }).locator('svg').innerHTML();
  await todos.getByRole('button', { name: 'beta' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Organizar' }).click();
  await page.getByRole('menuitem', { name: 'Trocar o ícone…' }).click();
  await page.getByRole('button', { name: 'Foguete' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await todos.getByRole('button', { name: 'beta' }).locator('svg').innerHTML()).not.toBe(pasta);

  const nomes = () => todos.getByRole('button', { name: /^(alfa|beta)$/ }).allTextContents();
  expect(await nomes()).toEqual(['alfa', 'beta']);
  await todos.getByRole('button', { name: 'beta' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Organizar' }).click();
  await expect(page.getByRole('menuitem', { name: 'Mover para baixo' })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Mover para cima' }).click();
  await expect.poll(nomes).toEqual(['beta', 'alfa']);

  // Seções e itens do menu também.
  await lateral.getByText('Grupos', { exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Mover para cima' }).click();
  await expect.poll(async () => {
    const y = async (l: Locator) => (await l.boundingBox())!.y;
    return (await y(lateral.getByText('Grupos', { exact: true }))) < (await y(lateral.getByText('Abertos agora')));
  }).toBe(true);
  await lateral.getByRole('button', { name: 'Tarefas', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Mover para cima' }).click();
  await expect(lateral.locator(':scope > button').first()).toHaveAttribute('title', 'Tarefas');
  expect(erros).toEqual([]);
});

test('o selo da IA tem sempre a mesma largura; as abas do terminal não têm barra por cima', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => {
    const { estado } = (window as any).__simulado;
    estado.painel.sessoes.push({ ...estado.painel.sessoes[0], chave: 'outra', projeto: 'beta' }, { ...estado.painel.sessoes[1], chave: 'mais uma', projeto: 'beta' });
    window.dispatchEvent(new Event('focus'));
  });
  const selos = page.locator('.tabela .selo-ia');
  await expect(selos).toHaveCount(2);
  const larguras = await selos.evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().width)));
  expect(larguras[0]).toBe(larguras[1]);
  expect(larguras[0]).toBeLessThan(60);

  await page.getByRole('navigation', { name: 'Principal' }).getByRole('group', { name: 'Abertos agora' }).getByRole('button', { name: 'alfa' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Abrir terminal' }).click();
  const abas = page.locator('.abas-terminal');
  await expect(abas).toBeVisible();
  expect(await abas.evaluate((e: HTMLElement) => e.offsetHeight - e.clientHeight)).toBe(0);
  expect(await abas.evaluate((e) => getComputedStyle(e).scrollbarWidth)).toBe('none');
  // Com muitas abas, a que acabou de abrir fica à vista e o clique funciona.
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Novo terminal neste projeto' }).click();
  await expect(abas.getByRole('tab')).toHaveCount(6);
  await expect(abas.getByRole('tab', { selected: true })).toBeInViewport({ ratio: 0.9 });
  await abas.getByRole('tab').first().click();
  await expect(abas.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
});

test('lateral: filtro, grupos pelo menu e arrastando, favoritos e recentes', async ({ page }) => {
  const erros = await abrir(page);
  const lateral = page.getByRole('navigation', { name: 'Principal' });
  // Quem tem IA aberta aparece primeiro.
  await expect(lateral.getByRole('group', { name: 'Abertos agora' }).getByRole('button', { name: 'alfa' })).toBeVisible();

  await lateral.getByRole('textbox', { name: 'Filtrar projetos' }).fill('bet');
  await expect(lateral.getByRole('button', { name: 'alfa' })).toHaveCount(0);
  await lateral.getByRole('textbox', { name: 'Filtrar projetos' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'beta' })).toBeVisible();
  await expect(lateral.getByRole('group', { name: 'Recentes' }).getByRole('button', { name: 'beta' })).toBeVisible();

  await lateral.getByRole('button', { name: 'Novo grupo' }).click();
  await page.getByRole('textbox', { name: 'Nome do grupo' }).fill('Clientes');
  await page.getByRole('button', { name: 'Salvar' }).click();
  const grupo = lateral.getByRole('group', { name: 'Grupo Clientes' });
  await expect(grupo).toBeVisible();

  // Arrastando um projeto para o grupo.
  await lateral.getByRole('group', { name: 'Recentes' }).getByRole('button', { name: 'beta' }).dragTo(grupo.getByRole('button', { name: /Clientes/ }));
  await expect(grupo.getByRole('button', { name: 'beta' })).toBeVisible();
  await grupo.getByRole('button', { name: /Clientes/ }).click();
  await expect(grupo.getByRole('button', { name: 'beta' })).toHaveCount(0);

  // Pelo botão direito.
  await lateral.getByRole('group', { name: 'Abertos agora' }).getByRole('button', { name: 'alfa' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Mover para o grupo' }).click();
  await page.getByRole('menuitem', { name: 'Clientes' }).click();
  await grupo.getByRole('button', { name: /Clientes/ }).click();
  await expect(grupo.getByRole('button', { name: 'alfa' })).toBeVisible();

  await grupo.getByRole('button', { name: 'alfa' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Favoritar' }).click();
  await expect(lateral.getByRole('group', { name: 'Favoritos' }).getByRole('button', { name: 'alfa' })).toBeVisible();

  await grupo.getByRole('button', { name: /Clientes/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Excluir o grupo/ }).click();
  await expect(grupo).toHaveCount(0);
  expect(erros).toEqual([]);
});

test('Ctrl+P pula para projeto e tarefa', async ({ page }) => {
  const erros = await abrir(page);
  await page.keyboard.press('Control+p');
  const busca = page.getByRole('combobox');
  await busca.fill('beta');
  await busca.press('Enter');
  await expect(page.getByRole('heading', { name: 'beta' })).toBeVisible();

  await page.keyboard.press('Control+p');
  await busca.fill('velha');
  await expect(page.getByRole('option')).toHaveCount(1);
  await busca.press('Enter');
  await expect(page.getByRole('heading', { name: 'alfa' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Título' })).toHaveValue('Velha');
  expect(erros).toEqual([]);
});

test('sessões: trazer para cá espera a saída; recentes retoma; aviso de duas janelas', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => {
    const estado = (window as any).__simulado.estado;
    Object.assign(estado.painel.sessoes[1], { sessaoId: 'abc', copias: 2 });
    estado.lateral.conversas = [
      { sessao: 'abc', nome: 'em outro terminal', pasta: '/repos/alfa', projeto: 'alfa', visto: Date.now() },
      { sessao: 'velha', nome: 'Conversa de ontem', pasta: '/repos/alfa', projeto: 'alfa', visto: Date.now() - 86_400_000 },
    ];
  });
  await page.getByRole('button', { name: 'Sessões', exact: true }).click();
  const fora = page.getByRole('article', { name: 'em outro terminal' });
  await expect(fora).toContainText('Aberta em 2 lugares');
  await fora.getByRole('button', { name: 'Trazer para cá' }).click();
  await expect(fora).toContainText('Saia dela no outro terminal');
  expect(await chamadas(page, 'retomar_conversa')).toHaveLength(0);
  await page.evaluate(() => (window as any).__simulado.estado.painel.sessoes.splice(1, 1));
  await expect.poll(async () => (await chamadas(page, 'retomar_conversa')).length).toBe(1);
  await expect(page.getByRole('region', { name: 'Sessões abertas' })).toContainText('sessao falsa pronta');

  await page.getByRole('tab', { name: /Trabalhando/ }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByRole('tab', { name: /Todas/ }).click();
  await page.getByRole('article', { name: 'Conversa de ontem' }).getByRole('button', { name: 'Retomar' }).click();
  await expect.poll(async () => (await chamadas(page, 'retomar_conversa')).length).toBe(2);
  expect(((await chamadas(page, 'retomar_conversa')) as any[]).map((c) => c.args.sessao)).toEqual(['abc', 'velha']);
  expect(erros).toEqual([]);
});

test('reabrir o app volta à tela e oferece o que estava aberto, sem abrir sozinho', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  await page.getByRole('button', { name: 'Terminal', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Sessões abertas' })).toContainText('sessao falsa pronta');
  await page.getByRole('tab', { name: /Tarefas/ }).click();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'alfa' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /Tarefas/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'Sessões abertas' })).toHaveCount(0);
  expect(await chamadas(page, 'abrir_shell')).toHaveLength(0);
  await page.getByRole('button', { name: 'Abrir o terminal' }).click();
  await expect.poll(async () => (await chamadas(page, 'abrir_shell')).length).toBe(1);
  await expect(page.getByRole('button', { name: 'Abrir o terminal' })).toHaveCount(0);
  expect(erros).toEqual([]);
});

test('cabeçalho do projeto: menus e abas que não cabem', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  await page.getByRole('button', { name: 'Abrir em' }).click();
  await page.getByRole('menuitem', { name: 'lazygit' }).click();
  expect(((await chamadas(page, 'abrir')) as any[]).map((c) => c.args.destino)).toEqual(['lazygit']);
  await page.getByRole('button', { name: 'IA', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Retomar a última conversa' }).click();
  await expect.poll(async () => (await chamadas(page, 'retomar_sessao')).length).toBe(1);

  // Janela estreita: o que não cabe vai para o "⋯".
  await page.setViewportSize({ width: 800, height: 700 });
  await page.getByRole('button', { name: 'Mais abas' }).click();
  await page.getByRole('menuitem', { name: /Branches/ }).click();
  await expect(page.getByRole('tab', { name: /Branches/ })).toHaveAttribute('aria-selected', 'true');
  expect(erros).toEqual([]);
});

test('nova sessão: avisa de sessão já aberta e só encerra depois de perguntar', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  await page.getByRole('button', { name: 'IA', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Nova sessão…' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Nova sessão de IA' });
  await expect(dialogo).toContainText('Já há sessão aberta');
  await expect(dialogo.getByRole('checkbox', { name: /worktree separado/ })).toBeChecked();
  await dialogo.getByLabel('Tarefa (opcional)').selectOption('0001-velha.md');
  await expect(dialogo).toContainText('já começa trabalhando');
  await dialogo.getByRole('button', { name: 'Começar' }).click();
  await expect(page.getByRole('region', { name: 'Sessões abertas' })).toContainText('sessao falsa pronta');
  const [nova] = (await chamadas(page, 'nova_sessao')) as any[];
  expect([nova.args.tarefa, nova.args.worktree, nova.args.fundo]).toEqual(['0001-velha.md', true, false]);

  await page.getByRole('button', { name: /^Fechar Claude Code/ }).click();
  await expect(page.getByRole('dialog', { name: 'Encerrar a sessão?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  expect(await chamadas(page, 'fechar_terminal')).toHaveLength(0);
  expect(erros).toEqual([]);
});

test('terminal no app: abre o shell, só recebe tarefa com uma IA rodando e fecha sem perguntar', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  await page.getByRole('button', { name: 'Terminal', exact: true }).click();
  await expect.poll(async () => (await chamadas(page, 'abrir_shell')).length).toBe(1);
  expect(await chamadas(page, 'abrir'), 'o terminal do sistema não abre').toHaveLength(0);
  const painel = page.getByRole('region', { name: 'Sessões abertas' });
  await expect(painel).toContainText('sessao falsa pronta');

  // Sem IA rodando, o pedido viraria um comando do shell: nada é escrito.
  await page.getByRole('tab', { name: /Tarefas/ }).click();
  await page.getByRole('button', { name: /Velha/ }).click();
  await page.getByRole('button', { name: 'Enviar para a sessão' }).click();
  await expect(page.getByText('Abra uma IA neste terminal antes').first()).toBeVisible();
  expect(await chamadas(page, 'escrever_terminal')).toHaveLength(0);
  expect(await chamadas(page, 'entregar_tarefa')).toHaveLength(0);

  await painel.getByRole('button', { name: 'Fechar Terminal · alfa' }).click();
  await expect(painel).toHaveCount(0);
  expect(await chamadas(page, 'fechar_terminal')).toHaveLength(1);
  expect(erros).toEqual([]);
});

test('mascote: foca com IA trabalhando, volta a ficar de boas, dorme e acorda', async ({ page }) => {
  await page.clock.install();
  const erros = await abrir(page);
  const mascote = page.getByRole('button', { name: /^Mascote:/ });
  await expect(mascote).toHaveAccessibleName('Mascote: codando');
  await page.evaluate(() => (window as any).__simulado.estado.painel.sessoes.splice(0, 2));
  await page.clock.fastForward(4000);
  await expect(mascote).toHaveAccessibleName('Mascote: de boas');
  await mascote.click();
  await expect(mascote).not.toHaveAccessibleName('Mascote: de boas');

  await page.clock.fastForward('06:00');
  await expect(mascote).toHaveAccessibleName('Mascote: zzz…');
  await page.mouse.move(300, 300);
  await expect(mascote).toHaveAccessibleName('Mascote: opa!');
  expect(erros).toEqual([]);
});

test('mascote: coda junto com o mouse sobre o terminal ou digitando nele, e para ao sair', async ({ page }) => {
  await page.clock.install();
  const erros = await abrir(page);
  await page.evaluate(() => (window as any).__simulado.estado.painel.sessoes.splice(0, 2));
  await page.clock.fastForward(4000);
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  await page.getByRole('button', { name: 'Terminal', exact: true }).click();
  const area = page.locator('.area-terminal');
  await expect(area).toContainText('sessao falsa pronta');
  const quadro = page.getByRole('group', { name: 'Quadro do mascote' });
  const mascote = quadro.getByRole('button', { name: /^Mascote:/ });
  const fora = () => page.getByRole('heading', { name: 'alfa' }).first().hover();

  await fora();
  await page.clock.fastForward(4000);
  await expect(mascote).not.toHaveAccessibleName('Mascote: codando');
  await area.hover();
  await page.clock.fastForward(4000);
  await expect(mascote).toHaveAccessibleName('Mascote: codando');
  await expect(quadro).toContainText('codando em alfa');
  await expect(quadro.locator('canvas')).toHaveAttribute('data-estado', 'codando');
  await fora();
  await expect(mascote).not.toHaveAccessibleName('Mascote: codando');

  // Digitando, com o mouse em outro lugar.
  await area.locator('textarea').focus();
  await page.keyboard.type('oi');
  await expect(mascote).toHaveAccessibleName('Mascote: codando');
  await page.clock.fastForward(4000);
  await expect(mascote).not.toHaveAccessibleName('Mascote: codando');

  // Esconder o terminal com o mouse em cima também conta como sair.
  await area.hover();
  await expect(mascote).toHaveAccessibleName('Mascote: codando');
  await page.keyboard.press("Control+'");
  await page.clock.fastForward(4000);
  await expect(mascote).not.toHaveAccessibleName('Mascote: codando');
  expect(erros).toEqual([]);
});

test('mascote: IA esperando vira alerta, e o clique leva a ela', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => Object.assign((window as any).__simulado.estado.painel.sessoes[0], { situacao: 'esperando' }));
  const mascote = page.getByRole('button', { name: 'Mascote: te esperando' });
  await mascote.click();
  await expect(page.getByRole('region', { name: 'Sessões abertas' })).toContainText('sessao falsa pronta');
  expect(erros).toEqual([]);
});

test('mascote: reage a tarefa, commit, favorito, recente, aba e erro', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => (window as any).__simulado.estado.painel.sessoes.splice(0, 2));
  const mascote = page.getByRole('button', { name: /^Mascote:/ });
  const vira = (frase: string) => expect(mascote).toHaveAccessibleName(`Mascote: ${frase}`, { timeout: 8000 });
  const mudar = (parte: object) =>
    page.evaluate((p) => {
      Object.assign((window as any).__simulado.estado.repos[0], p);
      (window as any).__simulado.mudarNoDisco('0001-velha.md', {});
    }, parte);
  await vira('de boas');

  await mudar({ tarefasTotal: 4, tarefasAbertas: 4 });
  await vira('bora!');
  await mudar({ tarefasAbertas: 3 });
  await vira('mandou bem!');
  await vira('de boas');
  await mudar({ commits: 11 });
  await vira('commitou!');
  await vira('de boas');

  const lateral = page.getByRole('navigation', { name: 'Principal' });
  await lateral.getByRole('button', { name: /Todos os projetos/ }).click();
  const todos = lateral.getByRole('group', { name: 'Todos os projetos' });
  await todos.getByRole('button', { name: 'alfa' }).click();
  await page.getByRole('tab', { name: /Notas/ }).click();
  await expect(mascote).not.toHaveAccessibleName('Mascote: de boas');
  await todos.getByRole('button', { name: 'beta' }).click();
  await todos.getByRole('button', { name: 'alfa' }).click();
  await vira('lembro desse');

  await mudar({ favorito: true });
  await vira('de boas');
  await todos.getByRole('button', { name: 'beta' }).click();
  await todos.getByRole('button', { name: 'alfa' }).click();
  await vira('esse é dos bons');
  expect(erros).toEqual([]);
});

test('mascote: desligado fica parado; a opção é salva', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'Configurações', exact: true }).click();
  await page.getByRole('radio', { name: 'Desligado' }).check();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect.poll(async () => (await chamadas(page, 'config_salvar')).length).toBe(1);
  expect(((await chamadas(page, 'config_salvar')) as any[])[0].args.config.mascote).toBe('desligado');
  expect(erros).toEqual([]);
});

test('mascote: o quadro mostra o que ele faz, fecha para só o rosto e continua fechado', async ({ page }) => {
  const erros = await abrir(page);
  const quadro = page.getByRole('group', { name: 'Quadro do mascote' });
  await expect(quadro.locator('canvas')).toHaveAttribute('data-estado', 'codando');
  await expect(quadro).toContainText('codando em alfa');

  await quadro.hover();
  await quadro.getByRole('button', { name: 'Fechar o quadro do mascote' }).click();
  await expect(quadro).toHaveCount(0);
  const rosto = page.getByRole('button', { name: /^Mascote:/ }).locator('canvas');
  await expect(rosto).toHaveAttribute('width', '48');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Abrir o quadro do mascote' })).toBeVisible();
  await expect(quadro).toHaveCount(0);
  await page.getByRole('button', { name: 'Abrir o quadro do mascote' }).click();
  await expect(quadro.locator('canvas')).toHaveAttribute('width', '128');
  expect(erros).toEqual([]);
});

test('mascote: com o menu recolhido vira uma caixa que se arrasta, sem contar como clique', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => (window as any).__simulado.estado.painel.sessoes.splice(0, 2));
  const mascote = page.getByRole('button', { name: /^Mascote:/ });
  await expect(mascote).toHaveAccessibleName('Mascote: de boas');
  await page.getByRole('button', { name: 'Recolher ou expandir o menu' }).click();
  const quadro = page.getByRole('group', { name: 'Quadro do mascote' });
  const antes = (await quadro.boundingBox())!;

  const meio = (await mascote.boundingBox())!;
  await page.mouse.move(meio.x + 60, meio.y + 60);
  await page.mouse.down();
  await page.mouse.move(meio.x + 360, meio.y - 140, { steps: 8 });
  await page.mouse.up();
  const depois = (await quadro.boundingBox())!;
  expect(Math.round(depois.x - antes.x)).toBe(300);
  expect(Math.round(antes.y - depois.y)).toBe(200);
  await expect(mascote).toHaveAccessibleName('Mascote: de boas');

  await mascote.click();
  await expect(mascote).toHaveAccessibleName('Mascote: ai!');
  await mascote.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Dançar' }).click();
  await expect(mascote).toHaveAccessibleName('Mascote: solta o som');
  await expect(quadro.locator('canvas')).toHaveAttribute('data-estado', 'dancando');

  await quadro.hover();
  await quadro.getByRole('button', { name: 'Fechar o quadro do mascote' }).click();
  await expect(quadro).toHaveCount(0);
  await expect(mascote.locator('canvas')).toHaveAttribute('width', '48');
  expect(erros).toEqual([]);
});

test('resumo: informações recolhem e continuam recolhidas; conversas antigas retomam', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'alfa', exact: true }).first().click();
  const conversas = page.locator('.conversas');
  await expect(conversas.getByRole('listitem')).toHaveCount(10);
  await expect(conversas.getByText('Corrigir o login')).toBeVisible();
  await expect(conversas.getByText(/Antigravity CLI · .* · src/)).toBeVisible();
  await conversas.getByRole('button', { name: 'Mostrar todas (12)' }).click();
  await expect(conversas.getByRole('listitem')).toHaveCount(12);
  await conversas.getByRole('searchbox', { name: 'Procurar conversa' }).fill('login');
  await expect(conversas.getByRole('listitem')).toHaveCount(1);

  const info = page.getByRole('button', { name: 'Informações do repositório' });
  await expect(page.getByText('/repos/alfa', { exact: true })).toBeVisible();
  await info.click();
  await expect(page.getByText('/repos/alfa', { exact: true })).toBeHidden();
  await page.getByRole('tab', { name: /^Tarefas/ }).click();
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await expect(info).toHaveAttribute('aria-expanded', 'false');

  await page.getByRole('button', { name: 'Retomar Corrigir o login' }).click();
  await expect.poll(async () => (await chamadas(page, 'retomar_antiga')).length).toBe(1);
  expect((await chamadas(page, 'retomar_antiga'))[0].args).toMatchObject({ projeto: 'alfa', ferramenta: 'claude', id: 'c0' });
  expect(erros).toEqual([]);
});

test('alterações: marcar, commitar ligando a tarefa e fazer push só depois de confirmar', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'alfa', exact: true }).first().click();
  await page.getByRole('tab', { name: /^Alterações/ }).click();
  await expect(page.getByText('linha de docs/novo.md')).toBeVisible();
  const commit = page.getByRole('button', { name: /^(Fazer commit|Commit de)/ });
  await expect(commit).toBeDisabled();
  await page.getByRole('button', { name: /login\.ts/ }).click();
  await expect(page.getByText('linha de src/login.ts')).toBeVisible();

  await page.getByRole('checkbox', { name: 'Incluir src/login.ts' }).check();
  await page.getByRole('textbox', { name: 'Mensagem do commit' }).fill('Ajusta o login');
  await page.getByRole('combobox', { name: 'Ligar a uma tarefa' }).selectOption('0003-solta.md');
  // Trocar de aba não perde o que foi escrito.
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await page.getByRole('tab', { name: /^Alterações/ }).click();
  await expect(page.getByRole('textbox', { name: 'Mensagem do commit' })).toHaveValue('Ajusta o login');
  expect(await chamadas(page, 'commitar')).toEqual([]);

  await commit.click();
  await expect(page.getByText(/Commit 9999999 feito e tarefa “Solta” concluída/).last()).toBeVisible();
  expect((await chamadas(page, 'commitar'))[0].args).toMatchObject({ caminhos: ['src/login.ts'], mensagem: 'Ajusta o login' });
  expect((await chamadas(page, 'ligar_commits'))[0].args).toMatchObject({ arquivo: '0003-solta.md', concluir: true });
  await expect(page.getByRole('checkbox', { name: 'Incluir src/login.ts' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Fazer push (3)' }).click();
  expect(await chamadas(page, 'push')).toEqual([]);
  await page.getByRole('dialog').getByRole('button', { name: 'Push', exact: true }).click();
  await expect.poll(async () => (await chamadas(page, 'push')).length).toBe(1);
  expect(erros).toEqual([]);
});

test('alterações: operação pela metade impede o commit', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => ((window as any).__simulado.estado.impedimento = 'Há um merge pela metade.'));
  await page.getByRole('button', { name: 'alfa', exact: true }).first().click();
  await page.getByRole('tab', { name: /^Alterações/ }).click();
  await page.getByRole('checkbox', { name: 'Incluir src/login.ts' }).check();
  await page.getByRole('textbox', { name: 'Mensagem do commit' }).fill('x');
  await expect(page.getByText('Há um merge pela metade.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Fazer commit|Commit de)/ })).toBeDisabled();
});

const menuDoMascote = async (page: Page, opcao: string) => {
  await page.getByRole('button', { name: /^Mascote:/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: opcao }).click();
};
const balao = (page: Page) => page.locator('.balao-mascote');
const tour = (page: Page) => page.getByRole('dialog', { name: 'Tour guiado' });
/** O que o tour e o menu podem chamar: só leitura, e a visita ao trocar de projeto. */
const SO_LEITURA = /^(plugin:.*|config_ler|panorama|lateral|mudar_lateral|painel_sessoes|itens|todas_tarefas|buscar|historico|commit|diff|revisoes|vinculos_perdidos|alteracoes|diff_alteracao|historico_arquivo|ramos|previa_merge|previa_rebase|pedido_conflitos|conversas|github|uso|notas_recentes|terminais_ocupados|destino_das_notas|ler_anexo|tocar_som|falar_som|dancar_som|definir_idioma)$/;

async function nadaGravado(page: Page) {
  const feitas = await page.evaluate(() => (window as any).__simulado.estado.chamadas as { cmd: string; args: any }[]);
  expect(feitas.map((c) => c.cmd).filter((c) => !SO_LEITURA.test(c))).toEqual([]);
  expect(feitas.filter((c) => c.cmd === 'mudar_lateral' && c.args.acao.acao !== 'visitar')).toEqual([]);
}

test('guia: o menu do mascote responde com os dados e leva até eles', async ({ page }) => {
  const erros = await abrir(page);
  await menuDoMascote(page, 'Meus repos mais usados');
  await expect(balao(page).getByRole('listitem')).toHaveText(['beta12×', 'alfa3×']);
  await balao(page).getByRole('button', { name: /beta/ }).click();
  await expect(page.getByRole('heading', { name: 'beta' })).toBeVisible();
  await expect(balao(page)).toHaveCount(0);

  await menuDoMascote(page, 'O que está pendente');
  await expect(balao(page)).toContainText('atrasada · alfa');
  await expect(balao(page)).toContainText('2 sem push');
  await page.keyboard.press('Escape');
  await expect(balao(page)).toHaveCount(0);

  await menuDoMascote(page, 'Minhas anotações');
  await balao(page).getByRole('button', { name: /Ideia do rodapé/ }).click();
  await expect(page.getByRole('tab', { name: /Notas/ })).toHaveAttribute('aria-selected', 'true');
  await nadaGravado(page);
  expect(erros).toEqual([]);
});

for (const [nome, largura, recolher] of [['larga', 1280, false], ['estreita, menu recolhido', 900, true]] as const) {
  test(`guia: o tour aponta cada parte sem cobrir nem gravar (janela ${nome})`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: largura > 1000 ? 800 : 600 });
    const erros = await abrir(page);
    await page.getByRole('cell', { name: /repos\/beta/ }).waitFor();
    if (recolher) await page.getByRole('button', { name: 'Recolher ou expandir o menu' }).click();
    await menuDoMascote(page, 'Fazer o tour');
    const alvos = [null, 'visao', 'lateral', 'abas', 'aba-alteracoes', 'aba-commits', 'sessoes', null];
    for (const [i, alvo] of alvos.entries()) {
      await expect(tour(page)).toContainText(`${i + 1} de ${alvos.length}`);
      const destaque = tour(page).locator('.destaque');
      if (!alvo) await expect(destaque).toHaveCount(0);
      // Em janela estreita, uma aba que não cabe vai para o "⋯": ele aponta as abas.
      else await expect(destaque).toHaveAttribute('data-alvo', recolher && alvo.startsWith('aba-') ? /^(abas|aba-)/ : alvo);
      await page.waitForTimeout(500);
      const guia = (await tour(page).locator('.guia').boundingBox())!;
      expect(guia.x >= 0 && guia.y >= 0 && guia.x + guia.width <= largura + 1, `passo ${i + 1} dentro da janela`).toBe(true);
      if (alvo && alvo !== 'lateral') {
        const a = (await destaque.boundingBox())!;
        const cobre = guia.x < a.x + a.width && a.x < guia.x + guia.width && guia.y < a.y + a.height && a.y < guia.y + guia.height;
        expect(cobre, `passo ${i + 1} não cobre o alvo`).toBe(false);
      }
      await tour(page).getByRole('button', { name: /Próximo|Concluir/ }).click();
    }
    await expect(tour(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
    await nadaGravado(page);
    expect(erros).toEqual([]);
  });
}

test('guia: o tour anda só com o teclado, ignora atalhos do app e sem repositórios aponta as configurações', async ({ page }) => {
  const erros = await abrir(page, { semRepos: true });
  await menuDoMascote(page, 'Fazer o tour');
  await expect(tour(page)).toContainText('1 de 5');
  await expect(tour(page).getByRole('button', { name: 'Próximo' })).toBeFocused();
  await page.keyboard.press('Control+p');
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(tour(page).locator('.destaque')).toHaveAttribute('data-alvo', 'config');
  await page.keyboard.press('ArrowLeft');
  await expect(tour(page)).toContainText('3 de 5');
  await page.keyboard.press('Escape');
  await expect(tour(page)).toHaveCount(0);
  expect(erros).toEqual([]);
});

test('guia: explicar esta tela e o convite, que só aparece uma vez', async ({ page }) => {
  const erros = await abrir(page, { convite: true });
  await expect(balao(page)).toContainText('Quer que eu te mostre a casa?');
  await balao(page).getByRole('button', { name: 'Agora não' }).click();
  await expect(balao(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  await expect(balao(page)).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Principal' }).getByRole('button', { name: 'Tarefas', exact: true }).click();
  await menuDoMascote(page, 'Explicar esta tela');
  await expect(tour(page)).toContainText('1 de 2');
  await expect(tour(page).locator('.destaque')).toHaveAttribute('data-alvo', 'pagina');
  await tour(page).getByRole('button', { name: 'Pular' }).click();
  await expect(tour(page)).toHaveCount(0);
  expect(erros).toEqual([]);
});

test('guia: F1 abre a ajuda, a busca filtra as tirinhas e "Me mostra" leva ao lugar', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('heading', { name: 'Visão geral' }).waitFor();
  await page.keyboard.press('F1');
  await expect(page.getByRole('heading', { name: 'Ajuda' })).toBeVisible();
  await expect(page.locator('.tirinha')).toHaveCount(5);
  await page.getByRole('searchbox', { name: 'Procurar na ajuda' }).fill('lixeira');
  await expect(page.locator('.tirinha')).toHaveCount(1);
  await page.getByRole('button', { name: 'Me mostra' }).click();
  await expect(tour(page).locator('.destaque')).toHaveAttribute('data-alvo', 'aba-tarefas');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Ajuda' })).toBeVisible();
  expect(erros).toEqual([]);
});

test('sessões: fixa projetos, abre com um clique e avisa quando já há sessão', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'Sessões', exact: true }).click();

  // Sem nada fixado, sugere os mais usados.
  const sugeridos = page.getByRole('region', { name: 'Projetos mais usados' });
  await expect(sugeridos.getByRole('group', { name: 'Projeto beta' })).toBeVisible();
  await sugeridos.getByRole('button', { name: 'Fixar beta' }).click();
  const fixados = page.getByRole('region', { name: 'Projetos fixados' });
  await expect(fixados.getByRole('group')).toHaveCount(1);
  await fixados.getByRole('button', { name: 'Fixar projeto' }).click();
  await page.getByRole('menuitem', { name: 'alfa' }).click();
  await expect(fixados.getByRole('group')).toHaveCount(2);
  await fixados.getByRole('button', { name: 'Organizar alfa' }).click();
  await page.getByRole('menuitem', { name: 'Mover para a esquerda' }).click();
  await expect(fixados.getByRole('group').first()).toHaveAccessibleName('Projeto alfa');
  // Arrastando também.
  await fixados.getByRole('group', { name: 'Projeto beta' }).dragTo(fixados.getByRole('group', { name: 'Projeto alfa' }));
  await expect(fixados.getByRole('group').first()).toHaveAccessibleName('Projeto beta');

  // Onde já há sessão, passa pela janela com o aviso e nada é aberto sozinho.
  await fixados.getByRole('button', { name: 'Nova sessão em alfa' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Nova sessão de IA' });
  await expect(dialogo).toContainText('Já há sessão aberta');
  await dialogo.getByRole('button', { name: 'Cancelar' }).click();
  expect(await chamadas(page, 'nova_sessao')).toHaveLength(0);

  // Sem sessão, um clique abre, sem worktree nem segundo plano.
  await fixados.getByRole('button', { name: 'Nova sessão em beta' }).click();
  await expect.poll(async () => (await chamadas(page, 'nova_sessao')).length).toBe(1);
  const [nova] = (await chamadas(page, 'nova_sessao')) as any[];
  expect([nova.args.projeto, nova.args.ferramenta, nova.args.tarefa, nova.args.worktree, nova.args.fundo]).toEqual(['beta', 'claude', null, false, false]);
  await expect(page.getByRole('region', { name: 'Sessões abertas' })).toContainText('sessao falsa pronta');
  // O segundo clique já vê o terminal aberto e não abre outra por conta própria.
  await fixados.getByRole('button', { name: 'Nova sessão em beta' }).click();
  await expect(dialogo).toBeVisible();
  expect(await chamadas(page, 'nova_sessao')).toHaveLength(1);
  expect(erros).toEqual([]);
});

test('sessões: busca, filtros, conversa fixada e mostrar mais', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => {
    const estado = (window as any).__simulado.estado;
    estado.lateral.conversas = Array.from({ length: 13 }, (_, i) => ({
      sessao: `v${i}`, nome: i === 12 ? 'Trailer do jogo' : `Antiga ${i}`, pasta: i === 12 ? '/repos/beta' : '/repos/alfa',
      projeto: i === 12 ? 'beta' : 'alfa', visto: Date.now() - i * 3_600_000, fixada: false,
    }));
  });
  await page.getByRole('button', { name: 'Sessões', exact: true }).click();
  const recentes = page.getByRole('region', { name: 'Conversas recentes' });
  await expect(recentes.getByRole('article')).toHaveCount(10);
  await recentes.getByRole('button', { name: 'Mostrar mais' }).click();
  await expect(recentes.getByRole('article')).toHaveCount(13);

  await page.getByRole('button', { name: 'Fixar a conversa Trailer do jogo' }).click();
  await expect(recentes.getByRole('article').first()).toHaveAccessibleName('Trailer do jogo');
  await expect(page.getByRole('button', { name: 'Fixar a conversa Trailer do jogo' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('searchbox', { name: 'Buscar nas conversas' }).fill('tráiler');
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'Todas (0)' })).toBeVisible();
  await page.getByRole('button', { name: 'Limpar filtros' }).click();
  await page.getByRole('combobox', { name: 'Filtrar por projeto' }).selectOption('beta');
  await expect(page.getByRole('article')).toHaveCount(1);

  // O filtro continua lá ao voltar para a tela.
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await page.getByRole('button', { name: 'Sessões', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Filtrar por projeto' })).toHaveValue('beta');
  expect(erros).toEqual([]);
});

const abrirDocumentos = async (page: Page) => {
  await page.getByRole('cell', { name: /repos\/alfa/ }).click();
  const aba = page.getByRole('tab', { name: /Documentos/ });
  if (await aba.isVisible()) await aba.click();
  else {
    await page.getByRole('button', { name: 'Mais abas' }).click();
    await page.getByRole('menuitem', { name: /Documentos/ }).click();
  }
  await expect(page.getByRole('article', { name: 'contrato.pdf' })).toBeVisible();
};
const escrito = async (page: Page) => ((await chamadas(page, 'escrever_terminal')) as any[]).map((c) => c.args.dados).join('');

test('documentos: busca, tipo, ordem, ver, fixar, renomear e excluir', async ({ page }) => {
  const erros = await abrir(page);
  await abrirDocumentos(page);
  const cartoes = page.getByRole('article');
  await expect(cartoes).toHaveCount(3);
  await expect(page.getByText('3 arquivos · 3,2 GB')).toBeVisible();
  await expect(cartoes.first().locator('img')).toBeVisible();

  await page.getByRole('combobox', { name: 'Ordenar' }).selectOption('tamanho');
  await expect(cartoes.first()).toHaveAccessibleName('demonstração.mp4');
  await page.getByRole('searchbox', { name: 'Buscar documentos' }).fill('demonstracao');
  await expect(cartoes).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Buscar documentos' }).fill('');
  await page.getByRole('combobox', { name: 'Filtrar por tipo' }).selectOption('imagem');
  await expect(cartoes).toHaveCount(1);
  await page.getByRole('button', { name: 'Abrir tela do bug.png' }).click();
  await expect(page.getByRole('dialog', { name: 'tela do bug.png' }).locator('img')).toBeVisible();
  await page.getByRole('button', { name: 'Fechar a imagem' }).click();
  expect(await chamadas(page, 'abrir_documento'), 'imagem abre dentro do app').toHaveLength(0);
  await page.getByRole('combobox', { name: 'Filtrar por tipo' }).selectOption('');
  await page.getByRole('button', { name: 'Abrir contrato.pdf' }).click();
  await expect.poll(async () => (await chamadas(page, 'abrir_documento')).length).toBe(1);

  await page.getByRole('article', { name: 'contrato.pdf' }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Fixar no topo' }).click();
  await expect(cartoes.first()).toHaveAccessibleName('contrato.pdf');
  await page.getByRole('button', { name: 'Mais ações para contrato.pdf' }).click();
  await page.getByRole('menuitem', { name: 'Renomear…' }).click();
  await page.getByLabel('Nome do arquivo').fill('contrato assinado.pdf');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('article', { name: 'contrato assinado.pdf' })).toBeVisible();

  await page.getByRole('checkbox', { name: 'Marcar tela do bug.png' }).check();
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();
  const pergunta = page.getByRole('dialog', { name: 'Excluir o arquivo?' });
  await expect(pergunta).toContainText('lixeira do sistema');
  expect(await chamadas(page, 'excluir_documento')).toHaveLength(0);
  await pergunta.getByRole('button', { name: 'Excluir' }).click();
  await expect(cartoes).toHaveCount(2);
  expect(erros).toEqual([]);
});

test('documentos: arrastar de fora guarda em pedaços, e um erro não para os outros', async ({ page }) => {
  await abrir(page);
  await abrirDocumentos(page);
  const dados = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array(10)], 'ruim.bin'));
    d.items.add(new File([new Uint8Array(9 * 1024 * 1024)], 'grande.zip'));
    return d;
  });
  const area = page.locator('.documentos');
  await area.dispatchEvent('dragover', { dataTransfer: dados });
  await expect(page.getByText('Solte para guardar em Documentos')).toBeVisible();
  await area.dispatchEvent('drop', { dataTransfer: dados });
  await expect(page.getByRole('article', { name: 'grande.zip' })).toBeVisible();
  // 9 MB em pedaços de 4 MB, mais o que falhou.
  expect(await chamadas(page, 'pedaco_documento')).toHaveLength(4);
  const copias = page.getByRole('group', { name: 'Cópias em andamento' });
  await expect(copias).toContainText('Disco cheio.');
  await copias.getByRole('button', { name: 'Fechar o aviso de ruim.bin' }).click();
  await expect(copias).toHaveCount(0);
});

test('documentos: manda para a IA sem apertar Enter, por botão, arrastando e em quadros', async ({ page }) => {
  const erros = await abrir(page);
  await abrirDocumentos(page);
  await page.getByRole('checkbox', { name: 'Marcar contrato.pdf' }).check();
  await page.getByRole('button', { name: 'Mandar para a IA (1)' }).click();
  await expect(page.getByRole('dialog', { name: 'Abrir uma sessão?' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  expect(await chamadas(page, 'pedido_documentos')).toHaveLength(0);

  // Num terminal sem IA nada é escrito: viraria comando.
  await page.getByRole('button', { name: 'Terminal', exact: true }).click();
  await expect(page.locator('.area-terminal')).toContainText('sessao falsa pronta');
  await page.getByRole('button', { name: 'Mandar para a IA (1)' }).click();
  await expect(page.getByText('Abra uma IA neste terminal antes').first()).toBeVisible();
  expect(await escrito(page)).toBe('');

  await page.evaluate(() => Object.assign((window as any).__simulado.estado.painel.sessoes[0], { terminal: 7 }));
  await page.getByRole('button', { name: 'Mandar para a IA (1)' }).click();
  await expect.poll(() => escrito(page)).toContain('documentos/contrato.pdf');
  const texto = await escrito(page);
  expect(texto.startsWith('\x1b[200~') && texto.endsWith('\x1b[201~')).toBe(true);

  await page.getByRole('button', { name: 'Abrir tela do bug.png' }).hover();
  await page.mouse.down();
  await page.locator('.area-terminal').hover();
  await page.locator('.area-terminal').hover({ position: { x: 60, y: 60 } });
  await expect(page.getByText('Solte para escrever o caminho de "tela do bug.png"')).toBeVisible();
  await expect(page.getByText('Solte para guardar')).toHaveCount(0);
  await page.mouse.up();
  await expect.poll(() => escrito(page)).toContain('documentos/tela do bug.png');

  await page.getByRole('button', { name: 'Mais ações para demonstração.mp4' }).click();
  await page.getByRole('menuitem', { name: 'Mandar quadros do vídeo' }).click();
  await page.getByRole('menuitem', { name: '8 imagens' }).click();
  await expect.poll(() => escrito(page)).toContain('/dados/q1.jpg');
  expect(((await chamadas(page, 'quadros_documento')) as any[])[0].args).toMatchObject({ nome: 'demonstração.mp4', quantos: 8 });
  expect(erros).toEqual([]);
});

test('lateral: Favoritos recolhe, mostra quantos são e continua recolhido ao reabrir', async ({ page }) => {
  const erros = await abrir(page);
  const lateral = page.getByRole('navigation', { name: 'Principal' });
  const favoritar = async () => {
    await page.evaluate(() => { (window as any).__simulado.estado.repos[0].favorito = true; });
    await page.getByRole('button', { name: 'Atualizar', exact: true }).first().click();
  };
  await favoritar();
  const favoritos = lateral.getByRole('group', { name: 'Favoritos' });
  await expect(favoritos.getByRole('button')).toHaveCount(2);
  const titulo = favoritos.getByRole('button', { name: /^Favoritos/ });
  await titulo.click();
  await expect(titulo).toHaveAttribute('aria-expanded', 'false');
  await expect(titulo).toContainText('1');
  await expect(favoritos.getByRole('button')).toHaveCount(1);
  await page.reload();
  await favoritar();
  await expect(titulo).toHaveAttribute('aria-expanded', 'false');
  await titulo.click();
  await expect(favoritos.getByRole('button')).toHaveCount(2);
  expect(erros).toEqual([]);
});

test('escritório: uma baia por projeto, o quadro mostra as tarefas e cada coisa leva ao seu lugar', async ({ page }) => {
  const erros = await abrir(page, { escritorio: true });
  const escritorio = page.getByRole('region', { name: 'Escritório' });
  const alfa = escritorio.getByRole('group', { name: 'Baia de alfa' });
  const beta = escritorio.getByRole('group', { name: 'Baia de beta' });
  await expect(alfa).toContainText('2 sem push');
  await expect(beta).toContainText('4 sem commit');
  await expect(beta).toContainText('Sem remoto');
  await expect(alfa.getByRole('button', { name: 'Alterações de alfa: 0' })).toHaveCount(0);
  await expect(beta.getByRole('button', { name: /Sem push em/ })).toHaveCount(0);

  // O quadro nunca fica vazio: até duas tarefas, ou o último commit.
  const quadro = (nome: string) => page.getByRole('group', { name: `Quadro de ${nome}` });
  await expect(quadro('alfa').getByRole('button', { name: 'De hoje' })).toBeVisible();
  await expect(quadro('alfa').getByRole('button', { name: 'Mais 1 tarefas de alfa' })).toBeVisible();
  await expect(quadro('beta')).toContainText('Último commit');
  await expect(quadro('beta')).toContainText('main');

  // A roupa é pintada e muda de um projeto para outro.
  const roupa = async (andar: Locator) => andar.locator('.lemure-mesa img').first().getAttribute('src');
  await expect.poll(async () => (await roupa(alfa))?.startsWith('data:image/png')).toBe(true);
  await expect.poll(async () => (await roupa(beta))?.startsWith('data:image/png')).toBe(true);
  expect(await roupa(alfa)).not.toBe(await roupa(beta));

  await page.getByRole('button', { name: /Sem remoto/ }).first().click();
  await expect(alfa).toHaveClass(/apagada/);
  await expect(beta).not.toHaveClass(/apagada/);
  await page.getByRole('button', { name: /Sem remoto/ }).first().click();

  await beta.getByRole('button', { name: 'Alterações de beta: 4' }).click();
  await expect(page.getByRole('tab', { name: /Alterações/ })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await quadro('alfa').getByRole('button', { name: 'De hoje' }).click();
  await expect(page.getByRole('tab', { name: /Tarefas/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Título')).toHaveValue('De hoje');
  expect(erros).toEqual([]);
});

test('escritório: o quadro traz o último commit e o clique abre o commit', async ({ page }) => {
  const erros = await abrir(page, { escritorio: true });
  await page.evaluate(() => {
    const e = (window as any).__simulado.estado;
    e.commits.unshift({ hash: 'abc1234def', pais: [], autor: 'Teste', data: Date.now() / 1000 - 120, registrado: 0, titulo: 'Arruma o carrinho', refs: [], semPush: false, coluna: 0, tracos: [] });
    // O papel lê de novo quando o projeto muda.
    e.repos[1].commits = 6;
  });
  await page.getByRole('button', { name: 'Atualizar', exact: true }).first().click();
  const quadro = page.getByRole('group', { name: 'Quadro de beta' });
  // Só lê quando aparece na tela.
  await quadro.scrollIntoViewIfNeeded();
  await quadro.getByRole('button', { name: /Arruma o carrinho/ }).click();
  await expect(page.getByRole('tab', { name: /Commits/ })).toHaveAttribute('aria-selected', 'true');
  expect(erros).toEqual([]);
});

test('escritório: o lêmure segue a IA, parado dorme, e a tabela continua a um clique', async ({ page }) => {
  const erros = await abrir(page, { escritorio: true });
  const mesa = (nome: string) => page.getByRole('group', { name: `Baia de ${nome}` });
  const atualizar = () => page.getByRole('button', { name: 'Atualizar', exact: true }).first().click();
  await page.evaluate(() => {
    const e = (window as any).__simulado.estado;
    e.repos[0].ultimoCommit = 1000;
    for (const s of e.painel.sessoes) s.viva = false;
  });
  await atualizar();
  await expect(mesa('alfa').locator('.lemure-mesa')).toHaveAttribute('data-estado', 'dormindo');
  await expect(mesa('alfa')).toContainText('Parado');
  await expect(mesa('alfa').getByRole('button', { name: /sessão de IA/ })).toHaveCount(0);

  await page.evaluate(() => Object.assign((window as any).__simulado.estado.painel.sessoes[0], { projeto: 'alfa', viva: true, situacao: 'esperando' }));
  await atualizar();
  await expect(mesa('alfa').locator('.lemure-mesa')).toHaveAttribute('data-estado', 'acenando', { timeout: 15_000 });
  await expect(mesa('alfa')).toContainText('IA espera você');
  await expect(mesa('alfa').getByRole('button', { name: 'Abrir a sessão de IA de alfa' })).toBeVisible();

  await page.getByRole('button', { name: 'Tabela', exact: true }).click();
  await expect(page.getByRole('cell', { name: /repos\/alfa/ })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Escritório' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('cell', { name: /repos\/alfa/ })).toBeVisible();
  expect(erros).toEqual([]);
});

/** Faz um comando do lado Rust demorar ou falhar. */
const trocarComando = (page: Page, cmd: string, ms: number, erro: string | null) =>
  page.evaluate(([cmd, ms, erro]) => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const antes = tauri.invoke;
    tauri.invoke = async (c: string, a: unknown) => {
      if (c !== cmd) return antes(c, a);
      await new Promise((ok) => setTimeout(ok, ms as number));
      if (erro) throw { mensagem: erro };
      return antes(c, a);
    };
  }, [cmd, ms, erro] as const);

const atualizarTudo = (page: Page) => page.getByRole('button', { name: 'Atualizar', exact: true }).first().click();

test('cenas: o push leva as caixas, e a falha volta com o motivo', async ({ page }) => {
  await abrir(page);
  await page.getByRole('row', { name: /alfa/ }).first().click();
  const palco = page.locator('.palco');
  const push = async () => {
    await page.getByRole('button', { name: 'Push', exact: true }).click();
    await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Push' }).click();
  };
  await trocarComando(page, 'push', 800, null);
  await push();
  await expect(palco).toContainText('Levando o push de alfa');
  await expect(palco).toContainText('Entregue: alfa está no remoto');
  // A janela com a saída do git continua aberta até a pessoa fechar.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await trocarComando(page, 'push', 0, 'rejeitado pelo remoto');
  await push();
  await expect(palco).toContainText('O push de alfa voltou. rejeitado pelo remoto');
});

test('cenas: tela vazia ganha um lêmure, e desligado fica só o aviso', async ({ page }) => {
  await abrir(page);
  await page.getByRole('button', { name: 'Busca' }).click();
  await page.getByPlaceholder('Repositórios, tarefas e notas').fill('nada disso existe');
  const vazio = page.locator('.cena-vazia');
  await expect(vazio).toHaveText('Nada encontrado.');
  await expect(vazio.locator('img')).toBeVisible();
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByRole('radio', { name: 'Desligado' }).check();
  // O simulado passa a devolver o que foi salvo.
  await page.evaluate(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const antes = tauri.invoke;
    let salva: any = null;
    tauri.invoke = async (c: string, a: any) => {
      if (c === 'config_salvar') salva = a.config;
      const r = await antes(c, a);
      return c === 'config_ler' && salva ? salva : r;
    };
  });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Configurações salvas').first()).toBeVisible();
  await page.getByRole('button', { name: 'Busca' }).click();
  await page.getByPlaceholder('Repositórios, tarefas e notas').fill('nada disso existe');
  await expect(vazio).toHaveText('Nada encontrado.');
  await expect(vazio.locator('img')).toHaveCount(0);
});

test('escritório: a baia comemora o commit e a tarefa feita', async ({ page }) => {
  await abrir(page, { escritorio: true });
  const lemure = (nome: string) => page.getByRole('group', { name: `Baia de ${nome}` }).locator('.lemure-mesa');
  await page.evaluate(() => Object.assign((window as any).__simulado.estado.repos[1], { commits: 11, alteracoes: 0 }));
  await atualizarTudo(page);
  await lemure('beta').scrollIntoViewIfNeeded();
  await expect(lemure('beta')).toHaveAttribute('data-estado', 'guardando');
  await page.evaluate(() => Object.assign((window as any).__simulado.estado.repos[0], { tarefasAbertas: 2, tarefasTotal: 2 }));
  await atualizarTudo(page);
  await expect(page.getByRole('group', { name: 'Baia de alfa' })).toBeVisible();
  await page.evaluate(() => Object.assign((window as any).__simulado.estado.repos[0], { tarefasAbertas: 1 }));
  await atualizarTudo(page);
  await lemure('alfa').scrollIntoViewIfNeeded();
  await expect(lemure('alfa')).toHaveAttribute('data-estado', 'arrancou');
});

test('escritório: a janela segue o relógio e à noite o abajur acende', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T22:00:00'));
  await abrir(page, { escritorio: true });
  const baia = page.getByRole('group', { name: 'Baia de alfa' });
  await expect(baia.locator('.luz')).toHaveCount(1);
  await page.clock.setFixedTime(new Date('2026-12-24T09:00:00'));
  await page.reload();
  await expect(baia).toBeVisible();
  await expect(baia.locator('.luz')).toHaveCount(0);
});

test('sessões: a sala de reunião senta quem está aberto e abre a conversa', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => Object.assign((window as any).__simulado.estado.painel.sessoes[0], { viva: true, situacao: 'esperando', conectavel: true }));
  await page.getByRole('button', { name: 'Sessões' }).first().click();
  const sala = page.getByRole('region', { name: 'Sala de reunião' });
  await sala.getByRole('button', { name: /esperando você/ }).first().click();
  await expect(page.locator('.area-terminal').first()).toBeVisible();
});

test('cenas: marcar um commit como revisado chama o carimbo', async ({ page }) => {
  await abrir(page);
  await page.getByRole('row', { name: /alfa/ }).first().click();
  await page.getByRole('tab', { name: /Commits/ }).click();
  await page.getByRole('button', { name: /^Marcar como revisado/ }).first().click();
  await expect(page.locator('.palco')).toContainText('Revisado!');
});

const sons = async (page: Page) => ((await chamadas(page, 'tocar_som')) as any[]).map((c) => c.args.som);
const esquecerChamadas = (page: Page) => page.evaluate(() => { (window as any).__simulado.estado.chamadas.length = 0; });

test('sons: um por gesto, nenhum ao digitar ou passar o mouse', async ({ page }) => {
  await abrir(page);
  await esquecerChamadas(page);
  await page.getByRole('button', { name: 'Tarefas' }).first().hover();
  await page.getByRole('button', { name: 'Busca' }).click();
  await page.getByPlaceholder('Repositórios, tarefas e notas').fill('alfa');
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByRole('switch', { name: 'Procurar também em pastas ocultas' }).click();
  expect(await sons(page)).toEqual(['aba', 'aba', 'liga']);
  expect(((await chamadas(page, 'tocar_som')) as any[])[0].args.volume).toBe(50);
});

test('sons: o volume se ouve antes de salvar, e desligado o app fica mudo', async ({ page }) => {
  await abrir(page);
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByRole('slider', { name: 'Volume dos sons' }).fill('20');
  await expect.poll(async () => ((await chamadas(page, 'tocar_som')) as any[]).some((c) => c.args.som === 'nova' && c.args.volume === 20)).toBe(true);
  await page.getByRole('button', { name: 'Ouvir' }).click();
  await expect.poll(async () => ((await chamadas(page, 'falar_som')) as any[]).map((c) => c.args.volume)).toEqual([20]);
  await page.getByRole('switch', { name: 'Sons do app' }).click();
  await expect(page.getByRole('button', { name: 'Ouvir' })).toBeDisabled();
  // O simulado passa a devolver o que foi salvo.
  await page.evaluate(() => {
    const tauri = (window as any).__TAURI_INTERNALS__;
    const antes = tauri.invoke;
    let salva: any = null;
    tauri.invoke = async (c: string, a: any) => {
      if (c === 'config_salvar') salva = a.config;
      const r = await antes(c, a);
      return c === 'config_ler' && salva ? salva : r;
    };
  });
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Configurações salvas').first()).toBeVisible();
  const salva = ((await chamadas(page, 'config_salvar')) as any[])[0].args.config;
  expect([salva.sons, salva.volume]).toEqual([false, 20]);
  await page.waitForTimeout(300);
  await esquecerChamadas(page);
  await page.getByRole('button', { name: 'Tarefas' }).first().click();
  await page.getByRole('button', { name: /^Mascote:/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Dançar' }).click();
  expect(await sons(page)).toEqual([]);
  expect(await chamadas(page, 'dancar_som')).toEqual([]);
});

test('sons: o Buture reclama do cutucão, dança com música e fala no tour', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => (window as any).__simulado.estado.painel.sessoes.splice(0, 2));
  const mascote = page.getByRole('button', { name: /^Mascote:/ });
  await expect(mascote).toHaveAccessibleName('Mascote: de boas', { timeout: 15000 });
  await mascote.click();
  await expect.poll(() => sons(page)).toContain('ai');
  const danca = async () => ((await chamadas(page, 'dancar_som')) as any[]).map((c) => c.args.volume);
  await mascote.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Dançar' }).click();
  await expect.poll(danca).toEqual([50]);
  await mascote.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Parar de dançar' }).click();
  await expect.poll(danca).toEqual([50, null]);
  await mascote.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Fazer o tour' }).click();
  await expect.poll(async () => (await chamadas(page, 'falar_som')).length).toBe(1);
  await page.getByRole('button', { name: 'Próximo' }).click();
  await expect.poll(async () => (await chamadas(page, 'falar_som')).length).toBe(2);
});

test('sons: a IA que passa a esperar chama uma vez, e o erro tem o seu som', async ({ page }) => {
  await abrir(page);
  await page.evaluate(() => Object.assign((window as any).__simulado.estado.painel.sessoes[0], { situacao: 'trabalhando' }));
  await page.waitForTimeout(3500);
  await esquecerChamadas(page);
  await page.evaluate(() => Object.assign((window as any).__simulado.estado.painel.sessoes[0], { situacao: 'esperando' }));
  await expect.poll(() => sons(page), { timeout: 10000 }).toContain('chamado');
  await page.waitForTimeout(3500);
  expect((await sons(page)).filter((s) => s === 'chamado')).toHaveLength(1);
  await trocarComando(page, 'panorama', 0, 'Disco sumiu');
  await atualizarTudo(page);
  await expect.poll(() => sons(page)).toContain('erro');
});

test.describe('em inglês', () => {
  test.use({ locale: 'en-US' });

  // Texto ou dica na tela que ainda seja exatamente o português de uma frase do dicionário.
  const emPortugues = async (page: Page) => {
    const naTela = await page.evaluate(() => {
      const achados: string[] = [];
      const andar = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (andar.nextNode()) achados.push(andar.currentNode.textContent ?? '');
      for (const el of document.body.querySelectorAll('[title],[aria-label],[placeholder]')) {
        for (const a of ['title', 'aria-label', 'placeholder']) achados.push(el.getAttribute(a) ?? '');
      }
      return achados.map((s) => s.trim()).filter(Boolean);
    });
    return naTela.filter((s) => en[s] !== undefined && en[s] !== s);
  };

  test('idiomas: as telas não mostram português', async ({ page }) => {
    const erros = await abrir(page, { escritorio: true });
    const achados: string[] = [];
    const ver = async (tela: string) => {
      await page.waitForTimeout(400);
      achados.push(...(await emPortugues(page)).map((s) => `${tela}: ${s}`));
      if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/en-${tela}.png` });
    };
    await ver('overview');
    await page.getByRole('button', { name: 'Table', exact: true }).or(page.getByRole('radio', { name: 'Table' })).first().click();
    await ver('table');
    for (const [nome, rotulo] of [['tasks', /^Tasks$/], ['search', /^Search$/], ['sessions', /^Sessions/], ['help', /^Help$/], ['settings', /^Settings$/]] as const) {
      await page.getByRole('button', { name: rotulo }).or(page.getByRole('link', { name: rotulo })).first().click();
      await ver(nome);
    }
    await page.getByText('alfa', { exact: true }).first().click();
    for (const aba of [/^Summary/, /^Changes/, /^Commits/, /^Tasks/, /^Notes/, /^Documents/, /^Branches/]) {
      await page.getByRole('tab', { name: aba }).click();
      await ver(`project-${aba.source.slice(1).toLowerCase()}`);
    }
    expect(achados).toEqual([]);
    expect(erros).toEqual([]);
  });

  test('idiomas: trocar nas configurações muda a tela na hora e é lembrado', async ({ page }) => {
    await abrir(page);
    await page.getByRole('button', { name: /^Settings$/ }).first().click();
    await page.getByRole('radio', { name: 'Português' }).click();
    await expect(page.getByRole('heading', { name: 'Aparência' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: /^Configurações$/ }).first()).toBeVisible();
  });
});

test('terminais: ver sessões lado a lado e voltar a uma de cada vez', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('button', { name: 'alfa', exact: true }).first().click();
  await page.keyboard.press('Control+\'');
  const painel = page.getByRole('region', { name: 'Sessões abertas' });
  await expect(painel.getByRole('tab')).toHaveCount(1);
  // Com um terminal só não há o que pôr lado a lado.
  await expect(painel.getByRole('button', { name: 'Ver sessões lado a lado' })).toHaveCount(0);
  await painel.getByRole('button', { name: 'Novo terminal neste projeto' }).click();
  await painel.getByRole('button', { name: 'Ver sessões lado a lado' }).click();
  await expect(painel.locator('.celula')).toHaveCount(2);
  await expect(painel.locator('.celula .xterm')).toHaveCount(2);
  await painel.getByRole('button', { name: 'Novo terminal neste projeto' }).click();
  await expect(painel.locator('.celula')).toHaveCount(3);
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/grade.png` });
  await painel.locator('.celula').first().getByRole('button', { name: /^Ver só / }).click();
  await expect(painel.locator('.celula')).toHaveCount(0);
  await expect(painel.locator('.xterm')).toHaveCount(1);
  expect(erros).toEqual([]);
});

test('atualização: avisa só quando há versão mais nova, abre os downloads e dá para adiar', async ({ page }) => {
  let publicada = 'v0.12.0';
  await page.route('https://api.github.com/**', (rota) => rota.fulfill({ json: { tag_name: publicada } }));
  const erros = await abrir(page, { versao: '0.12.0' });
  await expect(page.locator('.menu')).toBeVisible();
  await expect(page.locator('.atualizacao')).toHaveCount(0);

  publicada = 'v0.13.0';
  await page.reload();
  const aviso = page.locator('.atualizacao');
  await expect(aviso).toContainText('ButureGit 0.13.0 está disponível');
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/atualizacao.png` });
  await aviso.getByRole('button', { name: 'Baixar atualização' }).click();
  const chamadas = await page.evaluate(() => (window as any).__simulado.estado.chamadas.filter((c: any) => c.cmd === 'abrir_url'));
  expect(chamadas.map((c: any) => c.args.url)).toEqual(['https://github.com/pedrobuture-ship-it/ButureGit/releases/latest']);
  await aviso.getByRole('button', { name: 'Depois' }).click();
  await expect(aviso).toHaveCount(0);
  expect(erros).toEqual([]);
});

const acoesGit = async (page: Page) => (await chamadas(page, 'operar_ramos')).map((c: any) => c.args.acao);
const abrirBranches = async (page: Page, projeto: string) => {
  await page.getByText(projeto, { exact: true }).first().click();
  await page.getByRole('tab', { name: /^Branches/ }).click();
};

test('branches: trocar com alterações pergunta, criar e juntar mostram o que vai acontecer', async ({ page }) => {
  const erros = await abrir(page);
  await abrirBranches(page, 'beta');
  const tabela = page.getByRole('table', { name: 'Branches' });
  await expect(tabela.getByRole('row')).toHaveCount(3);
  // beta tem alterações sem commit: perguntar antes de trocar.
  await tabela.getByRole('button', { name: 'Trocar', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar e trocar' }).click();
  await expect.poll(() => acoesGit(page)).toEqual([{ tipo: 'trocar', branch: 'login', guardar: true }]);
  await page.getByRole('button', { name: 'Nova branch', exact: true }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Nome' }).fill('ajuste');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect.poll(async () => (await acoesGit(page)).at(-1)).toEqual({ tipo: 'criar', nome: 'ajuste', de: null, trocar: true });
  await page.getByRole('button', { name: 'Ações de login' }).click();
  await page.getByRole('menuitem', { name: 'Juntar em main…' }).click();
  const janela = page.getByRole('dialog');
  await expect(janela).toContainText('Conflitos previstos em:');
  // Com alterações sem commit o merge não começa.
  await expect(janela.getByRole('button', { name: 'Juntar', exact: true })).toBeDisabled();
  expect(erros).toEqual([]);
});

test('branches: rebase bloqueia o que já foi enviado, organizar manda os passos e excluir confirma', async ({ page }) => {
  const erros = await abrir(page);
  await abrirBranches(page, 'alfa');
  await page.getByRole('button', { name: 'Ações de login' }).click();
  await page.getByRole('menuitem', { name: 'Rebase de main para cima dela…' }).click();
  const janela = page.getByRole('dialog');
  await expect(janela).toContainText('2 commit(s) mudam de lugar.');
  await janela.getByRole('combobox', { name: 'Para cima de' }).selectOption('origin/pagamento');
  await expect(janela).toContainText('push forçado');
  await expect(janela.getByRole('button', { name: 'Fazer rebase' })).toBeDisabled();
  await janela.getByRole('button', { name: 'Cancelar' }).click();

  await page.getByRole('button', { name: 'Organizar commits' }).click();
  await expect(janela.getByRole('button', { name: 'Aplicar' })).toBeDisabled();
  await janela.getByRole('combobox', { name: 'O que fazer com quatro' }).selectOption('juntar');
  await janela.getByRole('textbox', { name: 'Mensagem de três' }).fill('três e quatro');
  await janela.getByRole('button', { name: 'Aplicar' }).click();
  // alfa tem uma IA trabalhando: o app pergunta antes de mexer nos arquivos.
  await expect(janela).toContainText('Há uma IA trabalhando aqui');
  await janela.getByRole('button', { name: 'Fazer mesmo assim' }).click();
  await expect.poll(() => acoesGit(page)).toEqual([{ tipo: 'organizar', passos: [
    { hash: '3'.repeat(40), acao: 'manter', mensagem: 'três e quatro' }, { hash: '4'.repeat(40), acao: 'juntar', mensagem: null },
  ] }]);

  await page.getByRole('button', { name: 'Ações de login' }).click();
  await page.getByRole('menuitem', { name: 'Excluir…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir', exact: true }).click();
  await expect.poll(async () => (await acoesGit(page)).at(-1)).toEqual({ tipo: 'excluir', branch: 'login' });
  expect(erros).toEqual([]);
});

test('branches: pergunta também com a IA esperando ou sem situação conhecida, e não com ela parada', async ({ page }) => {
  const erros = await abrir(page);
  await abrirBranches(page, 'alfa');
  const janela = page.getByRole('dialog');
  const sessao = (extra: object) => page.evaluate((x) => Object.assign((window as any).__simulado.estado.painel.sessoes[0], x), extra);
  const rebase = async () => {
    await page.getByRole('button', { name: 'Organizar commits' }).click();
    await janela.getByRole('combobox', { name: 'O que fazer com quatro' }).selectOption('juntar');
    await janela.getByRole('button', { name: 'Aplicar' }).click();
  };
  // O painel é relido a cada poucos segundos: tenta até a pergunta refletir a sessão nova.
  const pergunta = (titulo: string) => expect(async () => {
    await rebase();
    const texto = await janela.textContent({ timeout: 1000 });
    await janela.getByRole('button', { name: 'Cancelar' }).click();
    expect(texto).toContain(titulo);
  }).toPass({ timeout: 15000 });

  await sessao({ situacao: 'esperando' });
  await pergunta('Há uma IA esperando você aqui');
  await sessao({ situacao: 'aberta', ferramenta: 'codex', ferramentaNome: 'Codex' });
  await pergunta('Não dá para saber se o Codex está no meio de uma tarefa');
  expect(await acoesGit(page)).toEqual([]);

  // O pull passa pela mesma pergunta, depois da confirmação dele.
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await page.getByRole('button', { name: 'Pull', exact: true }).click();
  await janela.getByRole('button', { name: 'Pull', exact: true }).click();
  await expect(janela).toContainText('Há uma IA aberta aqui');
  await janela.getByRole('button', { name: 'Cancelar' }).click();
  await expect(janela).toBeHidden();
  await abrirBranches(page, 'alfa');

  await sessao({ situacao: 'ociosa' });
  await expect(async () => {
    await rebase();
    // Enquanto o painel não for relido, a pergunta ainda aparece: fecha e tenta de novo.
    if (await janela.isVisible()) await janela.getByRole('button', { name: 'Cancelar' }).click({ timeout: 1000 });
    expect(await acoesGit(page)).not.toEqual([]);
  }).toPass({ timeout: 15000 });
  expect(erros).toEqual([]);
});

test('branches: operação pela metade mostra os conflitos, e o commit oferece cherry-pick e revert', async ({ page }) => {
  const erros = await abrir(page);
  await page.evaluate(() => { (window as any).__simulado.estado.operacao = { tipo: 'merge', conflitos: ['src/login.ts'], nossa: 'main', deles: 'login' }; });
  await abrirBranches(page, 'alfa');
  const faixa = page.getByRole('region', { name: 'Operação em andamento' });
  await expect(faixa).toContainText('Merge de login em main pela metade');
  await expect(faixa.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  await faixa.getByRole('button', { name: 'Ficar com login' }).click();
  await expect.poll(() => acoesGit(page)).toEqual([{ tipo: 'resolver', caminho: 'src/login.ts', lado: 'deles' }]);
  await faixa.getByRole('button', { name: 'Cancelar a operação' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar a operação' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fazer mesmo assim' }).click();
  await expect.poll(async () => (await acoesGit(page)).at(-1)).toEqual({ tipo: 'cancelar' });

  await page.getByRole('tab', { name: /^Commits/ }).click();
  await page.getByRole('option', { name: /Corrige o login/ }).click();
  await page.getByRole('button', { name: 'Git', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Reverter este commit' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reverter', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fazer mesmo assim' }).click();
  await expect.poll(async () => (await acoesGit(page)).at(-1)).toEqual({ tipo: 'reverter', hash: '2'.repeat(40) });
  expect(erros).toEqual([]);
});

test('botão direito: commit e branch têm menu próprio, sem o do navegador', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByText('alfa', { exact: true }).first().click();
  await page.getByRole('tab', { name: /^Commits/ }).click();
  const commit = page.getByRole('option', { name: /Corrige o login/ });
  await commit.click({ button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Nova branch daqui…' })).toBeVisible();
  // As setas andam no menu, não na lista por baixo dele.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(commit).toHaveAttribute('aria-selected', 'true');
  await menu.getByRole('menuitem', { name: 'Criar tag…' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Nome' }).fill('v2');
  await page.getByRole('dialog').getByRole('button', { name: 'Salvar' }).click();
  await expect.poll(() => acoesGit(page)).toEqual([{ tipo: 'etiquetar', hash: '2'.repeat(40), nome: 'v2' }]);

  await page.getByRole('tab', { name: /^Branches/ }).click();
  await page.getByRole('row', { name: /login/ }).click({ button: 'right' });
  await expect(menu.getByRole('menuitem', { name: 'Juntar em main…' })).toBeVisible();
  await page.keyboard.press('Escape');

  // O menu do navegador não aparece em lugar nenhum: nem na barra de cima.
  expect(await page.evaluate(() => !document.querySelector('nav')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))).toBe(true);
  expect(erros).toEqual([]);
});

const ordemDoMenu = async (page: Page) => (await page.getByRole('menu').first().getByRole('menuitem').allInnerTexts()).map((t) => t.split('\n')[0].trim());

test('botão direito: o mesmo projeto tem o mesmo menu na tabela, na lateral e no título', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByRole('row', { name: /alfa/ }).click({ button: 'right' });
  const naTabela = await ordemDoMenu(page);
  expect(naTabela[0]).toBe('Abrir');
  expect(naTabela.at(-1)).toBe('Copiar o caminho');
  expect(naTabela.length).toBeLessThanOrEqual(10);
  await page.keyboard.press('Escape');

  const lateral = page.getByRole('navigation', { name: 'Principal' });
  await lateral.getByRole('button', { name: /Todos os projetos/ }).click();
  await lateral.getByRole('group', { name: 'Todos os projetos' }).getByRole('button', { name: 'alfa' }).click({ button: 'right' });
  // Na lateral o clique já abre o projeto, então "Abrir" não se repete.
  expect(await ordemDoMenu(page)).toEqual(naTabela.slice(1));
  await page.getByRole('menuitem', { name: 'Git' }).click();
  await page.getByRole('menuitem', { name: 'Push…' }).click();
  // Push pelo menu passa pela mesma pergunta do botão.
  await expect(page.getByRole('alertdialog').or(page.getByRole('dialog'))).toContainText('Fazer push?');
  await page.keyboard.press('Escape');
  expect((await chamadas(page, 'push')).length).toBe(0);

  await page.getByRole('heading', { name: 'alfa', level: 1 }).click({ button: 'right' });
  expect(await ordemDoMenu(page)).toEqual(naTabela.slice(1));
  expect(erros).toEqual([]);
});

test('botão direito: teclado abre o menu e o Esc devolve o foco', async ({ page }) => {
  const erros = await abrir(page);
  // No espaço vazio, o que vale para a tela.
  await page.getByRole('heading', { name: 'Visão geral' }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Fetch em todos' })).toBeVisible();
  await page.keyboard.press('Escape');
  const linha = page.getByRole('row', { name: /alfa/ });
  await linha.focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Abrir', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(linha).toBeFocused();

  // Na lista de commits (virtual, com um foco só) a tecla abre o menu do commit escolhido.
  await page.getByText('alfa', { exact: true }).first().click();
  await page.getByRole('tab', { name: /^Commits/ }).click();
  await page.getByRole('option', { name: /Corrige o login/ }).click();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menuitem', { name: 'Nova branch daqui…' })).toBeVisible();
  expect(erros).toEqual([]);
});

test('botão direito: campo de texto, também dentro de uma janela', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByText('alfa', { exact: true }).first().click();
  await page.getByRole('tab', { name: /^Branches/ }).click();
  await page.getByRole('button', { name: 'Nova branch' }).first().click();
  const janela = page.getByRole('dialog');
  const campo = janela.getByRole('textbox').first();
  await campo.fill('abc');
  await campo.selectText();
  await campo.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Recortar' })).toBeVisible();
  // O Esc fecha só o menu; a janela e o texto ficam.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(janela).toBeVisible();
  await campo.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Selecionar tudo' }).click();
  await expect(campo).toHaveValue('abc');
  await expect(campo).toBeFocused();
  expect(erros).toEqual([]);
});

test('botão direito: arquivo alterado e tarefa', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByText('alfa', { exact: true }).first().click();
  await page.getByRole('tab', { name: /^Alterações/ }).click();
  await page.locator('.mudado').first().click({ button: 'right' });
  const nomes = await ordemDoMenu(page);
  expect(nomes.length).toBeLessThanOrEqual(10);
  await page.getByRole('menuitem', { name: 'Histórico deste arquivo' }).click();
  await expect(page.getByRole('dialog')).toContainText('Primeira versão');
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await page.locator('.mudado').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Abrir no editor' }).click();
  await expect.poll(async () => (await chamadas(page, 'abrir_arquivo')).length).toBe(1);

  await page.getByRole('tab', { name: /^Tarefas/ }).click();
  await page.locator('.lista .item').first().click({ button: 'right' });
  expect((await ordemDoMenu(page)).at(-1)).toBe('Excluir');
  await page.getByRole('menuitem', { name: 'Prioridade' }).click();
  await page.getByRole('menuitem', { name: 'Alta' }).click();
  await expect.poll(async () => (await chamadas(page, 'salvar_item')).map((c: any) => c.args.edicao.prioridade)).toEqual(['alta']);
  expect(erros).toEqual([]);
});

test('botão direito: o terminal tem Copiar e Colar, e Colar não aperta Enter', async ({ page }) => {
  const erros = await abrir(page);
  await page.getByText('alfa', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Terminal', exact: true }).click();
  const painel = page.getByRole('region', { name: 'Sessões abertas' });
  await expect(painel.locator('.xterm')).toHaveCount(1);
  await painel.locator('.xterm-screen').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: /^Copiar/ })).toBeDisabled();
  await page.getByRole('menuitem', { name: /^Colar/ }).click();
  await expect.poll(() => escrito(page)).toContain('colado da área');
  expect(await escrito(page)).not.toContain('\r');
  await expect(painel.locator('.xterm-helper-textarea')).toBeFocused();

  await painel.getByRole('tab').first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Fechar os outros' })).toBeDisabled();
  expect(erros).toEqual([]);
});
