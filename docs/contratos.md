# Contratos entre os módulos

Os tipos ficam em `src/contratos.ts`. Estas são as regras que eles não expressam.

- **Vault:** pasta plana. Valem só os arquivos regulares `*.md` na raiz; subpastas, links simbólicos e `.agora/` são ignorados.
- **Nota:** `criado` é ISO 8601 em UTC. `corpo` é o texto do usuário, preservado byte a byte.
- **`criarNota`:** cria o vault se preciso e nunca sobrescreve um arquivo.
- **`lerNota`:** devolve `undefined` se o id não existir.
- **`buscar`:** sincroniza o índice e consulta, sem alterar notas. Recebe `interpretar` da CLI para não depender de `src/notas`. O limite padrão é 10.
- **Resultado:** `secao` é vazia quando o texto vem antes do primeiro heading. `trecho` traz os termos entre colchetes.
- **`ErroAgora`:** erro esperado, com mensagem pronta para o usuário.
- **Índice:** ao mudar o esquema, a divisão em seções ou `interpretarNota`, aumente `VERSAO_ESQUEMA` em `src/busca/indice.ts`. Sem isso, notas inalteradas não são reindexadas.
