# agora-ai

Plataforma local de estudos, construída por agentes com [noodle](https://github.com/poteto/noodle).
Como o laço funciona: [docs/noodle.md](docs/noodle.md).

## Primeira vez (macOS)

1. Instale as ferramentas e entre no Claude Code:

       brew install git gh node poteto/tap/noodle
       claude

2. Na pasta do projeto, crie as proteções no GitHub e prepare o clone local:

       sh scripts/proteger.sh

3. Crie um token *fine-grained* em https://github.com/settings/personal-access-tokens
   - Repositório: somente `agora-ai`
   - Permissões: **Contents** e **Pull requests** em leitura e escrita
   - Não dê **Workflows**, **Administration** nem **Deployments**

   Guarde no Keychain (o comando pede o token, sem mostrá-lo):

       security add-generic-password -a "$USER" -s estudos-noodle-token -w

4. Inicie:

       sh scripts/noodle.sh

## Inteligência artificial

O `agora ia "pergunta"` usa a API da OpenAI, que é paga à parte do ChatGPT.

1. Crie uma chave em https://platform.openai.com/settings/organization/api-keys, com um limite mensal de gasto.
2. Crie o arquivo `.env` na raiz do projeto, que o git ignora:

       OPENAI_API_KEY=sua-chave

O `.env` guarda a chave em texto puro. Não o compartilhe nem o copie para outra pasta.

## Limite conhecido

Os agentes rodam sem pedir permissão, no seu usuário do macOS. O token restrito evita uso
acidental de privilégios, mas não é um isolamento: um agente ainda alcança os arquivos e o
login do `gh` desta máquina. Antes de usar o modo `auto`, rode o noodle em um contêiner ou VM.

A skill em `.agents/skills/noodle` e os scripts em `adapters/` vêm do noodle (MIT, ver
`.agents/skills/noodle/LICENSE`).
