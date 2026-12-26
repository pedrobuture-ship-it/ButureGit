#!/bin/sh
# Monta o site e manda para o repositório que a Cloudflare publica.
# Uso: ./scripts/publicar-site.sh <clone do ButureGit-site> [--com-trailer]
set -e
[ -d "$1/.git" ] || { echo "Uso: $0 <clone do ButureGit-site> [--com-trailer]" >&2; exit 1; }
destino=$(cd "$1" && pwd)
cd "$(dirname "$0")/.."
case "$destino" in "$PWD"|"$PWD"/*) echo "O clone precisa ficar fora deste repositório." >&2; exit 1;; esac
if [ "$2" = "--com-trailer" ]; then npm run --silent site:gerar; else SEM_TRAILER=1 npm run --silent site:gerar; rm -rf site/publico/video; fi
rm -rf "$destino/publico"
cp -r site/publico "$destino/publico"
cp LICENSE.md src/fontes/LICENSE-Selawik.txt "$destino/"
git -C "$destino" add -A publico LICENSE.md LICENSE-Selawik.txt
git -C "$destino" diff --cached --quiet && { echo "Nada mudou."; exit 0; }
git -C "$destino" commit -qm "Atualiza o site"
git -C "$destino" push -q origin HEAD
echo "Enviado. A Cloudflare publica sozinha."
