#!/bin/sh
# Inicia o noodle usando o token restrito guardado no Keychain do macOS.
set -eu
cd "$(dirname "$0")/.."
GH_TOKEN=$(security find-generic-password -s estudos-noodle-token -w) || {
  echo "Token não encontrado. Veja o passo 3 do README."; exit 1; }
export GH_TOKEN
git config --local --replace-all credential.helper ""
git config --local --add credential.helper '!gh auth git-credential'
[ "$(git branch --show-current)" = "dev" ] || { echo "Mude para a branch dev."; exit 1; }
exec noodle start
