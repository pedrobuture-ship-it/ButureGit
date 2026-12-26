# ButureGit

App desktop (Tauri 2 + Rust + React 19 + Fluent UI 9). Planos em `PLANO.md`, `PLANO-COMMITS.md` e `PLANO-SONS.md`; uso em `README.md`.

## Decisões da pessoa dona do projeto
- Não reaproveitar código de outros projetos dela.
- O visual deve parecer um app da Microsoft (Fluent 2 / Windows 11).

## Estrutura
- `nucleo/`: toda a lógica, sem dependência do Tauri. Testes em `nucleo/tests/`.
- `nucleo/src/plataforma/`: o único lugar com código específico de sistema.
- `src-tauri/`: comandos finos que repassam ao núcleo.
- `src/`: interface. Testes com Tauri simulado em `testes-ui/`.

## Regras
- A interface se refere a projetos por `id`, nunca por caminho.
- Arquivos de dados: gravação atômica, campos desconhecidos preservados, arquivo inválido nunca sobrescrito.
- O app nunca grava nos repositórios por conta própria. Com um clique da pessoa ele faz commit (`alteracoes.rs`: só
  os arquivos marcados), fetch, pull e push (`remoto.rs`) e as operações de branch (`ramos.rs`: trocar, criar,
  renomear, excluir já juntada, merge, rebase e organizar só de commits sem push, cherry-pick, revert, stash e tags).
  Nunca `push --force`, `reset --hard`, `checkout --force`, `branch -D` ou `clean`, e nenhum descarte: `reset` só com
  `--keep` (desfazer) ou `--merge` (cancelar), e `checkout --ours/--theirs` só em arquivo em conflito. Nada disso
  toca na branch `buturegit-notes`. A outra exceção é a ButureGitNotes, ativada pela pessoa:
  `cofre.rs` mexe só na pasta, na branch `buturegit-notes` e em `.git/info/exclude`, nunca na branch atual, no
  índice ou nos arquivos do projeto. Testes comparam `HEAD`, preparados e alterações antes e depois. `historico.rs` só lê, sempre com as opções que impedem o
  repositório de executar programas (`--no-ext-diff`, `--no-textconv`, `--no-show-signature`).
- Ao mudar `nucleo/src/leia_me_ia.md` depois de uma versão instalada, guarde a anterior e acrescente-a em
  `LEIA_ME_ANTIGOS` (`servico.rs`), para o arquivo das pessoas ser atualizado.
- Sessões de IA: só o Rust monta os comandos, de uma lista fixa (`sessoes.rs`), sem opções que pulem permissões. O app
  não guarda conversas (só identificador, nome, pasta e data, em `lateral.json`, para retomar) e, para listar as
  antigas (`conversas.rs`), lê só o título ou a primeira frase de cada uma, sem guardar nem enviar. Não encerra sessões que não abriu e não abre a mesma conversa duas vezes. O padrão é o programa comum, sem gasto extra; segundo plano (`--bg`) só se a
  pessoa marcar. No terminal comum o app nunca aperta Enter, e só escreve pedidos se houver uma IA rodando nele. Testes usam
  ferramentas falsas; com o `claude` real, só com o ok da pessoa.
- Lixeira: excluir sempre pela lixeira do sistema. Restaurar grava uma cópia nova (nunca por cima de um arquivo) e só
  depois tira da lixeira. A interface recebe uma chave, nunca o caminho. O app não apaga nada de vez por conta própria.
- Documentos (`dados/documentos.rs`): sempre em `pasta_base`, nunca na ButureGitNotes nem no Git. A cópia cresce em
  `.parcial-*` e só ganha o nome no fim, sem passar por cima de nada. Só abre extensões da lista `pode_abrir`. Podem ter
  muitos GB: nunca ler um inteiro na memória nem segurar a trava `escrita` durante a cópia.
- Sons: sintetizados em `nucleo/src/sons.rs`, tocados por `src-tauri/src/som.rs`, decididos em `src/sons.ts`. Nunca ao
  passar o mouse, ao digitar ou no terminal. Som novo entra em `NOMES`. Em testes, nunca tocar nas caixas de som da pessoa.
- `src/icones.tsx`: o nome do ícone fica gravado em `lateral.json`; não renomear os que já existem.
- Pergunta de confirmação dentro de uma janela abre dentro dela (`JanelaItem.tsx`): vinda de fora, a janela fica
  inacessível para o teclado ao fechar a pergunta.
- Arrastar e soltar: decidir pelo `ref`, não pelo estado do React, que chega um desenho atrasado.
- Testar só com repositórios temporários. Nunca rodar pull ou push nos repos reais em testes.
- Antes de concluir: `./scripts/testar.sh`, `npx playwright test` e `cargo clippy --all-targets`.

## Conferir o app real
`npx tauri build --debug --no-bundle --features captura`, depois rodar o binário com
`BUTUREGIT_CONFIG`, `BUTUREGIT_DADOS` temporários e `BUTUREGIT_ROTEIRO` (formato em `src-tauri/src/captura.rs`).
Use um `HOME` temporário (o `localStorage` é o mesmo do app instalado) e um compositor virtual
(`dbus-run-session kwin_wayland --virtual --socket <nome> --exit-with-session=<script>`), para não mexer na tela
nem na área de transferência da pessoa.
