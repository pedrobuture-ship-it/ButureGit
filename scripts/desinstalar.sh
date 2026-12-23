#!/bin/sh
# Remove o app. Suas tarefas, notas e configurações ficam.
set -e
dados="${XDG_DATA_HOME:-$HOME/.local/share}"
rm -f "$HOME/.local/bin/buturegit" "$dados/applications/buturegit.desktop" \
  "$dados/icons/hicolor/128x128/apps/buturegit.png" "$dados/icons/hicolor/scalable/apps/buturegit.svg"
command -v kbuildsycoca6 >/dev/null && kbuildsycoca6 >/dev/null 2>&1 || true
echo "Removido."
