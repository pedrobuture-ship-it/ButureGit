# Megaplano do ButureGit

**Objetivo:** app desktop com cara de Windows 11 que lista todos os seus repos e organiza tarefas e notas de cada um, em arquivos que você e a IA conseguem ler. Linux primeiro, Windows depois, com o mesmo código.

**Já decidido:** código 100% novo, visual Microsoft, dados em `ButureGit/dados/`, fora do Git e só neste PC.

## 1. Tecnologia
- **Base:** Tauri 2 estável (o 3 ainda está em alfa), com a lógica em Rust.
- **Interface:** React 19, TypeScript, Vite e Fluent UI 9, a biblioteca oficial da Microsoft.
- **Git:** o app chama o `git` instalado no sistema e não guarda nenhuma senha.
- **Dados:** arquivos Markdown, sem banco de dados. As configurações do app ficam em um JSON à parte.

## 2. Estrutura do código
- `src-tauri/src/busca.rs`: encontra os repos e ignora `node_modules`, `target`, caches e lixeira.
- `src-tauri/src/git.rs`: lê branch, commits, alterações, remoto e commits sem push.
- `src-tauri/src/dados/`: lê e grava projetos, tarefas, notas e anexos.
- `src-tauri/src/vigia.rs`: percebe quando um arquivo muda fora do app.
- `src-tauri/src/plataforma/`: `linux.rs` e `windows.rs`. **Tudo que depende do sistema fica só aqui**, desde o início.
- `src/telas/`, `src/componentes/`, `src/tema/`: a interface.

## 3. Pasta de dados
- **Local padrão:** `Documentos/ButureGit/dados/`, que no seu PC é `/home/buture/Documents/ButureGit/dados/`. Dá para trocar nas Configurações.
- `LEIA-ME-IA.md`: explica o formato e as regras para qualquer IA.
- `<projeto>/projeto.md`: caminho, remoto, branches e situação, gerado pelo app.
- `<projeto>/tarefas/0001-corrigir-login.md`: uma tarefa por arquivo.
- `<projeto>/notas/ideias.md`: uma nota por arquivo.
- `<projeto>/anexos/`: cópias das imagens.
- **Nomes de arquivo:** sempre válidos também no Windows. Repos com o mesmo nome ganham um sufixo.

Exemplo de tarefa:

```markdown
---
id: 1
titulo: Corrigir login
prioridade: alta
status: a-fazer
prazo: 2026-12-30
branch: main
criada: 2026-12-23
---
O botão não responde no celular.

![erro](../anexos/0001-erro.png)
```

## 4. Regras para não perder dados
- A gravação é feita em um arquivo temporário e depois trocada, para uma queda de energia não corromper nada.
- Campos que o app não conhece são mantidos, caso a IA ou você adicione algum.
- Arquivo com formato inválido aparece com um aviso e nunca é sobrescrito.
- Se o arquivo mudar enquanto você edita, o app pergunta qual versão manter.
- Excluir manda para a lixeira do sistema.
- Mover a pasta de um repo não perde as notas: ele é reconhecido pelo remoto e pelo primeiro commit. Repo sem commits, como o `WildWestbuture`, precisa ser religado à mão.
- Se a branch sumir, a tarefa continua, marcada como "branch removida".

## 5. Telas
- **Visão geral:** cartões de alerta (sem commit, sem push, sem remoto, parado há mais de 30 dias) que filtram a lista abaixo.
- **Lista de repos:** nome, branch, total de commits, último commit, alterações, tarefas abertas e notas, com busca, ordenação e favoritos.
- **Tarefas:** todos os projetos juntos, divididas em Atrasadas, Hoje, Próximas e Sem prazo, com filtro por prioridade e status.
- **Projeto:** abas Resumo, Tarefas, Notas e Branches.
- **Editor:** Markdown com visualização. Imagens entram por Ctrl+V, arrastando ou escolhendo o arquivo.
- **Copiar para IA:** copia um pedido pronto com o caminho da tarefa, da nota ou do projeto inteiro.
- **Abrir em:** Kate, Konsole, Dolphin, lazygit e a página do remoto. Os programas podem ser trocados.
- **Configurações:** pastas pesquisadas, repos ocultos, programas, pasta de dados e tema.

## 6. Visual Microsoft
- Barra de título própria, com minimizar, maximizar e fechar à direita, como no Windows 11.
- Menu lateral que recolhe, área de conteúdo com canto arredondado e azul `#0078D4`.
- Temas claro, escuro ou do sistema.
- **Fonte:** Selawik incluída no app no Linux, Segoe UI no Windows, que já vem com ela.
- **Transparência:** cores sólidas no Linux. O efeito Mica real pode entrar na versão Windows.
- Alertas sempre com ícone e texto, nunca só pela cor. Tudo funciona pelo teclado.

## 7. Segurança
- Nesta versão o app **só lê** seus repos. Ele grava apenas na pasta de dados e nas próprias configurações.
- A interface não acessa o disco direto: tudo passa por comandos do Rust que conferem o caminho.
- HTML dentro do Markdown não é executado, e links abrem no navegador.
- Nada é enviado pela internet.

## 8. Etapas
**Etapa 0: preparação**
- Criar o projeto, `git init` local, `.gitignore` com `dados/`, `README.md`, `CLAUDE.md` e este plano como `PLANO.md`.
- Pronto quando: uma janela vazia abre no seu KDE.

**Etapa 1: repos e Visão geral**
- Busca, leitura do Git em paralelo, janela no estilo Windows 11, lista e alertas.
- Pronto quando: os 33 repos aparecem com números iguais aos do `git` no terminal.

**Etapa 2: tarefas e notas**
- Pasta de dados, tela do projeto, editor, prioridades, imagens, **Copiar para IA** e `LEIA-ME-IA.md`.
- Pronto quando: você cria uma tarefa com imagem, a IA marca como feita no arquivo e o app mostra a mudança.

**Etapa 3: acabamento no Linux**
- Tela Tarefas, Configurações, atualização automática, pacote para CachyOS e ícone no menu do KDE.
- Pronto quando: você abre pelo menu e usa no dia a dia sem terminal.

**Etapa 4: Windows**
- `windows.rs` com Explorador, Windows Terminal e VS Code, instalador `.exe`, Segoe UI e, se ficar bom, Mica.
- Pronto quando: o instalador funciona em um Windows de verdade.

**Etapa 5: depois, se fizer falta**
- Fetch, pull e push com confirmação, busca global, issues e PRs do GitHub. Diff e histórico ficam com o lazygit.

## 9. Verificação em cada etapa
- **Testes em Rust** com repos temporários: sem commits, sem remoto, sem branch ativa, com worktree, nomes repetidos, pasta movida, acentos e espaços.
- **Testes de dados:** ida e volta do Markdown, arquivo inválido, edição externa e conflito.
- **Interface:** Playwright com dados simulados, com capturas nos temas claro e escuro.
- **App real:** aberto e conferido no KDE Wayland antes de eu dizer que a etapa terminou.
- Um commit local por etapa. Nada vai para o GitHub sem você pedir.

## 10. Riscos
- **"Sem push" pode estar desatualizado:** o app compara com o último fetch. A tela vai mostrar quando ele foi feito.
- **Linux e Windows usam motores de tela diferentes:** pequenas diferenças visuais são esperadas, por isso o teste nos dois.
- **Sem backup:** os dados existem só neste PC. Um botão "Exportar .zip" entra na Etapa 3.
- **Aviso no Windows:** sem assinatura digital paga, o instalador pode mostrar o alerta do SmartScreen.

## 11. Para você confirmar
- Posso criar o repositório Git local do ButureGit e fazer um commit por etapa?
- Para a Etapa 4, você tem um PC com Windows? Sem ele, dá para gerar o instalador pelo GitHub Actions, mas o código precisaria estar no GitHub e ainda faltaria testar em uma máquina real. Isso não atrasa as etapas 0 a 3.
