# agora-ai

Plataforma local de estudos. O código é público; o conhecimento fica em um vault separado e privado.

Antes de qualquer tarefa, leia este arquivo e o [ERROS.md](ERROS.md).

## Regras gerais

- Escreva documentação e mensagens em português. Código em TypeScript estrito.
- Notas são markdown simples, compatíveis com o Obsidian.
- O texto escrito pelo usuário nunca é sobrescrito por um agente.
- Nunca coloque notas reais, dados de trabalho ou segredos neste repositório.

## Sem comentários no código

É proibido escrever comentários no código, inclusive `TODO` e diretivas como `@ts-ignore`.
Comentário não justifica algo que ficou por fazer: **a tarefa só termina quando está implementada**.

- Se o código precisa de explicação, melhore os nomes ou divida a função.
- Se não der para implementar, pare e diga o que falta na entrega. Não deixe versão parcial como pronta.
- Decisões e contexto vão para `docs/` ou para a descrição do PR.

`npm run comentarios` confere isso em TypeScript, JavaScript, shell, CSS e HTML, e faz parte do `npm run check`.
Arquivos de configuração (YAML, TOML) podem ter comentários.

## Como testamos

Toda funcionalidade passa por duas provas. Uma não substitui a outra.

1. **Teste automatizado:** `npm run check` passa, com testes novos para o comportamento novo.
2. **Uso real pelo terminal:** você executa a funcionalidade como o usuário faria e confere o resultado.
   - **CLI e scripts:** rode o comando com uma entrada válida e uma inválida. Confira saída e código de saída.
   - **API:** suba o servidor e chame as rotas com `curl`. Confira status, corpo e um caso de erro.
   - **Interface:** suba a aplicação e percorra o fluxo com um navegador sem janela (Playwright).
     Confira o que aparece na tela e se há erros no console.

Encerre os processos que você abrir e use só dados fictícios.

**Se algo falhar, conserte sem pedir permissão** e repita as duas provas. Pare e explique se:

- a mesma falha continuar depois de três tentativas;
- o conserto exigir mudar um teste existente, um arquivo protegido ou o escopo da tarefa.

Nunca enfraqueça, pule ou apague um teste para ele passar.

Na entrega, informe os comandos que rodou no terminal e o que observou. "Os testes passam" não basta.

## Mural de erros

O [ERROS.md](ERROS.md) guarda os erros já cometidos. Registre quando um erro chegar à `dev` ou à `main`,
derrubar o CI ou for apontado pelo usuário. Falhas que você pega e corrige antes do commit não entram.

- **Primeira vez:** acrescente uma entrada no fim, com uma verificação que falhe se o erro voltar.
  Veja antes a verificação falhar sem a correção e passar com ela.
- **Segunda vez:** a proteção não funcionou. Não crie outra entrada: aumente `Ocorrências` e acrescente uma
  linha `Reincidência` dizendo por que a proteção falhou e qual barreira nova foi criada.
  Isso exige aprovação humana no PR.
- Um teste com `[E001]` no nome protege o erro E001. Se ele falhar, o erro está voltando:
  corrija o código, nunca o teste.

`npm run erros` confere o mural e faz parte do `npm run check`.
