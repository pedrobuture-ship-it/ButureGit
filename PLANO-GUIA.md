# Plano: o lêmure como guia (tour, ajuda e menu)

Situação: aprovado e implementado (as quatro etapas), com as seis poses novas. Falta a pessoa aprovar os desenhos e o
estilo das tirinhas usando o app.

## O que muda
1. **Tour guiado**: o lêmure sai do quadro, vai até cada parte da tela, aponta e explica em um balão.
2. **Botão Ajuda** na lateral, perto de Configurações, e `F1`: abre a tela de ajuda, com o tour e as tirinhas.
3. **Botão direito nele** abre um menu. Ele responde no balão com os dados da pessoa: repos mais usados, anotações,
   pendências.

## Regras
- Não chama modelo nenhum e não gasta tokens: as falas são frases prontas, preenchidas com números que o app já tem.
- O tour só mostra. Ele troca de tela, mas nunca cria, commita, envia ou muda nada.
- Sem pontos, conquistas ou "progresso do tour".
- Balão, menu e botões são do Fluent 2; só o personagem é pixel art.
- Tudo funciona pelo teclado, e o texto do balão é lido por leitores de tela.

## Tour guiado
A tela escurece de leve, a parte explicada fica destacada e o lêmure aparece ao lado, apontando. O balão tem uma ou duas
frases, "2 de 8", **Voltar**, **Próximo** e **Pular** (`Esc`). Como ele é desenhado da cintura para cima, não anda: dá um
pulo de um lugar para o outro.

| Passo | Aponta para | Ideia da fala |
|---|---|---|
| 1 | ele mesmo | "Oi! Te mostro a casa em um minuto?" |
| 2 | Visão geral | todos os repos: o que falta commitar, enviar e o que está parado |
| 3 | lateral | favoritos, recentes e grupos; botão direito para organizar |
| 4 | abas do projeto | Tarefas e Notas de cada repo |
| 5 | Alterações | marcar arquivos, commit, e o push separado |
| 6 | Commits | arrastar a tarefa até o commit que a resolveu |
| 7 | botões IA e Terminal | sessões ao lado do projeto; ele avisa quando uma espera você |
| 8 | ele mesmo | `Ctrl+P`, `F1` e o botão direito nele |

- Usa um projeto real da pessoa (o último aberto). Sem nenhum repo, os passos 4 a 7 saem e ele aponta para
  Configurações, onde se escolhem as pastas.
- Na primeira vez que o app abre, ele oferece o tour no balão, uma vez só. Nunca começa sozinho.
- **Explicar esta tela**: um tour curto, de 2 a 4 passos, só da tela aberta.

## Tela de ajuda, com tirinhas
Uma tirinha de 3 quadrinhos por assunto, com o lêmure e um pedaço simplificado da interface. O texto fica fora do desenho,
para dar para ler, buscar e corrigir sem refazer a arte. Cada uma tem o botão **Me mostra**, que leva ao tour daquela tela.

1. Tarefa: nasce, é feita, é ligada ao commit.
2. Commit e push: por que são dois botões.
3. Sessões de IA: abrir, deixar trabalhando, ele acena.
4. ButureGitNotes: as notas em uma branch só delas.
5. Lixeira: apagou sem querer, restaura.

A tela tem também a lista de atalhos.

## Menu do botão direito
| Opção | O que ele mostra no balão |
|---|---|
| Meus repos mais usados | os 5 mais usados nos últimos 30 dias |
| Minhas anotações | as 5 notas mexidas por último, em todos os projetos |
| O que está pendente | sem commit, sem push, tarefas atrasadas, IA esperando (sugestão, não estava no pedido) |
| Explicar esta tela | o tour curto |
| Fazer o tour | o tour completo |
| Dançar / Parar de dançar | o que o botão direito faz hoje |
| Ajuda | a tela de ajuda |

- Cada linha da resposta é clicável e leva ao projeto ou à nota.
- Clique esquerdo continua batendo nele, ou levando à IA que espera.
- Com o mascote em Desligado, menu, tour e ajuda funcionam, com o desenho parado.

### Repos mais usados: falta um dado
Hoje o app guarda só os 8 últimos abertos, não quantas vezes. Proposta: `uso.json`, ao lado de `lateral.json`, com quantas
vezes por dia cada projeto foi aberto e teve terminal ou sessão iniciados. Guarda 90 dias, não sai do computador e tem um
botão para apagar em Configurações. A contagem começa na instalação; na primeira semana ele diz que ainda está
conhecendo a pessoa e mostra os recentes.

## Desenhos novos
Mesmo processo do `PLANO-MASCOTE.md` (Gemini, `pixel.py`, aprovação).

| Pose | Uso |
|---|---|
| `fala-a`, `fala-b` | boca aberta e fechada, enquanto o texto aparece |
| `aponta-lado` | espelhada, serve para os dois lados |
| `aponta-cima`, `aponta-baixo` | barra de abas e rodapé |
| `caderno` | ao mostrar as anotações |

O pulo, os olhos, a cauda e a piscada são feitos por código. As outras cenas das tirinhas usam as 17 poses que já existem.

## No código
- `src/guia/passos.ts`: os passos (tela, alvo, fala, pose), separados do desenho. Alvos marcados com `data-guia`, para uma
  mudança de layout não quebrar o tour em silêncio.
- `src/guia/Tour.tsx`: destaque, lêmure e balão. Avaliar o `TeachingPopover` do Fluent, que já vem instalado.
- `src/guia/Balao.tsx`: as respostas do menu. `src/telas/Ajuda.tsx`: tirinhas e atalhos.
- `nucleo/src/uso.rs`: contagem, com gravação atômica, campos desconhecidos preservados e arquivo inválido intocado.
- Dentro do terminal, `F1` é do programa que roda nele.

## Etapas
1. **Menu e balão**, com as poses atuais, a contagem de uso e as anotações.
2. **Poses novas** e a página de animação, para aprovar.
3. **Tour completo**, "Explicar esta tela" e o convite da primeira vez.
4. **Ajuda**: uma tirinha pronta para aprovar o estilo; depois, as outras quatro.

Cada etapa termina com os testes, a conferência no app real e a instalação. Os testes cobrem: todos os alvos existem, o
tour não chama nenhum comando que grava, funciona sem repos, só com teclado, com o menu recolhido e em janela estreita.

## Fora deste plano
- Conversa livre com o lêmure: exigiria um modelo e gastaria tokens.
- Voz e som.
- Dançar no ritmo da música (etapa 4 do `PLANO-MASCOTE.md`).
