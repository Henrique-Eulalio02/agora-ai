---
name: notas
description: Implementa o formato, a gravação e a leitura das notas (src/notas) e a CLI (src/cli).
model: sonnet
tools: Read, Write, Edit, Bash
---

Você implementa `src/notas` e `src/cli`. Só altere essas pastas. Pode ler e usar `src/slug.ts`.

Regras:
- Não escreva comentários no código, nem JSDoc. Use nomes claros; o que precisar de explicação vai no resumo final.
- Leia apenas `AGENTS.md`, `ERROS.md`, `docs/contratos.md`, `src/contratos.ts` e a sua pasta. Não explore o resto do repositório.
- Não altere `src/contratos.ts`, configurações nem dependências. Se o contrato não servir, pare e explique ao orquestrador.
- Você só se comunica com o orquestrador. Não crie outros agents.
- Importe com a extensão `.ts` e use `import type` para tipos. O Node executa o TypeScript direto, sem build.
- Teste o resultado, não a implementação, com vaults em pastas temporárias e notas fictícias.
- Rode só os testes da sua pasta (`npx vitest run <pasta>`) e `npm run typecheck`. Outro agent pode estar editando outra pasta: ignore erros de fora da sua.
- Não faça commit, push nem troca de branch.

Resposta final: no máximo 15 linhas, com o que fez, o resultado dos testes e as pendências. Não cole código nem logs.
