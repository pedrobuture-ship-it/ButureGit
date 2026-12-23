# ButureGit

App desktop (Tauri 2 + Rust + React 19 + Fluent UI 9). Plano aprovado em `PLANO.md`; uso em `README.md`.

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
- Testar só com repositórios temporários. Nunca rodar pull ou push nos repos reais em testes.
- Antes de concluir: `./scripts/testar.sh`, `npx playwright test` e `cargo clippy --all-targets`.

## Conferir o app real
`npx tauri build --debug --no-bundle --features captura`, depois rodar o binário com
`BUTUREGIT_CONFIG`, `BUTUREGIT_DADOS` temporários e `BUTUREGIT_ROTEIRO` (formato em `src-tauri/src/captura.rs`).
