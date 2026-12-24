# Plano: site, instaladores, app em inglês e trailer horizontal

**Objetivo:** um site em português e inglês que mostre o ButureGit e já tenha os botões de download prontos. Enquanto o
repositório for privado, eles dizem "Em breve"; no dia do lançamento, uma linha liga tudo.

## 1. A mensagem
**"Todas as suas IAs. Um escritório só."** · *All your AIs. One office.*

> Comande o Claude e o Antigravity e veja o Git de cada projeto desenhado na tela: branches, commits e diferenças. As IAs
> rodam pela CLI, com a conta que você já tem, sem gastar nenhum token a mais.

| O que o app dá | Como se prova |
|---|---|
| **Você comanda várias IAs** | Várias sessões abertas ao mesmo tempo, de provedoras diferentes, e a lista de quem trabalha e quem espera |
| **Você vê o Git, em vez de decorar comando** | O gráfico colorido das branches, o que mudou em verde e vermelho, e a tarefa arrastada até o commit que a resolveu |
| **Você vê todos os repositórios** | Uma tela só: o que falta commitar, enviar e revisar em cada um |
| **Você não paga duas vezes** | É a CLI de cada uma, com a sua conta. Acabou o limite de uma? Abra outra no mesmo projeto |

**O que não dizer, porque não é verdade hoje:**
- "Economiza tokens": o app não gasta a mais, mas a IA gasta o mesmo que no terminal. O certo é "nenhum token a mais".
- "As IAs conversam entre si" ou "distribui o trabalho sozinho": quem orquestra é a pessoa. O app mostra, abre e avisa.
- "Continua a mesma conversa em outra IA": a outra começa do zero. O que passa é a tarefa, com um pedido pronto.

## 2. A ideia: o site é o escritório
Cada seção é uma sala, e o Buture recebe quem chega. Os lêmures mostram o app funcionando, em vez de só enfeitar.

| Seção | O que a pessoa vê |
|---|---|
| **Recepção** | A frase acima, o Buture com os olhos seguindo o mouse e o botão de download |
| **Sala das IAs** | A pessoa clica em Claude ou Antigravity e um lêmure senta e começa a digitar. Um deles levanta a mão |
| **O Git desenhado** | Ao rolar a página, as branches se desenham, se separam e se juntam. Clicar num commit abre o que mudou; um post-it pode ser arrastado até ele, como no app |
| **Trailer** | O vídeo horizontal, no idioma da página. Só toca quando a pessoa clica |
| **Escritório** | Os repositórios como baias clicáveis: papel é commit, caixa é push, dormindo é projeto parado |
| **Sua conta, suas regras** | Um lêmure dorme com a placa "limite", outro assume a mesa: troque de IA sem sair do projeto |
| **O resto do trabalho** | Commit, push, tarefas, notas e documentos, sem sair do app |
| **Download** | Windows e Linux, com o sistema dela já destacado |
| **Perguntas** | Claude e Antigravity, custo, privacidade, requisitos, avisos do instalador |

## 3. Visual
- **Fluent 2**, como o app: cartões, cantos, sombras leves, azul da interface, tema claro e escuro pelo sistema.
- **Fonte:** Segoe UI de quem já tem (Windows). Ela não pode ser distribuída no site; para os outros, uma fonte livre parecida.
- **Sem logo da Microsoft nem cara de página oficial dela.** O rodapé diz que o projeto é independente.
- **Nomes das IAs só em texto**, sem os logos delas, e "não afiliado" no rodapé.
- **Som desligado ao entrar**, com um botão para ligar. Quem pede menos movimento no sistema vê tudo parado.
- Funciona no celular e só com o teclado.

## 4. Como é feito
- Pasta `site/` na raiz do repositório, separada do app: páginas estáticas, sem servidor, sem cookies e sem rastreador.
- `/` em português e `/en/` em inglês, com um botão de idioma. Os textos ficam em dois arquivos, e um teste acusa se faltar um.
- Usa os desenhos e as animações que já estão no app, sem cópias. As telas são do app real, com projetos inventados.
- Um arquivo de configuração com `disponivel: false`, a versão e os endereços do GitHub.

## 5. Download
| Sistema | Arquivo | Situação |
|---|---|---|
| Windows | instalador `.exe` | O GitHub já gera; falta gerar com as novidades |
| Debian, Ubuntu, Mint | `.deb` | Novo. Feito no GitHub, num Ubuntu 22.04: feito neste PC, poderia não abrir em sistemas mais antigos |
| Arch, CachyOS | pacote do `PKGBUILD` | Já existe; falta atualizar |

- Uma etiqueta de versão (`v0.11.0`) gera os três e cria um **rascunho** de lançamento, com a soma SHA-256 de cada arquivo.
  Publicar o rascunho é sempre um clique da pessoa dona do projeto.
- O `.deb` é instalado e aberto num Ubuntu limpo, dentro do GitHub, antes de ser aceito.
- **Privado:** quem não tem acesso vê "página não encontrada" no GitHub. Por isso o botão mostra "Em breve" até o lançamento.
- **Windows:** sem assinatura digital (que é paga), ele avisa que o autor é desconhecido. O site explica isso.

## 6. App em inglês
- São cerca de **775 textos na interface e 170 mensagens no Rust** (estimativa).
- Configurações: **Idioma** igual ao do sistema, Português ou English. Muda na hora. Datas e números acompanham.
- Inclui o Buture: tour, respostas, tirinhas da Ajuda. A voz dele já serve, porque são sílabas.
- **Os arquivos das pessoas não mudam.** `a-fazer`, `urgente` e os nomes das pastas continuam iguais no disco; só o que
  aparece na tela é traduzido. Assim, um projeto aberto em dois idiomas não se quebra.
- O `LEIA-ME-IA.md` ganha uma versão em inglês só para instalações novas em inglês.
- Um teste falha se um texto existir só em um idioma. Outro passa pelas telas em inglês procurando português.

## 7. Trailer para o site
- **1920×1080, 30 s, em português e inglês**, remontado para a horizontal: o Buture de um lado e a cena do outro, não um
  corte do vertical. A mesma música.
- O vertical também é refeito, porque a mensagem mudou, e sai nos dois idiomas.

O roteiro novo está em `PLANO-TRAILER.md`:

| Português | English |
|---|---|
| Quantas IAs você tem abertas? | How many AIs do you have open? |
| Uma espera. Uma travou. Uma sumiu. | One waits. One froze. One is lost. |
| Esse é o ButureGit. | This is ButureGit. |
| Cada projeto é uma mesa. | Every project is a desk. |
| Cada IA, um lêmure no trabalho. | Every AI, a lemur at work. |
| Claude ou Antigravity. Você escolhe. | Claude or Antigravity. You choose. |
| Precisou de você? Levanta a mão. | Need you? They raise a hand. |
| E o Git? Você vê tudo. | And Git? You see it all. |
| Acabou o limite? Chama outra! | Hit the limit? Call another! |
| Sessões. Repositórios. Commits. Tarefas. | Sessions. Repos. Commits. Tasks. |
| Elas trabalham. Você comanda. | They work. You run the office. |
| Em breve | Coming soon |
| Só mais uma… | Just one more… |

## 8. Desenhos novos (Gemini)
O site sai sem eles, mas fica melhor com:
1. **Corrida do entregador**, com 4 passos diferentes: conserta também o app, onde ele desliza;
2. **Buture entregando uma caixa** para quem olha, para a seção de download;
3. **Fachada do prédio à noite**, larga, para o topo do site e a imagem que aparece ao compartilhar o link;
4. **Buture soterrado de janelas de terminal**, para o começo do trailer;
5. **Um lêmure dormindo com a placa "limite"** e outro puxando a cadeira.

## 9. Antes do site: as IAs de verdade
O app reconhece e abre cinco ferramentas, mas nem todas foram usadas de verdade:

| Ferramenta | Situação em 24/12/2026 |
|---|---|
| **Claude Code** | Testado de verdade, com o aviso "esperando você" |
| **Antigravity CLI** (`agy` 1.6.3) | Os comandos que o app usa existem nesta versão. Falta um teste completo e o aviso "esperando você" |
| Codex, Gemini CLI, OpenCode | Nunca testados. Continuam no app, mas **fora do site** até alguém testar |

- Antigravity: abrir, mandar uma tarefa, retomar e fechar, num projeto temporário. Gasta alguns tokens, então só com o ok
  da pessoa.
- Aviso "esperando você": o `agy` tem uma tela que mostra o que espera a pessoa. Descobrir de onde ele tira isso e usar, só
  lendo. Se não der para saber com certeza, o site diz que o aviso é só do Claude.
- **Opcional, combina com a mensagem:** ver de 2 a 4 sessões lado a lado na mesma tela.

## 10. Ordem
1. **IAs de verdade** (seção 9), porque são a promessa principal.
2. **App em inglês**, porque as telas do site e do trailer em inglês saem dele.
3. **Instaladores** `.deb` e `.exe`, gerados e testados no GitHub.
4. **Trailers** novos, vertical e horizontal, nos dois idiomas, para aprovar.
5. **Site** em `site/`, para ver no próprio computador antes de publicar.
6. **Lançamento**, quando a pessoa dona do projeto quiser: a lista abaixo.

## 11. Antes de abrir o repositório
- Procurar senhas, e-mails e dados pessoais em **todo o histórico**, não só na versão atual.
- Escolher a **licença**: hoje não há nenhuma, e sem ela ninguém pode usar o código legalmente.
- Trocar `disponivel` para `true`, publicar o rascunho e baixar cada arquivo pelo site, como um visitante.

## 12. Em aberto
- **Onde publicar.** O GitHub Pages só aceita repositório privado em plano pago. Recomendado: deixar o site pronto e publicar
  lá, de graça, quando o repositório abrir. Para mostrar antes, a Cloudflare Pages publica de repositório privado.
- **Licença.** MIT, se a ideia é que qualquer um use e modifique. Se o código não deve ser aberto, os instaladores podem ir
  para um repositório público só de downloads, e este continua privado.
