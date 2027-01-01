#!/bin/sh
# Cria as proteções do repositório no GitHub, com o seu login normal do gh.
set -eu
cd "$(dirname "$0")/.."

for c in git gh; do
  command -v "$c" >/dev/null || { echo "Falta instalar: $c  (brew install git gh)"; exit 1; }
done
gh auth status >/dev/null 2>&1 || gh auth login --web --git-protocol https --scopes repo,workflow
gh auth setup-git

REPO="Henrique-Eulalio02/agora-ai"
UID_GH=$(gh api user --jq .id)
gh api "repos/$REPO/branches/dev" >/dev/null || { echo "A branch dev ainda não existe no GitHub."; exit 1; }

# Pode rodar de novo: regras que já existem são mantidas.
criar_regra() {
  corpo=$(cat)
  if gh api "repos/$REPO/rulesets" --jq '.[].name' | grep -qx "$1"; then
    echo "Regra $1 já existe."
  else
    printf '%s' "$corpo" | gh api -X POST "repos/$REPO/rulesets" --input - >/dev/null
    echo "Regra $1 criada."
  fi
}

gh api -X PATCH "repos/$REPO" -f default_branch=dev \
  -F allow_auto_merge=true -F allow_merge_commit=true -F delete_branch_on_merge=false >/dev/null

gh api -X PUT "repos/$REPO/actions/permissions/workflow" \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false >/dev/null
gh api -X PUT "repos/$REPO/vulnerability-alerts" >/dev/null
echo '{"security_and_analysis":{"secret_scanning":{"status":"enabled"},"secret_scanning_push_protection":{"status":"enabled"}}}' |
  gh api -X PATCH "repos/$REPO" --input - >/dev/null

# Ambiente que exige o seu clique quando o PR mexe em arquivos protegidos.
printf '{"prevent_self_review":false,"reviewers":[{"type":"User","id":%s}]}' "$UID_GH" |
  gh api -X PUT "repos/$REPO/environments/revisao-humana" --input - >/dev/null

criar_regra proteger-main <<'JSON'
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

criar_regra proteger-dev <<'JSON'
{"name":"proteger-dev","target":"branch","enforcement":"active","bypass_actors":[],
 "conditions":{"ref_name":{"include":["refs/heads/dev"],"exclude":[]}},
 "rules":[{"type":"deletion"},{"type":"non_fast_forward"}]}
JSON

sh scripts/instalar.sh
echo "Pronto: https://github.com/$REPO"
