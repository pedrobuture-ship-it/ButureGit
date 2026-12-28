# ButureGit

Painel dos repositórios Git da máquina, com tarefas e anotações por projeto, no estilo do Windows 11.

## Instalar

Os instaladores prontos (`.deb`, Arch e Windows) estão em
[Releases](https://github.com/pedrobuture-ship-it/ButureGit/releases/latest). No CachyOS / Arch também dá para compilar:

```sh
./scripts/instalar.sh          # só para o seu usuário, sem sudo
# ou, como pacote do sistema:
cd empacotamento && makepkg -si
```

`./scripts/desinstalar.sh` remove o app instalado pelo primeiro método. Seus dados ficam.

Quem já instalou é avisado quando sai uma versão nova: o app pergunta ao GitHub ao abrir e a cada 6 horas, mostra uma
faixa com o botão de baixar e não instala nada sozinho. Dá para desligar em Configurações.

## O que faz

- Acha os repositórios nas pastas configuradas e mostra commits, alterações, o que falta enviar e o que está parado.
- **Escritório** (Visão geral): uma baia por projeto, cada uma com seu lêmure, de roupa de cor diferente.
  Codando ou acenando é uma IA trabalhando ou esperando você; papéis são alterações sem commit; caixas, commits sem push;
  o quadro traz até duas tarefas abertas (ou o último commit) e a branch; tomada solta, sem remoto; dormindo, projeto parado.
  Cada coisa leva ao seu lugar. O botão
  **Tabela** volta à lista, que ordena e compara melhor. Os desenhos saem de `ferramentas/escritorio/pecas.py`.
- **Cenas com os lêmures:** no push ele sai com as caixas e volta (se falhar, com o motivo); o que chega num fetch ele
  traz; nas baias, a janela segue o relógio e ele comemora um commit ou uma tarefa feita; em Sessões, as IAs abertas
  sentam numa sala de reunião; telas vazias, arquivos guardados e commits revisados têm o seu desenho. No mascote
  **Calmo** ficam paradas e só o essencial aparece; **Desligado** tira as cenas. Os desenhos saem de
  `ferramentas/cenas/pecas.py`.
- **Sons:** notas suaves para cliques, commit, push, tarefa feita, erro e IA esperando; o Buture fala, anda e dança com
  música. Em Configurações dá para mudar o volume, calar só o Buture ou desligar tudo. Detalhes em `PLANO-SONS.md`.
- Tarefas (prioridade, status, prazo, branch) e notas em Markdown, com imagens (Ctrl+V, arrastar ou escolher).
- **Documentos** (por projeto): fotos, vídeos, PDFs e qualquer arquivo que você costuma mostrar para a IA, sem limite de
  tamanho além do disco. **Adicionar**, arrastar ou colar faz uma cópia; o original não é tocado. Marque e clique em
  **Mandar para a IA**, ou arraste até o terminal: o app escreve os caminhos na sessão e você completa e aperta Enter.
  De um vídeo dá para mandar 4, 8 ou 12 quadros (precisa do `ffmpeg`, que também faz as miniaturas). Para arquivos
  muito grandes, **Adicionar** é mais rápido que arrastar.
- **Alterações**: os arquivos que mudaram e o diff de cada um. Marque os que quiser, escreva a mensagem e faça o
  commit, podendo ligá-lo a uma tarefa (e concluí-la). O push é um botão à parte, com confirmação. O app só
  acrescenta o commit: não descarta mudanças, não reescreve commits, e o que ficou desmarcado continua como estava.
  Os ganchos do repositório rodam normalmente. Com um merge ou rebase pela metade, o commit espera: a faixa no alto do projeto mostra o que falta.
- **Branches**: trocar (também pela etiqueta ao lado do nome do projeto), criar, renomear e excluir as já juntadas;
  merge com prévia dos conflitos; rebase da branch inteira ou a partir de um commit; organizar os commits sem push
  (reordenar, juntar, renomear, tirar); cherry-pick, revert, stash e tags. Conflitos se resolvem na própria tela, no
  editor ou pedindo à IA. Dá para desfazer a última operação. O app nunca usa `push --force` nem descarta trabalho, e
  por isso não reescreve commits já enviados. Antes de mexer nos arquivos (inclusive no pull), o app pergunta se há no projeto uma IA
  trabalhando, esperando você ou aberta sem dizer o que está fazendo (é um aviso, não uma trava).
- **Conversas com IA** (no Resumo): as conversas antigas daquele projeto guardadas neste computador, com o botão
  **Retomar**. Vale para Claude Code, Antigravity CLI e Codex (este testado só com arquivos de exemplo). O Claude Code
  apaga sozinho as que passam de 30 dias (opção `cleanupPeriodDays` dele).
- **Commits**: gráfico de branches, diff com cores (unificado ou lado a lado) e filtros por branch, autor, sem push,
  sem tarefa e não revisados.
  - Arraste uma tarefa até o commit que a resolveu (ou o commit até a tarefa; Ctrl+clique leva vários): ela é ligada e
    marcada como feita. O aviso tem **Desfazer** (também Ctrl+Z) e **Ligar sem concluir**.
  - As tarefas ficam ao lado e abrem em uma janela por cima, com todos os campos. Botão direito em uma tarefa: marcar
    como feita ou fazendo, mandar para a sessão, copiar para IA, abrir o arquivo ou excluir.
  - **Marcar como revisado** (tecla `R` na lista) e **Comentar**. A coluna "A revisar" da Visão geral conta só os commits
    feitos depois que você passou a usar este recurso.
  - Depois de um rebase ou amend, o app avisa que o commit ligado sumiu e sugere o novo. Só troca se você pedir.
- **Lixeira**: o que você exclui vai para a lixeira do sistema. O botão nas abas Tarefas, Notas e Commits mostra o que
  saiu daquele projeto e restaura, sem passar por cima de nada. Se você esvaziar a lixeira do sistema, some daqui também.
- **ButureGitNotes** (opcional, por projeto): as tarefas e notas passam a morar na pasta `ButureGitNotes/` na raiz do
  repositório, em uma branch só delas (`buturegit-notes`). Veja abaixo.
- **Copiar para IA**: um pedido pronto apontando para os arquivos.
- **Botão direito em quase tudo**: projetos, commits, branches, arquivos, tarefas, notas, sessões, terminais e campos
  de texto têm o seu menu (também pela tecla Menu ou `Shift+F10`). No terminal ele traz Copiar e Colar.
- **Sessões de IA**: veja e abra suas sessões de IA ao lado do projeto. Veja abaixo.
- Fetch, pull (só avanço direto) e push (sem `--force`), com confirmação em pull e push.
- Issues e PRs pelo GitHub CLI (`gh`), quando o remoto é do GitHub.
- Barra lateral com **Abertos agora**, **Favoritos**, **Recentes** e **grupos** seus (crie, arraste os projetos,
  botão direito para as ações) e filtro por nome. No botão direito também dá para **trocar o ícone** do projeto e
  **mover para cima ou para baixo** projetos, grupos, seções e telas. Clique no título de uma seção para recolhê-la. "Recentes" segue o uso.
- **Mascote**: um lêmure em pixel art que reage ao que você faz (tarefa, commit, push, erro, troca de tela), coda num
  notebook com uma IA trabalhando ou com você no terminal do app (mouse em cima ou digitando), acena quando uma espera você (o clique leva até ela) e dorme quando o app fica
  parado. Os olhos seguem o mouse; clicar bate nele e o botão direito abre um menu. Ele fica em um quadro de fala na
  lateral; com o menu recolhido, numa caixa que dá para arrastar; fechando, sobra o rosto. Em Configurações: Animado,
  Calmo ou Desligado. É só desenho: não chama modelo nenhum.
  Para saber se uma IA está trabalhando: o Claude Code informa; das outras, o app só percebe nos terminais dele,
  pela tela se mexendo.
- **Guia**: no botão direito do lêmure, ele responde quais são os repos mais usados, as últimas anotações e o que está
  pendente, e faz um tour apontando cada parte da tela (inteiro ou só da tela aberta). **Ajuda** (`F1`) tem uma tirinha
  por assunto e os atalhos. O tour só mostra: não grava nada. Para saber o que você mais usa, o app conta por dia as
  aberturas de cada projeto (`uso.json`, 90 dias, só no seu computador; dá para apagar em Configurações).
- **Ir para** (`Ctrl+P`; dentro do terminal, `Ctrl+Shift+P`): projetos, sessões e tarefas.
- Ao reabrir, o app volta à tela em que você estava e oferece o que estava aberto nos terminais. Nada é retomado
  sozinho.
- Busca, repos ocultos e backup em `.zip`.

## Onde ficam as coisas

| O quê | Linux | Windows |
|---|---|---|
| Tarefas, notas e documentos | `Documentos/ButureGit/dados/` | `Documentos\ButureGit\dados\` |
| Configurações | `~/.config/buturegit/` | `%APPDATA%\ButureGit\` |

Sem a ButureGitNotes, os dados existem só no seu computador. Os documentos ficam sempre só nele: nunca vão para o Git,
nem com a ButureGitNotes ligada. O backup em `.zip` leva tudo, então pode ficar grande.

Os commits de uma tarefa ficam no cabeçalho dela; as revisões, em `<projeto>/revisoes.md`. O formato está no
`LEIA-ME-IA.md` que o app cria na pasta de dados.

## ButureGitNotes

No Resumo do projeto, **Criar ButureGitNotes**. Nada é enviado nesse momento.

- A pasta é um *git worktree* ligado à branch `buturegit-notes`, escondida do projeto por `.git/info/exclude`. Sua
  branch, commits, o que está preparado e o que você está editando não são tocados.
- Tem um `README.md` para a IA, `tarefas/`, `concluidas/`, `notas/`, `anexos/` e `revisoes.md`.
- **Enviar notas** mostra o que vai e faz push só dessa branch, sem `--force`. Repositório público (ou que não deu para
  confirmar como privado) exige liberação, e textos com cara de senha ou token são apontados antes.
- **Receber notas** junta o que veio de outro PC. Se o mesmo arquivo mudou nos dois, você escolhe qual fica.
- No GitHub, as notas aparecem ao trocar para a branch `buturegit-notes`.
- `git clean -ffdx` (com dois `f`) apaga a pasta; o que já foi enviado volta com **Recriar a pasta** e **Receber notas**.
- **Desativar** traz tudo de volta para a pasta de dados. A branch continua existindo.

## Sessões de IA

A tela **Sessões** mostra o que está aberto em cada projeto e quem está esperando você.

| Ferramenta | O que aparece | Abrir dentro do app |
|---|---|---|
| Claude Code | nome e situação (trabalhando, esperando você, terminou…) | as abertas no app e as em segundo plano |
| Antigravity CLI | no Linux: trabalhando, esperando você ou parada | só as abertas no app |
| Codex, Gemini CLI, OpenCode | "aberta" | só as abertas no app |
| Claude Desktop, Zed, Antigravity (apps) | o nome do app aberto, sem o projeto | não |

- **Terminal** abre, dentro do app, o seu shell na pasta do projeto (o do sistema fica em **Abrir em**). Digite
  `claude` (ou outra ferramenta) e o app reconhece a conversa. Custa o mesmo que fora do app: é o mesmo programa.
- **Lado a lado**: com dois ou mais terminais abertos, o botão de grade mostra até quatro de uma vez, de qualquer
  projeto. O botão de ampliar de cada um volta a ele sozinho.
- **O terminal segue o projeto**: cada um mostra o seu. **Fixar** (alfinete) deixa uma conversa visível em todas as
  telas. Ele pode ficar à direita ou embaixo, e `Ctrl+'` mostra ou esconde.
- Na tela Sessões a conversa abre ao lado da lista, com filtros por **esperando você** e **trabalhando**, por projeto e
  por ferramenta, e uma busca por conversa, projeto ou pasta.
- **Fixados**: no topo da tela Sessões, os projetos em que você mais usa IA (não são os Favoritos da lateral). **Nova
  sessão** no cartão abre direto a última ferramenta usada nele; a setinha traz as outras opções. Se o projeto já tiver
  uma sessão aberta, aparece antes a janela com o aviso.
- **Trazer para cá**: para uma conversa aberta em outro terminal. Saia dela lá (`/exit`) e o app a retoma sozinho.
  No Claude também dá para digitar `/bg` nela, que gasta um pouco mais.
- **Recentes** retoma conversas já encerradas do Claude. O alfinete mantém uma conversa no topo e na lista. O app avisa quando a mesma conversa está em dois lugares.
- **Nova sessão** abre a ferramenta no projeto, já com uma tarefa se você quiser. Para o Claude, dá para usar um
  worktree separado, para duas sessões não mexerem nos mesmos arquivos.
- Arraste uma tarefa até o terminal (ou **Enviar para a sessão**): o pedido aparece escrito e só vai quando você
  apertar Enter. Ao **começar** uma sessão com uma tarefa, o pedido vai direto.
- Copiar e colar no terminal: `Ctrl+Shift+C` e `Ctrl+Shift+V`.
- Fechar o app encerra o que está rodando nos terminais dele, e ele pergunta antes. As conversas ficam salvas. Para o
  Claude continuar trabalhando com o app fechado, marque **Continuar em segundo plano** ao criar a sessão: isso
  acrescenta contexto e resumos, então gasta mais (pouco em conversas longas, mais nas curtas).
- A situação do Antigravity vem dos arquivos dele (só os números e o título, sem gravar nada). O formato não é
  documentado: se uma atualização mudar, ele volta a aparecer como "aberta".
- Codex, Gemini CLI e OpenCode seguem a documentação deles, mas ainda não foram testados com as ferramentas reais.

## Segurança

- A varredura e a aba Commits só leem os repositórios. Eles só mudam quando você clica em Commit, Fetch, Pull, Push ou
  usa a ButureGitNotes, que só mexe na própria pasta e branch.
- O `core.fsmonitor` dos repositórios é desligado na leitura. Outras configurações de um repositório
  (filtros, por exemplo) ainda podem executar programas, como em qualquer ferramenta Git:
  oculte repositórios em que você não confia.
- O diff ignora programas externos (`diff.external`, `textconv`) e verificação de assinatura configurados no repositório.
- Documentos: um clique só abre tipos conhecidos (imagem, vídeo, PDF, texto, planilhas…). Programas, scripts e páginas
  guardados ali nunca são executados; use **Mostrar na pasta**.
- "Sem push" compara com o último fetch.
- Sessões de IA: os comandos são montados pelo app a partir de uma lista fixa, sem opções que pulem permissões. O app
  lê pasta, nome e situação das sessões. Para listar as conversas antigas, lê dos arquivos de cada ferramenta só o
  título (ou a primeira frase que você escreveu), sem guardar nem enviar. Para retomar as que viu abertas, guarda o
  identificador, o nome, a pasta e a data em `lateral.json`, na pasta de configurações (junto com os grupos, os fixados e
  a última ferramenta usada em cada projeto).

## Desenvolver

```sh
npm ci
npx tauri dev             # app com recarga automática
./scripts/testar.sh       # testes do núcleo, em pastas temporárias
npx playwright test       # testes da interface, com dados simulados
# o mesmo no WebKit, motor do app no Linux (importante para o arrastar)
PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 npx playwright test --browser=webkit
```

No Arch, o WebKit do Playwright precisa de `libicu*.so.74` e `libxml2.so.2` (do Ubuntu 24.04) copiadas para
`~/.cache/ms-playwright/webkit-*/minibrowser-wpe/sys/lib/`.

## Lançar uma versão

1. Suba o número em `package.json`, `src-tauri/tauri.conf.json`, nos dois `Cargo.toml`, no `PKGBUILD` e em
   `site/config.json`.
2. `git tag v0.12.0 && git push origin v0.12.0`: o GitHub gera os instaladores e deixa um lançamento em rascunho.
3. Publique o rascunho. A partir daí quem usa uma versão anterior é avisado.
4. `./scripts/publicar-site.sh ../ButureGit-site`, para o site apontar para os arquivos novos.

## Site

A pasta `site/` é a página de apresentação, em português (`/`) e inglês (`/en/`): estática, sem cookies nem rastreador.
Ela usa o desenho e a animação do app direto de `src/`.

```sh
npm run site         # ver enquanto edita, em http://localhost:4321
npm run site:gerar   # monta em site/publico/
```

Os textos ficam em `site/textos/`. Enquanto `disponivel` for `false` em `site/config.json`, os botões de download dizem
"Em breve"; no lançamento, troque para `true` depois de publicar o rascunho no GitHub. Os vídeos do trailer ficam em
`site/estatico/video/`.

A Cloudflare publica a partir do repositório
[ButureGit-site](https://github.com/pedrobuture-ship-it/ButureGit-site), que só tem o site já montado.
Para atualizar: `./scripts/publicar-site.sh ../ButureGit-site`.

## Windows

O código específico está em `nucleo/src/plataforma/windows.rs`. O workflow `.github/workflows/instaladores.yml`
roda os testes do núcleo e gera o instalador (manualmente, na aba Actions, ou ao criar uma tag `v*`).
O instalador da 0.8.0 já foi instalado e aberto em um Windows de verdade; só a tela de resumo de um projeto foi
conferida lá.

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE.md): livre para ler, usar, modificar e compartilhar para fins não comerciais.
Uso comercial não é permitido. A fonte Selawik (`src/fontes/`) e as bibliotecas de terceiros seguem as licenças delas.

## Fonte

Selawik, da Microsoft, sob a SIL Open Font License (`src/fontes/LICENSE-Selawik.txt`).

## Idioma

A interface está em português e em inglês: **Configurações > Idioma** (do sistema, Português ou English). O português
é o texto do código; o inglês fica em `src/idiomas/en.ts`, e um teste falha se faltar alguma frase. Os arquivos de
tarefas e notas não são traduzidos.
