import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface PedidoRecebido {
  instructions: string;
  input: { role: string; content: string }[];
  text?: { format: { type: string; strict: boolean; schema: unknown } };
  store: boolean;
}

export type Responder = (resposta: ServerResponse) => void;

const linha = (evento: unknown) => `data: ${JSON.stringify(evento)}\n\n`;

export const trecho = (delta: string) => linha({ type: "response.output_text.delta", delta });
export const FIM = linha({ type: "response.completed", response: {} });

export function iniciarTransmissao(resposta: ServerResponse): void {
  resposta.writeHead(200, { "Content-Type": "text/event-stream" });
}

export function transmitir(...linhas: string[]): Responder {
  return (resposta) => {
    iniciarTransmissao(resposta);
    resposta.end(linhas.join(""));
  };
}

export function recusar(status: number, code: string): Responder {
  return (resposta) => {
    resposta.writeHead(status, { "Content-Type": "application/json", "x-should-retry": "false" });
    resposta.end(JSON.stringify({ error: { message: "detalhe interno", type: "x", code, param: null } }));
  };
}

export async function subirOpenAIFalsa() {
  const recebidos: PedidoRecebido[] = [];
  const falsa = { recebidos, responder: transmitir(FIM), base: "", encerrar: async () => {} };
  const servidor = createServer(async (pedido, resposta) => {
    const partes: Buffer[] = [];
    for await (const parte of pedido) partes.push(parte as Buffer);
    recebidos.push(JSON.parse(Buffer.concat(partes).toString()) as PedidoRecebido);
    falsa.responder(resposta);
  });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  falsa.base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
  falsa.encerrar = async () => {
    servidor.closeAllConnections();
    await new Promise((pronto) => servidor.close(pronto));
  };
  return falsa;
}
