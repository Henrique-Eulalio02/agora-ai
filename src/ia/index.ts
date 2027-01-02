import OpenAI from "openai";
import { ErroAgora } from "../contratos.ts";
import { erroDaFalha, traduzirErro } from "./erros.ts";
import { MODELO } from "./modelo.ts";

export { lerChave } from "./chave.ts";

const ESPERA_MAXIMA_MS = 60_000;
const INSTRUCOES = "Você é o assistente de estudos do Ágora. Responda em português do Brasil, em markdown, com clareza.";
const INTERROMPIDA = "A resposta da OpenAI foi interrompida antes do fim. Tente de novo.";

export interface OpcoesPergunta {
  chave: string;
}

async function abrirResposta(pergunta: string, chave: string) {
  const cliente = new OpenAI({ apiKey: chave, timeout: ESPERA_MAXIMA_MS });
  try {
    return await cliente.responses.create({
      model: MODELO,
      instructions: INSTRUCOES,
      input: pergunta,
      store: false,
      stream: true,
    });
  } catch (erro) {
    throw traduzirErro(erro);
  }
}

type Eventos = Awaited<ReturnType<typeof abrirResposta>>;

async function* lerEventos(eventos: Eventos) {
  try {
    yield* eventos;
  } catch (erro) {
    const traduzido = traduzirErro(erro);
    throw traduzido instanceof ErroAgora ? traduzido : new ErroAgora(INTERROMPIDA, "ocupado");
  }
}

export async function* perguntar(pergunta: string, { chave }: OpcoesPergunta): AsyncGenerator<string, void> {
  if (pergunta.trim() === "") throw new ErroAgora("Escreva uma pergunta.");
  for await (const evento of lerEventos(await abrirResposta(pergunta, chave))) {
    switch (evento.type) {
      case "response.output_text.delta":
      case "response.refusal.delta":
        yield evento.delta;
        break;
      case "response.completed":
        return;
      case "response.failed":
        throw erroDaFalha({ codigo: evento.response.error?.code });
      case "response.incomplete":
        throw new ErroAgora(
          evento.response.incomplete_details?.reason === "content_filter"
            ? "A OpenAI bloqueou o restante da resposta pelo filtro de conteúdo."
            : "A resposta ficou longa demais e foi cortada.",
          "ambiente",
        );
      case "error":
        throw erroDaFalha({ codigo: evento.code });
    }
  }
  throw new ErroAgora(INTERROMPIDA, "ocupado");
}
