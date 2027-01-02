# Contratos entre os módulos

Os tipos ficam em `src/contratos.ts`. Estas são as regras que eles não expressam.

- **Vault:** pasta plana. Valem só os arquivos regulares `*.md` na raiz; subpastas, links simbólicos e `.agora/` são ignorados.
- **Nota:** `criado` é ISO 8601 em UTC. `corpo` é o texto do usuário, preservado byte a byte.
- **`criarNota`:** cria o vault se preciso e nunca sobrescreve um arquivo.
- **`editarNota`:** troca o arquivo de forma atômica e preserva id, `criado`, nome do arquivo e campos extras do frontmatter. Sem mudanças, não grava.
- **`excluirNota`:** move a nota para `.agora/lixeira/`, sem sobrescrever o que já está lá.
- **`lerNota`:** devolve `undefined` se o id não existir.
- **`buscar`:** sincroniza o índice e consulta, sem alterar notas. O índice guarda o texto sem as marcações de estilo de [interface.md](interface.md). Recebe `interpretar` da CLI para não depender de `src/notas`. O limite padrão é 10.
- **Resultado:** `secao` é vazia quando o texto vem antes do primeiro heading. `trecho` traz os termos entre colchetes.
- **`ErroAgora`:** erro esperado, com mensagem pronta para o usuário.
- **Índice:** ao mudar o esquema, a divisão em seções ou `interpretarNota`, aumente `VERSAO_ESQUEMA` em `src/busca/indice.ts`. Sem isso, notas inalteradas não são reindexadas.

## Inteligência artificial

O módulo `src/ia` é o único que fala com a OpenAI, pela Responses API.

- **Modelo:** `gpt-6-luna` para tudo, definido em `src/ia/modelo.ts`.
- **Chave:** `lerChave` usa a variável `OPENAI_API_KEY` ou, se ela não existir, o `.env` da raiz. A chave não vai para a tela, para mensagens nem para registros.
- **`perguntar`:** entrega o texto em trechos. A resposta só está completa se a leitura terminar sem erro; antes disso, o texto é parcial.
- **Privacidade:** todo pedido usa `store: false`. Ainda assim, a OpenAI pode manter o conteúdo por até 30 dias nos registros de abuso. O `agora ia` e a conversa geral enviam só as mensagens. Uma nota só é enviada quando o usuário pergunta sobre ela ou pede um questionário.
- **`conversar`:** recebe o histórico inteiro a cada pergunta, pois a OpenAI não o guarda. A nota vai antes do histórico, marcada como material de estudo, para o modelo não a tratar como instrução.
- **`criarQuestionario`:** usa Structured Outputs. O modelo separa a resposta certa das erradas, e o servidor sorteia a posição. Perguntas malformadas são descartadas, então podem vir menos do que o pedido.
- **Erros:** viram `ErroAgora` em português, sem repetir a mensagem original da OpenAI.
- **Testes:** usam um servidor local no lugar da OpenAI, apontado por `OPENAI_BASE_URL`. O CI não precisa de chave.

## Interface web

`npm run web` abre a tela em `http://localhost:4321`. O servidor só atende a própria máquina (`127.0.0.1`), e `AGORA_PORTA` troca a porta.

| Rota | Resposta |
|---|---|
| `GET /api/notas` | 200 `ListaNotas`, da mais nova para a mais antiga |
| `GET /api/notas/:id` | 200 `Nota`, com a versão no cabeçalho `ETag`, ou 404 `RespostaErro` |
| `PATCH /api/notas/:id` com JSON `EntradaNota` | 200 `Nota` |
| `DELETE /api/notas/:id` | 200 `NotaExcluida` |
| `POST /api/notas` com JSON `EntradaNota` | 201 `NotaCriada` |
| `GET /api/busca?q=termos` | 200 `RespostaBusca` |
| `POST /api/conversa` com JSON `EntradaConversa` | 200 com um `EventoConversa` por linha |
| `POST /api/questionario` com JSON `EntradaQuestionario`, de 1 a 20 perguntas | 200 `Questionario` |

Erros respondem `RespostaErro`: `entrada` vira 400, `conflito` 412, `ocupado` 503, `ambiente` e inesperados 500.

- **Edição:** `PATCH` e `DELETE` exigem em `If-Match` a versão recebida no `ETag`: 428 se faltar, 412 se a nota mudou no disco. Assim, uma mudança feita em outro programa nunca é sobrescrita.
- **Conversa:** a resposta é `application/x-ndjson`. Uma falha antes do primeiro trecho vem como status de erro; depois dele, como evento `erro`. Sem o evento `fim`, o texto está incompleto. Se a tela desiste, o servidor cancela o pedido à OpenAI.
- **Arquivos da tela:** `web/index.html`, `web/estilo.css` e módulos `web/*.ts`, sem testes. O servidor remove os tipos ao entregar, então `web/` importa de `src/` somente com `import type`. As bibliotecas são servidas em `/vendor/marked.js`, `/vendor/parse5.js` e `/vendor/prosemirror.js`; as duas últimas são empacotadas pelo servidor no primeiro pedido.
- **Segurança:** só aceita `Host` local, recusa `Origin` de outra origem, exige `application/json` no POST, limita o corpo a 1 MB e envia `Content-Security-Policy: default-src 'self'`.
- **Texto das notas e da IA:** a tela nunca insere HTML vindo da nota ou da OpenAI. O `marked` só separa o markdown em tokens, e a tela cria os elementos permitidos um a um.
- **Diagramas:** blocos `mermaid` e `svg` são desenhados em `/diagrama.html`, num iframe isolado, com CSP própria, sem rede e sem acesso à página. O resultado aparece como imagem. É a única página que aceita ser enquadrada, e só pelo próprio Ágora.
- **Visual:** ver [interface.md](interface.md).

Outros status: 403 para `Host` ou `Origin` recusados, 405 para método não aceito, 413 acima de 1 MB e 415 sem `application/json`.
