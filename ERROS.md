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
