# Plano: trailer do ButureGit (Reels)

**Objetivo:** em 30 segundos, quem programa se reconhece no problema, entende o app e quer rever. O Buture apresenta tudo.

**Formato:** vertical 1080×1920, 30 quadros por segundo, 30 s, em português. Funciona sem som, pelas legendas.

## 1. A ideia
**"Quantas IAs você tem abertas?"** O Buture pergunta, a tela se enche de terminais e o escritório coloca cada IA na sua
mesa. No fim ele abre "só mais uma…", e o vídeo recomeça na pergunta.

A primeira versão, "Você esqueceu um push.", foi gravada e descartada: falava de Git, e o centro do app é comandar várias
IAs, de provedoras diferentes, e ver o Git de cada projeto na mesma tela.

## 2. O que prende
- **Ritmo:** música a 120 bpm. Cada batida dura 15 quadros exatos, e todo corte, texto e som cai em uma delas.
- **Troca de imagem:** a cada 0,5 a 2 s, com movimento dentro de cada cena.
- **Tensão e alívio:** a bagunça se acumula (papéis, caixas) e some de uma vez, com som de recompensa.
- **Silêncio antes das melhores partes:** a música some por meia batida antes da virada (4 s) e da piada (20 s).
- **Piada no meio:** aos 20 s, quando a atenção cai, alguém cutuca o Buture.

## 3. Roteiro
| Tempo | Na tela | Fala do Buture (legenda) | Som |
|---|---|---|---|
| 0–2 | Rosto enorme, depois o dedo apontado para quem assiste | **Quantas IAs você tem abertas?** | "opa", batida seca |
| 2–4 | Terminais abrindo um em cima do outro, até tapar o Buture | *Uma espera. Uma travou. Uma sumiu.* | janelas empilhando, tudo subindo |
| 4–6 | Os terminais voam cada um para uma baia, e o escritório acende | **Esse é o ButureGit.** | silêncio curto, sopro, entra a música |
| 6–8 | De baia em baia, uma cor por projeto | Cada projeto é uma mesa. | uma nota por baia |
| 8–10 | Zoom num lêmure digitando na baia dele | Cada IA, um lêmure no trabalho. | teclas no ritmo |
| 10–12 | Tela real: **Nova sessão**, escolher a ferramenta, abrir. Selo "nenhum token a mais" | Claude ou Antigravity. Você escolhe. | um clique por nome, sinos |
| 12–14 | Sala de reunião digitando; uma levanta a mão e a tela para nela | Precisou de você? Levanta a mão. | sino "IA esperando" sozinho |
| 14–17 | **O Git se desenha:** linhas coloridas crescem, se separam e se juntam, com um lêmure correndo por cima. Um commit abre e mostra o verde e o vermelho na tela real | E o Git? Você vê tudo. | uma nota por commit, subindo |
| 17–20 | Um lêmure cai no sono com a placa "limite"; outro empurra a cadeira e assume | Acabou o limite? Chama outra! | bocejo, cadeira, sinos |
| 20–22 | Um cursor cutuca o Buture, que fica tonto. Música cortada | **Ai!** | silêncio, "ai!", tontura |
| 22–26 | Festa: todos dançam e as telas passam na batida | *Sessões. Repositórios. Commits. Tarefas.* | música cheia |
| 26–28,5 | Buture ao centro, nome do app e **"Em breve"** | Elas trabalham. Você comanda. | acorde final |
| 28,5–30 | Ele abre mais um terminal, olhando para a câmera | Só mais uma… | clique; emenda no início |

## 4. Voz e música
- **Voz:** a do próprio app, em sílabas, com a boca mexendo e a legenda palavra por palavra. É a marca dele, não
  depende de locutor e serve para outros idiomas: basta trocar a legenda.
- **Música:** composta por nós com o sintetizador do app, então não há licença de terceiros. A da dança tem 75 bpm, é
  calma demais para o trailer; faço uma versão a 120 bpm na mesma escala, para os sons do app encaixarem como notas.
- **Volume final:** −14 LUFS, com a música baixando quando ele fala.

## 5. Visual
- **Pixel art grande e nítida**, sempre ampliada em múltiplos inteiros. Fundo azul-noite do escritório.
- **Texto:** branco, bem grande, uma palavra em amarelo por frase. No máximo 6 palavras por vez.
- **Áreas livres:** nada importante nos 220 px de cima, nos 420 de baixo e nos 120 da direita, onde ficam os botões do Instagram.
- **Telas do app:** gravadas de verdade, só com projetos de demonstração. Nenhum repositório, nome ou conversa sua.
- **Sem logos de outras marcas.** As IAs aparecem só pelo nome, e só as que foram testadas de verdade.
- **Sem piscar forte:** no máximo um clarão por segundo, por causa de quem tem fotossensibilidade.

## 6. O que já existe e o que falta
| Já temos | Falta criar |
|---|---|
| 18 expressões do Buture, com fala, dança e apontar | Rosto grande do Buture, com a boca que abre |
| Escritório, baias, sala de reunião, 12 cores de roupa | Corrida do entregador, com 4 passos bem diferentes |
| 28 sons (com a música da dança) e a voz | Música a 120 bpm, com virada e final |
| Projetos de demonstração | Gravações das telas na vertical |

O rosto e o dedo apontado saíram do Gemini. A corrida usa o desenho atual do entregador, com as pernas animadas no
próprio vídeo; no app ele ainda desliza.

## 7. Produção
1. **Roteiro** e chamada final.
2. **Desenhos** novos no Gemini, para você aprovar.
3. **Música e vozes**, para você ouvir.
4. **Rascunho animado** dos 30 s, sem acabamento, para acertar o ritmo.
5. **Versão final**, com conferência quadro a quadro das legendas e do volume.
6. **Entrega:** vídeo, capa e legenda do post. Extra: corte de 15 s (0–6, 13–17, 20–22 e final).

O vídeo é desenhado em uma página comum (canvas) e montado com o `ffmpeg`, na pasta irmã `ButureGit-trailer`, fora do
repositório do app. Não foi preciso instalar o Remotion. Nada é publicado: quem posta é a pessoa dona do projeto.

## 8. Decidido e em aberto
- **Decidido:** o lêmure se chama **Buture** e a chamada final é **"Em breve"**.
- **Ganchos reserva**, para testar outro começo sem refazer o resto: "Sua IA está te esperando." e "Acabou o limite.
  E agora?"
