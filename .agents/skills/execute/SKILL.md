---
name: execute
description: Implementa um item do backlog, testa, revisa e entrega no worktree.
schedule: "Quando um item do backlog estiver pronto para implementação"
---

# Execute

0. **Leia** o `AGENTS.md` e o `ERROS.md`.
1. **Worktree.** Nunca edite arquivos na raiz. Se ainda não estiver em `.worktrees/`, crie um com `noodle worktree create <nome>`.
2. **Escopo.** Faça só o que o item pede.
3. **Implemente** com testes que verifiquem o resultado, não a implementação.
4. **Verifique** com `npm ci && npm run check`. Depois use a funcionalidade pelo terminal,
   como manda a seção "Como testamos" do `AGENTS.md`. Se falhar, conserte e repita. Não faça commit com falha.
5. **Revise.** Antes do commit, dispare um subagente novo, sem o seu histórico, para revisar o diff
   contra o item, o `AGENTS.md` e o `ERROS.md`. Corrija o que for bug ou fuga de escopo e rode o passo 4 de novo.
6. **Commit** no formato Conventional Commits.
7. **Encerre** com `noodle event emit --session $NOODLE_SESSION_ID stage_yield --payload '{"message":"<resumo, comandos rodados no terminal e resultado>"}'`.
   O merge é do noodle: não rode `git merge` nem `git push`.

Nunca altere `.github/`, `.githooks/`, `.agents/`, `scripts/`, `adapters/`, `AGENTS.md`, `CLAUDE.md` ou `.noodle.toml`,
e nunca enfraqueça um teste para o CI passar. Se a tarefa exigir isso, pare e explique.
