# Contratos entre os módulos

Os tipos ficam em `src/contratos.ts`. Estas são as regras que eles não expressam.

- **Vault:** pasta plana. Valem só os arquivos regulares `*.md` na raiz; subpastas, links simbólicos e `.agora/` são ignorados.
- **Nota:** `criado` é ISO 8601 em UTC. `corpo` é o texto do usuário, preservado byte a byte.
- **`criarNota`:** cria o vault se preciso e nunca sobrescreve um arquivo.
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
- **Privacidade:** todo pedido usa `store: false`. Ainda assim, a OpenAI pode manter o conteúdo por até 30 dias nos registros de abuso. O `agora ia` envia só a pergunta, nunca as notas.
- **Erros:** viram `ErroAgora` em português, sem repetir a mensagem original da OpenAI.
- **Testes:** usam um servidor local no lugar da OpenAI, apontado por `OPENAI_BASE_URL`. O CI não precisa de chave.

## Interface web

`npm run web` abre a tela em `http://localhost:4321`. O servidor só atende a própria máquina (`127.0.0.1`), e `AGORA_PORTA` troca a porta. Não há edição de notas.

| Rota | Resposta |
|---|---|
| `GET /api/notas` | 200 `ListaNotas`, da mais nova para a mais antiga |
| `GET /api/notas/:id` | 200 `Nota` ou 404 `RespostaErro` |
| `POST /api/notas` com JSON `EntradaNota` | 201 `NotaCriada` |
| `GET /api/busca?q=termos` | 200 `RespostaBusca` |

Erros respondem `RespostaErro`: `entrada` vira 400, `ocupado` 503, `ambiente` e inesperados 500.

- **Arquivos da tela:** `web/index.html`, `web/estilo.css` e módulos `web/*.ts`, sem testes. O servidor remove os tipos ao entregar, então `web/` importa de `src/` somente com `import type`. As bibliotecas são servidas em `/vendor/marked.js`, `/vendor/parse5.js` e `/vendor/prosemirror.js`; as duas últimas são empacotadas pelo servidor no primeiro pedido.
- **Segurança:** só aceita `Host` local, recusa `Origin` de outra origem, exige `application/json` no POST, limita o corpo a 1 MB e envia `Content-Security-Policy: default-src 'self'`.
- **Texto das notas:** a tela nunca insere HTML vindo da nota. O `marked` só separa o markdown em tokens, e a tela cria os elementos permitidos um a um.
- **Visual:** ver [interface.md](interface.md).

Outros status: 403 para `Host` ou `Origin` recusados, 405 para método não aceito, 413 acima de 1 MB e 415 sem `application/json`.
