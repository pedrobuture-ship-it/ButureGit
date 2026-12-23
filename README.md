# ButureGit

Painel dos repositórios Git da máquina, com tarefas e anotações por projeto, no estilo do Windows 11.

## Instalar (CachyOS / Arch)

```sh
./scripts/instalar.sh          # só para o seu usuário, sem sudo
# ou, como pacote do sistema:
cd empacotamento && makepkg -si
```

`./scripts/desinstalar.sh` remove o app instalado pelo primeiro método. Seus dados ficam.

## O que faz

- Acha os repositórios nas pastas configuradas e mostra commits, alterações, o que falta enviar e o que está parado.
- Tarefas (prioridade, status, prazo, branch) e notas em Markdown, com imagens (Ctrl+V, arrastar ou escolher).
- **Copiar para IA**: um pedido pronto apontando para os arquivos.
- Fetch, pull (só avanço direto) e push (sem `--force`), com confirmação em pull e push.
- Issues e PRs pelo GitHub CLI (`gh`), quando o remoto é do GitHub.
- Busca, favoritos, repos ocultos e backup em `.zip`.

## Onde ficam as coisas

| O quê | Linux | Windows |
|---|---|---|
| Tarefas e notas | `Documentos/ButureGit/dados/` | `Documentos\ButureGit\dados\` |
| Configurações | `~/.config/buturegit/` | `%APPDATA%\ButureGit\` |

Os dados existem só no seu computador (`dados/` está no `.gitignore`).

## Segurança

- A varredura só lê os repositórios. Eles só mudam quando você clica em Fetch, Pull ou Push.
- O `core.fsmonitor` dos repositórios é desligado na leitura. Outras configurações de um repositório
  (filtros, por exemplo) ainda podem executar programas, como em qualquer ferramenta Git:
  oculte repositórios em que você não confia.
- "Sem push" compara com o último fetch.

## Desenvolver

```sh
npm ci
npx tauri dev             # app com recarga automática
./scripts/testar.sh       # testes do núcleo, em pastas temporárias
npx playwright test       # testes da interface, com dados simulados
```

## Windows

O código específico está em `nucleo/src/plataforma/windows.rs`. O workflow `.github/workflows/windows.yml`
roda os testes do núcleo e gera o instalador (manualmente, na aba Actions, ou ao criar uma tag `v*`).
**O instalador ainda não foi testado em um Windows de verdade**: nunca foi instalado nem aberto.

## Fonte

Selawik, da Microsoft, sob a SIL Open Font License (`src/fontes/LICENSE-Selawik.txt`).
