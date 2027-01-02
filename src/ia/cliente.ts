import OpenAI from "openai";
import type { ResponseCreateParamsStreaming } from "openai/resources/responses/responses";
import { ErroAgora } from "../contratos.ts";
import { erroDaFalha, traduzirErro } from "./erros.ts";
import { MODELO } from "./modelo.ts";

const ESPERA_MAXIMA_MS = 60_000;
const INTERROMPIDA = "A resposta da OpenAI foi interrompida antes do fim. Tente de novo.";

export interface OpcoesIa {
  chave: string;
  sinal?: AbortSignal | undefined;
}

export type PedidoIa = Pick<ResponseCreateParamsStreaming, "instructions" | "input" | "text">;

async function abrirResposta(pedido: PedidoIa, { chave, sinal }: OpcoesIa) {
  const cliente = new OpenAI({ apiKey: chave, timeout: ESPERA_MAXIMA_MS });
  try {
    return await cliente.responses.create(
      { ...pedido, model: MODELO, store: false, stream: true },
      sinal ? { signal: sinal } : {},
    );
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

export async function* transmitirTexto(pedido: PedidoIa, opcoes: OpcoesIa): AsyncGenerator<string, void> {
  for await (const evento of lerEventos(await abrirResposta(pedido, opcoes))) {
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
