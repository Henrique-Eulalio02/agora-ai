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

## E004 — Aviso do SQLite no Node 22 derrubou o CI
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** o job `testes` do PR #4 falhou em sete testes, e `agora buscar` mostrava um `ExperimentalWarning` em toda busca.
- **Causa:** o `node:sqlite` ainda é experimental no Node 22, e o código só foi testado no Node 24 antes do push.
- **Correção:** a CLI silencia só esse aviso ao carregar a busca.
- **Regra:** antes do push, rode também o check na versão do CI: `npx -y -p node@22 -- npm run check`.
- **Verificação:** teste:src/cli/cli.test.ts

## E005 — Substituição só da primeira ocorrência barrada pelo CodeQL
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** o CodeQL barrou o PR #4 com um alerta de gravidade alta em `src/busca/index.test.ts`.
- **Causa:** `replace` com um texto como padrão troca apenas a primeira ocorrência.
- **Correção:** o padrão virou uma expressão regular com a opção `g`.
- **Regra:** para trocar todas as ocorrências, use `replaceAll` ou uma expressão regular com `g`, também nos testes.
- **Verificação:** ci:codeql

## E006 — Sugestão automática do CodeQL criou uma chamada sem fim
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** o job `testes` do PR #6 falhou em 53 testes com `Maximum call stack size exceeded`, e colar texto formatado quebrava.
- **Causa:** a correção sugerida pelo GitHub fez `interpretarHtml` chamar `prepararHtml`, que já chamava `interpretarHtml`, e entrou sem rodar o check.
- **Correção:** `interpretarHtml` voltou a só interpretar o HTML; a limpeza continua em `prepararHtml`.
- **Regra:** trate a sugestão automática como código de terceiros: leia quem chama a função e rode `npm run check` antes de aceitar.
- **Verificação:** teste:web/editor-colagem-seguranca.test.ts

## E007 — Campo da conversa sem altura ao abrir pela guia
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** ao abrir a conversa pela guia, o campo de texto ficava com altura zero e sem o placeholder; o usuário precisou apontar.
- **Causa:** a altura era medida com o painel oculto, quando `scrollHeight` vale zero, e só o atalho e a faixa mediam de novo.
- **Correção:** um `ResizeObserver` no painel ajusta a altura do campo sempre que o painel aparece ou muda de tamanho.
- **Regra:** não guarde medidas de um elemento oculto; meça quando ele aparecer e teste todos os caminhos que o abrem.
- **Verificação:** teste:web/conversa.test.ts

## E008 — SVG da nota lido com DOMParser barrado pelo CodeQL
- **Data:** 2027-01-01
- **Ocorrências:** 1
- **Sintoma:** o CodeQL barrou o PR #12 com um alerta de gravidade alta em `web/diagrama-svg.ts`, e a correção automática não o removeu.
- **Causa:** o texto do bloco `svg` era passado ao `DOMParser`; higienizar depois da leitura não muda o que o CodeQL aponta.
- **Correção:** o SVG é validado com o leitor de XML `saxes`, sem criar DOM, e só a tag raiz é reescrita.
- **Regra:** nos diagramas, não passe o texto da nota a `parseFromString` nem a `createContextualFragment`, e confira no PR se o alerta sumiu.
- **Verificação:** teste:web/diagrama-svg.test.ts
