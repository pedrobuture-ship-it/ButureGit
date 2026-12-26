# Plano: branches de verdade

> Implementado na versão 0.13.0, com revert e tags a mais. A branch das notas fica de fora da aba, e o rebase de
> commits já enviados fica bloqueado.

Hoje a aba Branches só mostra uma lista. Este plano dá a ela trocar, criar, juntar (merge) e reorganizar (rebase),
sempre com um clique da pessoa e sem perder trabalho.

## Garantias
1. Nada de `--force` ao trocar, nem descarte de alterações. Se o git recusar, o app mostra os arquivos e as saídas.
2. Antes de merge e rebase, o app guarda o ponto anterior em `refs/buturegit/antes/…` (só local, nunca enviado).
   "Desfazer" volta a ele com `reset --keep`, que recusa se for apagar algo não commitado, e só se a branch não
   mudou desde então.
3. Com uma IA trabalhando na mesma pasta, o app avisa antes: trocar de branch muda os arquivos debaixo dela.
4. Com merge ou rebase pela metade, uma faixa fica no topo do projeto, com Continuar e Cancelar.
5. A branch `buturegit-notes` nunca entra em troca, merge, rebase, renomear ou excluir (barrado no Rust).
6. A interface manda nomes de branch; o Rust confere se existem e monta os comandos.

## Etapa 1: ver, trocar e criar
- Três grupos: Locais, Só no remoto e Do ButureGit (a branch das notas, com estado de envio e atalho para Notas).
  A das notas vem em campo separado, para não entrar no filtro de Commits nem na escolha de branch das tarefas.
- Por branch: quantos commits à frente e atrás da principal, se já foi juntada, se está aberta em outra pasta.
- Etiqueta `main` do cabeçalho vira um menu: buscar, trocar, criar.
- Criar (da atual, de outra ou de um commit), renomear e excluir. Excluir só com `-d`, que recusa se houver commit
  não juntado. Branch só do remoto: "Trazer para cá".
- Trocar com alterações: o git leva junto o que couber. Se recusar, duas saídas: commitar antes ou guardar (stash)
  e trocar. O que foi guardado aparece na aba, com Restaurar.

## Etapa 2: merge
- Prévia sem tocar em nada (`git merge-tree`, git 2.38+): commits que entram, arquivos que mudam, conflitos previstos.
- Modos: normal, ou um commit só (squash).
- Conflitos: lista de arquivos com Usar a minha, Usar a outra, Abrir no editor e Pedir à IA (escreve o pedido na
  sessão aberta, sem apertar Enter). Continuar só libera sem marcas de conflito. Cancelar volta ao começo.

## Etapa 3: rebase
- Total: a branch inteira sobre outra.
- Parcial: marcar na lista a partir de qual commit vai (`rebase --onto`).
- Organizar commits: reordenar, juntar, renomear ou tirar, com antes e depois no gráfico. O Rust escreve a lista de
  passos, sem comandos `exec`.
- Copiar commits escolhidos para a branch atual (cherry-pick), pela aba Commits.
- Exige pasta sem alterações pendentes. Usa a mesma tela de conflitos do merge.
- Commits já enviados: bloqueado, com a explicação e a sugestão de merge (ver decisão em aberto).

## Testes
Só em repositórios temporários com remoto local: troca com e sem alterações, conflito, cancelar, desfazer, branch em
outra pasta, IA trabalhando, notas intactas. Comparar HEAD, preparados e arquivos antes e depois. Interface em
português e inglês.

## Regra a mudar no CLAUDE.md
Hoje: "nunca amend, reset, checkout ou qualquer descarte". Passa a permitir, só com clique, as operações acima.
Seguem proibidos: `push --force`, `reset --hard`, `checkout --force`, `branch -D` e `clean`.

## Decisão em aberto
Rebase de commits já enviados ao GitHub exige `push --force-with-lease`. Recomendado: não permitir por enquanto.
