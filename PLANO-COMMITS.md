# Plano: aba Commits, com tarefas ligadas e revisão de código

**Objetivo:** ver o histórico de cada projeto, arrastar uma tarefa até o commit que a resolveu, marcá-la como feita e revisar o código alterado sem sair do app. Os repositórios continuam só para leitura: tudo é gravado em `dados/`.

## 1. A tela
- **Nova aba "Commits"** no projeto, no estilo SourceTree: commits à esquerda, tarefas abertas à direita, detalhe do commit embaixo.
- **Lista de commits:** gráfico de branches e merges, mensagem, autor, data, hash curto, branches/tags, tarefas ligadas e marca de revisado.
- **Filtros:** branch, texto, autor, "sem tarefa", "não revisados" e "sem push".
- **Faixa de progresso:** total de commits do filtro, quantos têm tarefa e quantos já foram revisados.

## 2. Arrastar e concluir
- Arraste a **tarefa até o commit** ou o **commit até a tarefa**. Com Ctrl+clique você leva vários commits de uma vez.
- Ao soltar, o app liga os dois e marca a tarefa como feita, com a data do commit. O aviso traz **Desfazer** e **Ligar sem concluir**.
- Uma tarefa pode ter vários commits, e um commit várias tarefas. Desligar um commit não reabre a tarefa.
- O botão "Ligar tarefa…" faz o mesmo pelo teclado. "Criar tarefa deste commit" serve para anotar um problema achado na revisão.

## 3. Clicar no commit
- **Cabeçalho:** mensagem completa, autor, data, commits pais e as tarefas ligadas, com descrição e imagens.
- **Arquivos:** adicionados, alterados, removidos e renomeados, com linhas `+` e `−`.
- **Código:** diff unificado ou lado a lado, com números de linha e cores por linguagem. Em merges, compara com o primeiro pai.
- **Revisado:** um botão por commit, com comentário opcional. No editor da tarefa, uma seção "Commits" abre cada diff.

## 4. Como fica gravado
- **Na tarefa:** campo `commits:` no cabeçalho, com `hash`, `titulo` e `data` do autor. Uma IA também pode escrever só o hash curto.
- **Revisões:** `dados/<projeto>/revisoes.md`, legível por você e pela IA.
- **Rebase ou amend muda o hash:** se o commit sumir, o app procura outro com o mesmo título e data e sugere religar. Nunca troca sozinho.
- O `LEIA-ME-IA.md` ganha as regras novas. Hoje o app só cria esse arquivo se ele não existir; passará a atualizá-lo se você não o tiver editado.

## 5. Parte técnica
- **`nucleo/src/historico.rs` (novo):** `git log --topo-order` em páginas de 200, detalhe do commit e diff por arquivo. O Rust calcula as colunas do gráfico.
- **`dados/itens.rs`:** operações `ligar` e `desligar` com a mesma gravação atômica e detecção de conflito de hoje. **`dados/revisoes.rs` (novo)** cuida das revisões.
- **Interface:** `telas/Commits.tsx`, `componentes/{Grafo,Diff,TarefasLaterais}.tsx`, com componentes Fluent.
- **Dependências novas:** `highlight.js` (cores do código) e `@tanstack/react-virtual` (desenha só as linhas visíveis).
- **Segurança:** só aceita hash hexadecimal, e o diff usa `--no-ext-diff --no-textconv`, para um repo desconhecido não executar programas.
- **Desempenho medido nos seus 34 repos:** o maior tem 248 commits e 200 deles são lidos em até 11 ms. O peso está nos diffs, com até 24.932 linhas, por isso cada arquivo só carrega ao ser aberto e os enormes pedem um clique a mais.

## 6. Etapas, com um commit cada
1. **Histórico:** lista, gráfico, filtros e detalhe com diff. Pronto quando os commits e as linhas `+`/`−` baterem com o `git` nos 34 repos.
2. **Vínculos:** arrastar nos dois sentidos, concluir, desfazer e seção "Commits" na tarefa. Pronto quando uma edição feita por fora aparecer na tela.
3. **Revisão:** revisado, comentário, progresso e coluna "não revisados" na Visão geral.
4. **Acabamento:** lado a lado, sugestão de religar, `README` e nova versão instalada no seu menu.

**Testes:** repos temporários com merge, commit inicial, renomeação, binário, acentos e amend; arrastar e soltar no Playwright e também no app real, porque o motor de tela é outro.

## 7. Fora deste plano
- Criar commits, trocar de branch, reverter ou fazer merge: continuam no lazygit.
- Comentário por linha de código e diff do que ainda não tem commit. Podem vir depois.

## 8. Decidido na aprovação
- Soltar a tarefa no commit já a conclui, com **Desfazer** no aviso.
- Só contam como "a revisar" os commits feitos a partir da instalação desta versão.
- Um commit por etapa, enviado ao repositório privado ao fim de cada uma.
