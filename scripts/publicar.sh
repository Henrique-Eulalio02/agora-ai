#!/bin/sh
# Roda UMA vez, com o seu login normal do gh. Envia a base e cria as proteções.
set -eu
cd "$(dirname "$0")/.."
NOME=${1:-agora-ai}

for c in git gh node npm; do
  command -v "$c" >/dev/null || { echo "Falta instalar: $c  (brew install git gh node)"; exit 1; }
done
gh auth status >/dev/null 2>&1 || gh auth login --web --git-protocol https --scopes repo,workflow
gh auth setup-git

npm install --no-audit --no-fund   # gera o package-lock.json
npm run check

[ -d .git ] || git init -q -b main
git add -A
git diff --cached --quiet || git commit -q -m "chore: base do projeto com noodle e CI"

DONO=$(gh api user --jq .login)
UID_GH=$(gh api user --jq .id)
REPO="$DONO/$NOME"
gh repo view "$REPO" >/dev/null 2>&1 || gh repo create "$REPO" --public
git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$REPO.git"
git push -u origin main
git switch -c dev
git push -u origin dev

gh api -X PATCH "repos/$REPO" -f default_branch=dev \
  -F allow_auto_merge=true -F allow_merge_commit=true -F delete_branch_on_merge=false >/dev/null
git remote set-head origin dev   # o noodle descobre por aqui onde fazer o merge

gh api -X PUT "repos/$REPO/actions/permissions/workflow" \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false >/dev/null
gh api -X PUT "repos/$REPO/vulnerability-alerts" >/dev/null
echo '{"security_and_analysis":{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"}}}' |
  gh api -X PATCH "repos/$REPO" --input - >/dev/null

# Ambiente que exige o seu clique quando o PR mexe em arquivos protegidos.
printf '{"prevent_self_review":false,"reviewers":[{"type":"User","id":%s}]}' "$UID_GH" |
  gh api -X PUT "repos/$REPO/environments/revisao-humana" --input - >/dev/null

gh api -X POST "repos/$REPO/rulesets" --input - >/dev/null <<JSON
{"name":"proteger-main","target":"branch","enforcement":"active","bypass_actors":[],
 "conditions":{"ref_name":{"include":["refs/heads/main"],"exclude":[]}},
 "rules":[
  {"type":"deletion"},{"type":"non_fast_forward"},
  {"type":"pull_request","parameters":{"required_approving_review_count":0,"dismiss_stale_reviews_on_push":false,"require_code_owner_review":false,"require_last_push_approval":false,"required_review_thread_resolution":false}},
  {"type":"required_status_checks","parameters":{"strict_required_status_checks_policy":false,"required_status_checks":[
    {"context":"testes","integration_id":15368},{"context":"dependencias","integration_id":15368},
    {"context":"codeql","integration_id":15368},{"context":"guarda","integration_id":15368}]}},
  {"type":"code_scanning","parameters":{"code_scanning_tools":[{"tool":"CodeQL","security_alerts_threshold":"high_or_higher","alerts_threshold":"errors"}]}}
 ]}
JSON

gh api -X POST "repos/$REPO/rulesets" --input - >/dev/null <<'JSON'
{"name":"proteger-dev","target":"branch","enforcement":"active","bypass_actors":[],
 "conditions":{"ref_name":{"include":["refs/heads/dev"],"exclude":[]}},
 "rules":[{"type":"deletion"},{"type":"non_fast_forward"}]}
JSON

sh scripts/instalar.sh
echo "Pronto: https://github.com/$REPO"
