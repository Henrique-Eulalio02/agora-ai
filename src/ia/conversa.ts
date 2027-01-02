import { ErroAgora, type MensagemConversa } from "../contratos.ts";
import { transmitirTexto, type OpcoesIa } from "./cliente.ts";
import { AVISO_SOBRE_A_NOTA, mensagemComNota, type NotaEstudada } from "./nota.ts";

const INSTRUCOES = [
  "Você é o assistente de estudos do Ágora. Responda em português do Brasil, em markdown e com clareza, sem LaTeX.",
  "Quando pedirem diagrama, gráfico, fluxo, linha do tempo ou mapa mental, responda com um bloco de código ```mermaid: a tela o desenha sozinha.",
  "No flowchart e no mindmap, ponha os rótulos entre aspas duplas dentro dos colchetes, como a[\"Ação\"], use ids simples sem acento e não use HTML, links, estilos nem configuração. Em title e em timeline não use aspas.",
  "O painel é estreito: use rótulos de até 5 palavras, no máximo 3 itens lado a lado e explique os detalhes no texto, fora do diagrama.",
  "Para mapa mental, use mindmap com até 5 ramos; para hierarquias com muitos itens, use flowchart LR.",
  "Só quando o Mermaid não servir, use um bloco ```svg com um SVG completo, com viewBox e fundo claro próprio, sem scripts nem imagens externas.",
].join(" ");
const INSTRUCOES_COM_NOTA = `${INSTRUCOES} ${AVISO_SOBRE_A_NOTA} Baseie-se na nota e avise quando usar conhecimento de fora dela.`;

const PAPEIS = { usuario: "user", assistente: "assistant" } as const;

export interface PedidoConversa {
  mensagens: readonly MensagemConversa[];
  nota?: NotaEstudada | undefined;
}

export function conversar({ mensagens, nota }: PedidoConversa, opcoes: OpcoesIa): AsyncGenerator<string, void> {
  const historico = mensagens.map(({ autor, texto }) => ({ role: PAPEIS[autor], content: texto }));
  return transmitirTexto(
    {
      instructions: nota ? INSTRUCOES_COM_NOTA : INSTRUCOES,
      input: nota ? [mensagemComNota(nota), ...historico] : historico,
    },
    opcoes,
  );
}

export async function* perguntar(pergunta: string, opcoes: OpcoesIa): AsyncGenerator<string, void> {
  if (pergunta.trim() === "") throw new ErroAgora("Escreva uma pergunta.");
  yield* transmitirTexto({ instructions: INSTRUCOES, input: pergunta }, opcoes);
}
