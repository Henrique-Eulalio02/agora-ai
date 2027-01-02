# Interface

A tela segue a organização do Obsidian, sempre escura e com roxo como cor secundária.

## Pesquisa

| Elemento | No Obsidian | Aqui |
|---|---|---|
| Faixa de ícones | Ações na borda esquerda | Nova nota, abrir nota, grafo e comandos |
| Lateral esquerda | Arquivos, busca e tags em abas | Igual, sem pastas, porque o vault é plano |
| Abas | Várias notas abertas, com nova aba | Igual, sem divisão da tela |
| Cabeçalho da nota | Voltar, avançar e modo de visualização | Igual; o segundo modo mostra o markdown original |
| Nota | Título, propriedades e leitura formatada | Igual, com `criado` e `tags` |
| Lateral direita | Sumário dos headings | Igual |
| Seletor rápido e comandos | `Ctrl/Cmd+O` e `Ctrl/Cmd+P` | Igual |
| Grafo | Notas ligadas por links e tags | Notas ligadas por tags |
| Barra de status | Palavras e caracteres | Igual |

- **Medidas:** grade de 4 px, textos da interface de 12 a 15 px, nota com 16 px e cantos de 4 a 12 px, como na [documentação do Obsidian](https://docs.obsidian.md/Reference/CSS+variables/CSS+variables).
- **Cores:** os cinzas do Obsidian com um leve tom violeta. Roxo só em ação principal, seleção, links, tags e destaques da busca.
- **Referência visual:** os painéis escuros do artigo [Designing Modern UI/UX](https://fireart.studio/blog/designing-modern-ui-ux/), usados na tela inicial.

## Links e tags

- `[[Título]]` abre a nota, com preferência pelo título exato. `[[Título#Seção]]` abre na seção, e `[[#Seção]]` fica na mesma nota.
- Uma busca iniciada por `#` lista todas as notas com a tag. As outras buscas mostram até 10 trechos.

## Texto formatado

O texto é editado já formatado e gravado em markdown. O que o markdown não tem usa marcações restritas:

| Formatação | Como fica no arquivo |
|---|---|
| Negrito, itálico, riscado, código | `**a**`, `*a*`, `~~a~~`, `` `a` `` |
| Realce | `==a==` |
| Sublinhado | `<u>a</u>` |
| Cor, fonte, tamanho | `<span style="color:#ff8087">`, `font-family:Georgia`, `font-size:20px` |

- **Permitidos:** `u`, `mark`, `b`, `strong`, `i`, `em`, `s`, `del`, `strike`, `br` e `span` com só essas três propriedades, nos valores de `web/estilos.ts`. Qualquer outro HTML aparece como texto.
- **Colagem:** a formatação de páginas, documentos e markdown é mantida. Cores neutras, fonte e tamanho predominantes do original viram o padrão da tela, para o texto continuar legível no fundo escuro. `Ctrl/Cmd+Shift+V` cola sem formatação.
- **Segurança:** o HTML colado é lido pelo `parse5`, sem passar pelo leitor do navegador, e remontado só com o que o editor permite.
- **Fonte:** `Ctrl/Cmd+E` mostra o markdown da nota nova, que também pode ser editado.
- **Quebras:** uma quebra simples de linha no arquivo também aparece como quebra na leitura.
- **Não é mantido:** linhas em branco repetidas, pois o markdown não as representa.

## Atalhos

| Atalho | Ação |
|---|---|
| `Ctrl/Cmd+O` | Abrir nota |
| `Ctrl/Cmd+P` | Comandos |
| `Ctrl/Cmd+E` | Alternar leitura e fonte |
| `Ctrl/Cmd+S` ou `Ctrl/Cmd+Enter` | Salvar a nota nova |
| `Ctrl/Cmd+Shift+F` | Buscar |
| `Alt+N` | Nova nota |
| `Ctrl/Cmd+B`, `I`, `U` | Negrito, itálico, sublinhado |
| `Ctrl/Cmd+Shift+X`, `H` | Riscado, realce |
| `Ctrl/Cmd+K` | Link |
| `Ctrl/Cmd+Alt+0` a `3` | Texto normal, títulos 1 a 3 |
| `Ctrl/Cmd+Shift+7`, `8`, `9` | Lista numerada, tópicos, tarefas |
| `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` | Desfazer, refazer |
| `Tab`, `Shift+Tab` | Recuar e voltar o item da lista |

## Licença dos ícones

`web/icones.ts` contém desenhos do [Lucide](https://lucide.dev). O texto completo está em [licenca-lucide.txt](licenca-lucide.txt).
