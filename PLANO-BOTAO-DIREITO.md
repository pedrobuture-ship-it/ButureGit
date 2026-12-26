# Plano: botão direito no app inteiro

O menu mostra o que dá para fazer com aquela coisa, do mesmo jeito em qualquer tela. Um projeto tem o mesmo menu na
lateral, no escritório, na tabela e na busca.

**Feito na 0.13.1.** Ficaram de fora: menu das imagens, "Lado a lado" na aba do terminal, "Adicionar documento" no
espaço vazio, "Comparar com o anterior" no commit (o detalhe aberto já mostra) e "Ignorar este arquivo". Os menus de
grupos da lateral, documentos e mascote continuam como eram, e o "⋯" do título do projeto segue com duas opções.

## Como estava antes
- **Já têm:** projetos e grupos da lateral, mascote, documentos, tarefas ao lado dos commits, commits, branches,
  remotas, guardados e tags.
- **Não têm:** Visão geral (escritório e tabela), Sessões, terminais, Alterações, arquivos do commit, diff, Tarefas,
  Notas, Busca, Resumo, GitHub, imagens, links e lixeira.
- **Problemas:** cada menu foi escrito à mão em um arquivo. O do projeto na lateral, o "Abrir em" e o "⋯" do projeto
  têm opções diferentes. O menu do Fluent por linha não funciona dentro de tabela.
- **A corrigir primeiro:** o bloqueio do menu do navegador (`main.tsx`) também alcança o terminal, onde o clique cai
  na tela do xterm e não em um campo. Copiar e colar pelo botão direito pode ter parado ali; Ctrl+Shift+C e
  Ctrl+Shift+V continuam.

## Regras de todos os menus
1. **Ordem fixa, com divisória entre os blocos:** abrir → ação principal → outras ações → copiar → excluir.
2. **Até 10 itens.** O que passar vai para um submenu ("Abrir em", "Mover para o grupo", "Prioridade").
3. **Esconder ou desligar:** o que nunca vale para aquela coisa não aparece. O que não vale agora aparece desligado,
   com o motivo ("Há um merge pela metade").
4. **Nada só no botão direito:** toda ação também existe em um botão, no "⋯" ou no teclado.
5. **Mesmo nome e mesmo ícone** para a mesma ação em todo o app. "…" no fim quando abre uma janela.
6. **Seleção:** clicar em um item selecionado vale para todos, e o menu diz quantos. Fora da seleção, só para ele.
7. **Teclado:** tecla Menu e Shift+F10 abrem no item em foco, setas andam, Esc fecha e devolve o foco.
8. **Confirmação igual à do botão.** O menu nunca pula uma pergunta nem cria um jeito de descartar trabalho.
9. **Espaço vazio** da tela também tem menu, com as ações dela (nova tarefa, atualizar).

## Base técnica
- `src/menus/`: um arquivo por assunto (`projeto`, `sessao`, `terminal`, `arquivo`, `tarefa`, `nota`, `commit`,
  `branch`…). Cada um devolve uma lista de `{ nome, icone, atalho, acao, desligado, perigo, itens }`.
- `useMenu()`: um único menu na raiz, aberto no ponto do mouse ou no item em foco. Resolve tabelas e listas longas, e
  a lista só é montada ao abrir.
- O botão "⋯" usa a mesma lista. Os menus de hoje passam para cá, sem perder opção.
- `copiar(texto, aviso)`: um só, no lugar das cópias espalhadas.

## O que cada menu oferece
| Onde | Opções |
|---|---|
| **Projeto** (lateral, escritório, tabela, fixados, busca, título) | Abrir · Abrir em ▸ editor, pasta, terminal, lazygit, site · Nova sessão de IA · Retomar a última · Buscar novidades, Pull, Push · Favoritar · Fixar em Sessões · Ícone · Grupo ▸ · Copiar caminho · Ocultar |
| **Peças do escritório** | Post-it: menu da tarefa · Papel do último commit: menu do commit · Lêmure: menu da sessão · Resto da baia: menu do projeto |
| **Sessão** (cartão, sala de reunião, Resumo) | Abrir ou Trazer para cá · Fixar a conversa · Nova sessão neste projeto · Ir para o projeto · Copiar pasta |
| **Sessão encerrada** | Retomar · Fixar · Ir para o projeto |
| **Aba de terminal** | Mostrar · Novo terminal aqui · Nova sessão · Lado a lado · Fechar · Fechar as outras |
| **Dentro do terminal** | Copiar · Colar · Selecionar tudo · Limpar a tela · Buscar no app o texto selecionado · Fechar |
| **Arquivo em Alterações** | Ver diff · Abrir no editor · Mostrar na pasta · Marcar ou desmarcar · Marcar só este · Mandar para a IA · Copiar caminho |
| **Arquivo de um commit** | Ver diff · Abrir a versão atual · Histórico deste arquivo · Copiar caminho |
| **Diff** | Copiar a seleção · Copiar a linha · Copiar o trecho · Unificado ou lado a lado · Abrir no editor |
| **Commit** | O de hoje, mais: Comentar · Ligar tarefa ▸ · Abrir no GitHub · Comparar com o anterior |
| **Branch, remota, guardado, tag** | O de hoje, mais: Ver commits desta branch · Abrir no GitHub |
| **Tarefa** (Tarefas, aba do projeto, lateral, quadro) | Abrir · Entregar à IA · Situação ▸ · Prioridade ▸ · Copiar para IA · Abrir arquivo · Copiar título · Excluir |
| **Nota** | Abrir · Copiar para IA · Virar tarefa · Abrir arquivo · Copiar texto · Excluir |
| **Documento** | O de hoje, passando para a base nova |
| **Issue e PR** | Abrir no navegador · Criar tarefa a partir dela · Copiar link · Copiar número |
| **Link e imagem** (notas, tarefas) | Abrir link, Copiar link · Ver a imagem, Copiar a imagem |
| **Campo de texto** | Desfazer · Recortar · Copiar · Colar · Selecionar tudo, no visual do app |
| **Lixeira** | Ver · Restaurar (nunca apagar de vez) |
| **Espaço vazio** | As ações da tela: Nova tarefa, Nova sessão, Adicionar documento, Buscar novidades, Atualizar |

## O que falta no núcleo (Rust)
- Abrir e mostrar na pasta um arquivo do repositório: a interface manda `id` e caminho relativo; o Rust recusa `..`,
  caminho absoluto e link simbólico que saia da pasta. Executáveis só abrem no editor, nunca rodam.
- Histórico de um arquivo: só leitura, com as mesmas opções de `historico.rs`.
- Endereço do commit e da branch no GitHub, montado no Rust a partir do remoto.
- Pedido de arquivos para a IA, escrito na sessão sem apertar Enter.

## Etapas
1. **Base e conserto do terminal:** `useMenu`, regras, terminal, campos de texto e os menus que já existem.
2. **Projeto e sessões:** Visão geral, escritório, fixados, busca, Sessões, sala de reunião e abas de terminal.
3. **Trabalho do dia:** Alterações, arquivos do commit, diff, tarefas e notas, com as partes do núcleo.
4. **Resto:** GitHub, links, imagens, lixeira, espaços vazios, histórico do arquivo e a fala do Buture.

Cada etapa sai inteira, testada, e pode ser instalada sozinha.

## Testes
- Um teste percorre todas as telas, clica com o direito em cada tipo de item e exige: menu do app, primeiro item
  "abrir" (quando há), no máximo 10 itens e nenhum item sem texto em inglês.
- O mesmo projeto tem o mesmo menu nos seis lugares.
- Teclado: Shift+F10, setas, Esc e volta do foco.
- App real, em tela virtual: terminal (copiar e colar), tabela e escritório.
- Rust: caminhos maliciosos recusados.

## Fora do plano
- Descartar alterações, apagar guardados e push forçado: proibidos pelas regras do projeto.
- Menu com o botão direito fora do app (Dolphin, Explorador de Arquivos).

## Decisões
1. **Botão direito no terminal:** abrir o menu (recomendado) ou colar direto, como no Windows Terminal.
2. **"Ignorar este arquivo" em Alterações:** escreveria no `.gitignore` do projeto, e hoje o app não edita arquivos
   dos repositórios. Recomendado: deixar de fora.
