import type { IncomingMessage } from "node:http";
import {
  ErroAgora,
  type EntradaConversa,
  type EntradaNota,
  type EntradaQuestionario,
  type MensagemConversa,
} from "../contratos.ts";

const LIMITE_CORPO = 1024 * 1024;
const MAXIMO_DE_PERGUNTAS = 20;

export class ErroHttp extends Error {
  status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

async function lerCorpo(pedido: IncomingMessage, nome: string): Promise<Buffer> {
  const partes: Buffer[] = [];
  let tamanho = 0;
  for await (const parte of pedido) {
    tamanho += (parte as Buffer).length;
    if (tamanho <= LIMITE_CORPO) partes.push(parte as Buffer);
  }
  if (tamanho > LIMITE_CORPO) throw new ErroHttp(413, `${nome} passa do limite de 1 MB.`);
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

function lerObjeto(dados: unknown): Record<string, unknown> {
  if (typeof dados !== "object" || dados === null || Array.isArray(dados)) {
    throw new ErroAgora("O pedido deve ser um objeto JSON.");
  }
  return dados as Record<string, unknown>;
}

async function lerJson(pedido: IncomingMessage, nome: string): Promise<Record<string, unknown>> {
  const tipo = pedido.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (tipo !== "application/json") throw new ErroHttp(415, `${nome} deve vir como application/json.`);
  return lerObjeto(interpretarJson(await lerCorpo(pedido, nome)));
}

export async function lerEntradaNota(pedido: IncomingMessage): Promise<EntradaNota> {
  const { titulo, corpo, tags } = await lerJson(pedido, "A nota");
  if (!ehTexto(titulo)) throw new ErroAgora('O campo "titulo" deve ser um texto.');
  if (!ehTexto(corpo)) throw new ErroAgora('O campo "corpo" deve ser um texto.');
  if (tags === undefined) return { titulo, corpo };
  if (!Array.isArray(tags) || !tags.every(ehTexto)) {
    throw new ErroAgora('O campo "tags" deve ser uma lista de textos.');
  }
  return { titulo, corpo, tags };
}

function lerMensagem(dados: unknown): MensagemConversa {
  const { autor, texto } = lerObjeto(dados);
  if (autor !== "usuario" && autor !== "assistente") {
    throw new ErroAgora('O campo "autor" deve ser "usuario" ou "assistente".');
  }
  if (!ehTexto(texto) || texto.trim() === "") throw new ErroAgora("Escreva uma mensagem.");
  return { autor, texto };
}

export async function lerEntradaConversa(pedido: IncomingMessage): Promise<EntradaConversa> {
  const { mensagens, notaId } = await lerJson(pedido, "A conversa");
  if (!Array.isArray(mensagens)) throw new ErroAgora('O campo "mensagens" deve ser uma lista.');
  const lidas = mensagens.map(lerMensagem);
  if (lidas.at(-1)?.autor !== "usuario") throw new ErroAgora("A última mensagem deve ser do usuário.");
  if (notaId === undefined) return { mensagens: lidas };
  if (!ehTexto(notaId)) throw new ErroAgora('O campo "notaId" deve ser um texto.');
  return { mensagens: lidas, notaId };
}

export async function lerEntradaQuestionario(pedido: IncomingMessage): Promise<EntradaQuestionario> {
  const { notaId, quantidade } = await lerJson(pedido, "O pedido");
  if (!ehTexto(notaId)) throw new ErroAgora('O campo "notaId" deve ser um texto.');
  if (typeof quantidade !== "number" || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > MAXIMO_DE_PERGUNTAS) {
    throw new ErroAgora(`A quantidade de perguntas deve ser de 1 a ${MAXIMO_DE_PERGUNTAS}.`);
  }
  return { notaId, quantidade };
}
