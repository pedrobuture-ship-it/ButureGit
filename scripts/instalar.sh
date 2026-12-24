#!/bin/sh
# Compila e instala só para o seu usuário, sem sudo.
set -e
cd "$(dirname "$0")/.."
npm ci --silent
npx tauri build --no-bundle
dados="${XDG_DATA_HOME:-$HOME/.local/share}"
install -Dm755 target/release/buturegit "$HOME/.local/bin/buturegit"
install -Dm644 src-tauri/icons/128x128.png "$dados/icons/hicolor/128x128/apps/buturegit.png"
install -Dm644 src-tauri/icons/icone.svg "$dados/icons/hicolor/scalable/apps/buturegit.svg"
mkdir -p "$dados/applications"
# Caminho completo: o menu nem sempre tem ~/.local/bin no PATH.
sed "s|^Exec=.*|Exec=\"$HOME/.local/bin/buturegit\"|" empacotamento/buturegit.desktop > "$dados/applications/buturegit.desktop"
# O KDE só relê o ícone quando o atalho muda; sem isto a barra de tarefas pode ficar sem ícone.
echo "X-ButureGit-Instalado=$(date +%s)" >> "$dados/applications/buturegit.desktop"
command -v kbuildsycoca6 >/dev/null && kbuildsycoca6 >/dev/null 2>&1 || true
echo "Instalado. Procure por ButureGit no menu."
