# Mural de erros

Erros já cometidos neste projeto. Leia antes de começar uma tarefa. As regras de uso estão no [AGENTS.md](AGENTS.md).

<!-- Modelo:

## E000 — Título curto
- **Data:** AAAA-MM-DD
- **Ocorrências:** 1
- **Sintoma:** o que se viu
- **Causa:** por que aconteceu
- **Correção:** o que foi feito
- **Regra:** o que fazer para não repetir
- **Verificação:** teste:src/arquivo.test.ts   (o nome do teste contém [E000]) ou ci:nome-do-job
- **Reincidência:** AAAA-MM-DD, por que a proteção falhou e qual é a barreira nova   (uma linha por repetição)
-->

## E001 — Check de dependências sem o Dependency graph
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** o job `dependencias` falhou com `Forbidden` nos PRs #1 e #2.
- **Causa:** o workflow foi criado sem que o Dependency graph estivesse ligado no repositório.
- **Correção:** Dependency graph ligado nas configurações do GitHub.
- **Regra:** ao adicionar um check que depende de uma configuração do GitHub, confirme a configuração antes.
- **Verificação:** ci:dependencias

## E002 — Remoção frágil de comentários no validador do mural
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** o CodeQL barrou o PR #3 com um alerta de gravidade alta em `scripts/erros.ts`.
- **Causa:** os comentários eram removidos com uma expressão regular, que deixava passar um comentário sem fechar.
- **Correção:** o texto é dividido nos marcadores, e um comentário sem fechar vira um problema relatado.
- **Regra:** não use expressão regular para limpar HTML ou comentários; trate também o marcador sem fechar.
- **Verificação:** teste:scripts/erros.test.ts

## E003 — Código com comentários por causa de um clone desatualizado
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** os agents da v1 das notas escreveram comentários em `src/`, e o usuário precisou apontar.
- **Causa:** a tarefa começou sem `git fetch`, a partir de uma `dev` anterior à regra que proíbe comentários.
- **Correção:** comentários removidos, e a branch foi atualizada com a `origin/dev`.
- **Regra:** rode `git fetch` e parta da `origin/dev` atual antes de ler as regras e começar uma tarefa.
- **Verificação:** ci:testes
