# Como o noodle funciona

O noodle é um laço que lê o estado do projeto, decide o que fazer e abre sessões de agente.

| Peça | O que é | Neste repositório |
|---|---|---|
| Skill | Arquivo markdown que diz como fazer algo. Com o campo `schedule`, o noodle pode agendá-la | `.agents/skills/` |
| Backlog | A fila de trabalho | `todos.md` |
| Adapter | Scripts que leem e atualizam o backlog | `adapters/` |
| Mise | Fotografia do estado: backlog, agentes ativos, histórico | `.noodle/mise.json` |
| Order | O plano de trabalho, com um ou mais estágios | `.noodle/orders.json` |
| Worktree | Cópia isolada do repositório para cada tarefa | `.worktrees/` |

Ciclo: mise → o agente `schedule` escreve a ordem → o agente `execute` trabalha no worktree →
merge em `dev` → o hook abre o PR → o CI decide se entra na `main`.

A revisão fica **dentro** do `execute`: o noodle faz o merge ao fim de cada estágio com commits,
então um estágio de revisão posterior chegaria depois do merge.
