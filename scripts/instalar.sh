#!/bin/sh
# Prepara o clone local: hook de promoção e backlog.
set -eu
cd "$(dirname "$0")/.."
cp .githooks/post-merge .git/hooks/post-merge
chmod +x .git/hooks/post-merge
[ -f todos.md ] || cp todos.exemplo.md todos.md
