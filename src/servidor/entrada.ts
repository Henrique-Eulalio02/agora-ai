import type { IncomingMessage } from "node:http";
import { ErroAgora, type EntradaNota } from "../contratos.ts";

const LIMITE_CORPO = 1024 * 1024;

export class ErroHttp extends Error {
  status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

async function lerCorpo(pedido: IncomingMessage): Promise<Buffer> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const parte of pedido) {
    tamanho += (parte as Buffer).length;
    if (tamanho <= LIMITE_CORPO) partes.push(parte as Buffer);
  }
  if (tamanho > LIMITE_CORPO) throw new ErroHttp(413, "A nota passa do limite de 1 MB.");
  return Buffer.concat(partes);
}

function interpretarJson(bytes: Buffer): unknown {
  let texto: string;
  try {
    texto = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ErroAgora("O corpo do pedido não é um texto UTF-8 válido.");
  }
  try {
    return JSON.parse(texto);
  } catch {
    throw new ErroAgora("O corpo do pedido não é um JSON válido.");
  }
}

const ehTexto = (valor: unknown): valor is string => typeof valor === "string" && !/\p{Surrogate}/u.test(valor);

function validarEntrada(dados: unknown): EntradaNota {
  if (typeof dados !== "object" || dados === null || Array.isArray(dados)) {
    throw new ErroAgora("O pedido deve ser um objeto JSON.");
  }
  const { titulo, corpo, tags = [] } = dados as Record<string, unknown>;
  if (!ehTexto(titulo)) throw new ErroAgora('O campo "titulo" deve ser um texto.');
  if (!ehTexto(corpo)) throw new ErroAgora('O campo "corpo" deve ser um texto.');
  if (!Array.isArray(tags) || !tags.every(ehTexto)) {
    throw new ErroAgora('O campo "tags" deve ser uma lista de textos.');
  }
  return { titulo, corpo, tags };
}

export async function lerEntradaNota(pedido: IncomingMessage): Promise<EntradaNota> {
  const tipo = pedido.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (tipo !== "application/json") throw new ErroHttp(415, "Envie a nota como application/json.");
  return validarEntrada(interpretarJson(await lerCorpo(pedido)));
}
