#!/bin/sh
# Testes com lixeira e temporários isolados dentro de target/, sem tocar nos seus.
set -e
cd "$(dirname "$0")/.."
isolado="$PWD/target/testes"
rm -rf "$isolado"
mkdir -p "$isolado/tmp" "$isolado/xdg"
TMPDIR="$isolado/tmp" XDG_DATA_HOME="$isolado/xdg" BUTUREGIT_TESTAR_LIXEIRA=1 \
  GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 cargo test -p buturegit-nucleo "$@"
