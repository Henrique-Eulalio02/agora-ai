#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
git remote set-head origin dev
cp .githooks/post-merge .git/hooks/post-merge
chmod +x .git/hooks/post-merge
[ -f todos.md ] || cp todos.exemplo.md todos.md
