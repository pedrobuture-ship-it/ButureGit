# Plano: mascote lêmure em pixel art

Situação: o lêmure já está no app, no quadro de fala, com o ícone novo. Falta a etapa 4: por enquanto o botão direito faz
dançar num ritmo fixo, sem ouvir a música.

## Personagem
- Lêmure-de-cauda-anelada adulto, magro, com anatomia de verdade, da cintura para cima, com as duas mãos à mostra e a
  cauda aparecendo atrás.
- Pixel art detalhado, no estilo dos jogos góticos de 32 bits, em uma grade de 128x128.
- Personagem próprio, sem copiar nenhum lêmure de filme.
- Olhos de lêmure: íris âmbar e pupila preta grande, desenhados por código, seguindo o mouse.
- Polo azul-marinho com um B vermelho, calça cáqui e um relógio digital preto no pulso. Só visual: sem pontos, missões
  ou níveis.

## Animações
Nenhuma é estática: todas respiram, piscam e mexem a cauda.

| Estado | Quando | Movimento |
|---|---|---|
| Parado | nada acontecendo | respira, pisca, cauda balança devagar |
| Codando | uma IA rodando | digita sem parar num notebook preto de ponto vermelho (sem marca), com código saindo da tela |
| Ansioso | a IA está demorando | rói as unhas, aperta as mãos, cauda agitada |
| Esperando você | uma IA parou e precisa de você | acena com a mão; o clique leva até ela |
| Feliz | tarefa concluída, commit, push, favorito | braços para cima, pulinho |
| Triste | algo falhou | ombros e orelhas caídos, cauda baixa |
| Sonolento | app parado por 5 minutos | boceja, a cabeça cai, dorme abraçado à cauda |
| Dançando | música tocando e botão direito nele | de fone de DJ, mexe braços e cauda na batida |
| Apanhou | cada clique | se encolhe para o lado do golpe |
| Tonto | 5 cliques seguidos | cambaleia, com estrelas em volta |

## Como os desenhos são feitos
1. O Gemini desenha o lêmure parado (aprovação). As outras poses são edições dele, para ser sempre o mesmo bicho:
   de 2 a 4 poses-chave por estado.
2. `ferramentas/mascote/pixel.py` tira o fundo, reduz para a grade de pixels e aplica a paleta fixa de
   `paleta.txt`, tirada do desenho aprovado. Assim todos os quadros têm a mesma escala e as mesmas cores.
3. `pixel.py atlas` junta as poses aprovadas (`ferramentas/mascote/arte/`) em `src/lemure/poses.png`.
4. Olhos, piscada, respiração e cauda são feitos na hora por `src/lemure/animacao.ts`: nada é baixado nem gerado enquanto
   o app roda, e não gasta tokens. `ferramentas/mascote/pagina.sh saida.html` monta a página de aprovação com o mesmo
   código.

## Dançar no ritmo
- Botão direito: o app escuta o som que está saindo do computador (não o microfone) e acha a batida.
- Só mede a força do som, na hora. Não grava, não guarda e não envia nada.
- Linux pelo PipeWire, Windows pelo WASAPI; o código fica em `nucleo/src/plataforma/`.
- Sem som tocando, ele dá de ombros. Para com outro botão direito ou depois de 10 segundos de silêncio.

## Etapas
1. Lêmure parado, para aprovar.
2. Poses de todos os estados e uma página com as animações, para aprovar.
3. Troca no app, com os modos Animado, Calmo e Desligado e o respeito a "reduzir movimento" do sistema.
4. Dança com a música.
5. Ícone do app com o close do rosto, fundo azul escuro (`ferramentas/mascote/arte/icone.png`).
