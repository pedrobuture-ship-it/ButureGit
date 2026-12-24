# Plano: sons do app e do Buture

**Objetivo:** o app responde com sons suaves e curtos, que dizem algo sem cansar. O Buture ganha voz, passos e música.

## 1. Como soa
- Marimba, sinos e papel, sempre na mesma escala (dó pentatônica): dois sons juntos não desafinam.
- Quanto mais um som se repete, mais baixo ele é. O clique é o mais baixo de todos; "IA esperando", o mais alto.
- Tudo é sintetizado em `nucleo/src/sons.rs`. Não há arquivo de áudio nem download.

## 2. O que toca
| Quando | Som |
|---|---|
| Botão, aba, chave ligada ou desligada | gota de madeira, uma por gesto |
| Pergunta de confirmação, "deu certo", erro | duas notas: abertas, subindo, descendo |
| Commit, push, tarefa feita, tarefa nova, nota | três notas; subida com sopro; sinos; duas notas; riscos de lápis |
| Chegou coisa nova no fetch | três sinos descendo |
| **Uma IA passou a esperar você** | três sinos, também com a janela atrás de outra |
| Excluir, carimbar um commit, guardar um arquivo | papel; carimbo; gaveta |

## 3. O Buture
- **Fala** no tour e nas respostas do menu: uma sílaba por vogal do texto, com a entonação subindo nas perguntas.
- **Ações:** "ai!" ao ser cutucado, tontura, passos no push, papéis guardados, post-it arrancado, "opa" ao acordar.
- **Dança:** um lo-fi de quatro compassos, em laço, com ele cantarolando. Para ao parar de dançar.
- **Sozinho** ele assobia, boceja ou ri no máximo a cada 10 minutos, e só com o app em foco.

## 4. Para não irritar
- Nada toca ao passar o mouse, ao digitar, no terminal ou na abertura do app.
- Vários projetos mudando juntos fazem um som só. O "deu certo" cala quando há um som próprio.
- A saída de áudio só fica aberta enquanto há som.

## 5. Configurações
- **Sons do app** (liga e desliga tudo), **Volume** de 0 a 100%, **Sons do Buture** à parte e **Ouvir**, que testa antes de salvar.
- Mascote **Desligado** também cala o Buture; no **Calmo** ele não faz gracinhas.

## 6. Parte técnica
- `nucleo/src/sons.rs` gera as amostras; `src-tauri/src/som.rs` toca (`rodio`), numa thread própria. Não usa o áudio do
  WebKit, que no Linux dependeria de um pacote a mais. Sem placa de som, o app segue mudo, sem erro.
- `src/sons.ts` decide quando tocar. Novos sons entram na lista `NOMES`, que os testes conferem um a um.
- Para ouvir tudo em WAV: `cargo run --release -p buturegit-nucleo --example sons -- pasta`.
