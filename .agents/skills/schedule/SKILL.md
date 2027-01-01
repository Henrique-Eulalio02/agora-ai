---
name: schedule
description: Lê .noodle/mise.json e escreve .noodle/orders-next.json a partir do backlog.
schedule: "Quando não houver ordens ou o backlog mudar"
---

# Schedule

1. Leia `.noodle/mise.json`. Use `noodle schema mise` e `noodle schema orders` como referência.
2. Pegue o item aberto mais antigo do backlog. Um item por vez.
3. Crie uma ordem com o `id` do item e um único estágio `do: "execute"`, `runtime: "process"`.
   Coloque o título do item e o critério de aceite no `prompt`.
4. Escreva em `.noodle/orders-next.json`. Nunca escreva em `orders.json`.
5. Sem item acionável, escreva `{"orders":[]}`.
6. Item que já falhou duas vezes não é reagendado: deixe para o humano.

Não altere código. Não peça confirmação.
