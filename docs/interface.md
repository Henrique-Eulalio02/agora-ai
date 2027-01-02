# Interface

A tela segue a organização do Obsidian, sempre escura e com roxo como cor secundária.

## Pesquisa

| Elemento | No Obsidian | Aqui |
|---|---|---|
| Faixa de ícones | Ações na borda esquerda | Nova nota, abrir nota, grafo, conversa e comandos |
| Lateral esquerda | Arquivos, busca e tags em abas | Igual, sem pastas, porque o vault é plano |
| Abas | Várias notas abertas, com nova aba | Igual, sem divisão da tela |
| Cabeçalho da nota | Voltar, avançar e modo de visualização | Igual; o segundo modo mostra o markdown original |
| Nota | Título, propriedades e leitura formatada | Igual, com `criado` e `tags` |
| Lateral direita | Sumário dos headings | Sumário e conversa, em guias |
| Seletor rápido e comandos | `Ctrl/Cmd+O` e `Ctrl/Cmd+P` | Igual |
| Grafo | Notas ligadas por links e tags | Notas ligadas por tags |
| Barra de status | Palavras e caracteres | Igual |

- **Medidas:** grade de 4 px, textos da interface de 12 a 15 px, nota com 16 px e cantos de 4 a 12 px, como na [documentação do Obsidian](https://docs.obsidian.md/Reference/CSS+variables/CSS+variables).
- **Cores:** os cinzas do Obsidian com um leve tom violeta. Roxo só em ação principal, seleção, links, tags e destaques da busca.
- **Referência visual:** os painéis escuros do artigo [Designing Modern UI/UX](https://fireart.studio/blog/designing-modern-ui-ux/), usados na tela inicial.

## Marca

As imagens ficam em `web/assets/`: `icone.svg` é o ícone da aba do navegador (com `icone.png` de reserva), `marca.svg` fica na faixa e `logo.svg` aparece na tela inicial. Um arquivo novo precisa entrar na lista de `src/servidor/estaticos.ts` para ser servido.

## Links e tags

- `[[Título]]` abre a nota, com preferência pelo título exato. `[[Título#Seção]]` abre na seção, e `[[#Seção]]` fica na mesma nota.
- Uma busca iniciada por `#` lista todas as notas com a tag. As outras buscas mostram até 10 trechos.

## Editar e excluir

- **Editar** abre a nota no mesmo editor da nota nova. Se o editor visual fosse reescrever trechos como HTML, rodapés ou fórmulas, a edição abre no modo fonte.
- Se a nota mudou no disco, o texto em edição continua na tela e pode ser salvo como nota nova.
- **Adicionar à nota**, nas respostas da conversa, acrescenta a resposta ao fim da edição, já marcada para mudar de lugar. Nada é gravado até salvar.
- **Excluir** pede confirmação e move a nota para `.agora/lixeira/` no vault. Para restaurar, mova o arquivo de volta.
- Mudar o título não atualiza os `[[links]]` de outras notas.

## Mover blocos e seções

Na edição, as setas **Subir** e **Descer** da barra mudam de lugar o trecho onde está o cursor.

- Parágrafo, lista, tabela, diagrama e outros blocos andam um bloco por vez.
- Um título leva a seção inteira, com as subseções, e pula as seções vizinhas do mesmo nível.
- Uma seleção que passa por vários blocos move todos juntos. O que foi movido fica marcado até o próximo clique.
- No modo fonte funciona igual, sobre o markdown.

## Diagramas

Blocos `mermaid` e `svg` aparecem desenhados na leitura da nota e na conversa, ao fim da resposta. **Ver código** alterna para o texto e **Ampliar** abre o diagrama em tela maior. Se o código tiver erro, a tela mostra o código e avisa.

## Conversa

Fica na lateral direita. Com uma nota ou o questionário dela aberto, a conversa é sobre essa nota; nas outras telas, é geral e não vê as notas.

- Cada nota tem a sua conversa. Trocar de nota não interrompe uma resposta em andamento.
- `Enter` envia e `Shift+Enter` quebra a linha. O botão de enviar vira "Parar" durante a resposta.
- Se a resposta falha no meio, o texto parcial continua visível, com a opção de tentar de novo.
- As conversas ficam só na memória da página: recarregar apaga todas.

## Questionário

O botão **Questionário**, no cabeçalho da nota, abre uma aba própria.

- São 5, 10 ou 15 perguntas de múltipla escolha, uma por vez. A correção e a explicação aparecem ao conferir.
- No fim, a tela mostra os acertos e o que revisar, e permite refazer só as perguntas erradas.
- As respostas resistem à troca de abas, mas não a fechar a aba ou recarregar a página.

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
| `Ctrl/Cmd+J` | Conversar |
| `Alt+N` | Nova nota |
| `Ctrl/Cmd+B`, `I`, `U` | Negrito, itálico, sublinhado |
| `Ctrl/Cmd+Shift+X`, `H` | Riscado, realce |
| `Ctrl/Cmd+K` | Link |
| `Ctrl/Cmd+Alt+0` a `3` | Texto normal, títulos 1 a 3 |
| `Ctrl/Cmd+Shift+7`, `8`, `9` | Lista numerada, tópicos, tarefas |
| `Alt+Shift+↑`, `Alt+Shift+↓` | Subir e descer o bloco ou a seção |
| `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` | Desfazer, refazer |
| `Tab`, `Shift+Tab` | Recuar e voltar o item da lista |

## Licença dos ícones

`web/icones.ts` contém desenhos do [Lucide](https://lucide.dev). O texto completo está em [licenca-lucide.txt](licenca-lucide.txt).
