import { execFile } from "node:child_process";
import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { perguntar } from "./index.ts";

const cli = fileURLToPath(new URL("../cli/index.ts", import.meta.url));
const CHAVE = "chave-ficticia";

interface PedidoRecebido {
  caminho: string | undefined;
  autorizacao: string | undefined;
  corpo: Record<string, unknown>;
}

let servidor: Server;
let base: string;
let recebidos: PedidoRecebido[];
let responder: (resposta: ServerResponse) => void;

beforeEach(async () => {
  recebidos = [];
  servidor = createServer(async (pedido, resposta) => {
    const partes: Buffer[] = [];
    for await (const parte of pedido) partes.push(parte as Buffer);
    recebidos.push({
      caminho: pedido.url,
      autorizacao: pedido.headers.authorization,
      corpo: JSON.parse(Buffer.concat(partes).toString()),
    });
    responder(resposta);
  });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`;
  vi.stubEnv("OPENAI_BASE_URL", base);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  servidor.closeAllConnections();
  await new Promise((pronto) => servidor.close(pronto));
});

const texto = (delta: string) => ({ type: "response.output_text.delta", delta });
const concluida = { type: "response.completed", response: { status: "completed" } };

function transmitir(...eventos: { type: string }[]) {
  return (resposta: ServerResponse) => {
    resposta.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const evento of eventos) resposta.write(`event: ${evento.type}\ndata: ${JSON.stringify(evento)}\n\n`);
    resposta.end();
  };
}

function recusar(status: number, code: string | null, type = "invalid_request_error") {
  return (resposta: ServerResponse) => {
    resposta.writeHead(status, { "Content-Type": "application/json", "x-should-retry": "false" });
    resposta.end(JSON.stringify({ error: { message: `detalhe interno ${CHAVE}`, type, code, param: null } }));
  };
}

async function coletar(pergunta = "O que é uma célula?") {
  const trechos: string[] = [];
  let erro: unknown;
  try {
    for await (const trecho of perguntar(pergunta, { chave: CHAVE })) trechos.push(trecho);
  } catch (falha) {
    erro = falha;
  }
  return { trechos, erro };
}

function agoraIa(args: string[], ambiente: Record<string, string> = {}) {
  return new Promise<{ codigo: number; stdout: string; stderr: string }>((resolver) => {
    const env = { ...process.env, OPENAI_API_KEY: CHAVE, OPENAI_BASE_URL: base, ...ambiente };
    const processo = execFile(process.execPath, [cli, "ia", ...args], { env }, (_, stdout, stderr) =>
      resolver({ codigo: processo.exitCode ?? -1, stdout, stderr }),
    );
  });
}

test("entrega a resposta em trechos e não deixa a OpenAI guardá-la", async () => {
  responder = transmitir({ type: "response.created" }, texto("Uma "), texto("célula."), concluida);
  expect(await coletar()).toEqual({ trechos: ["Uma ", "célula."], erro: undefined });
  expect(recebidos).toHaveLength(1);
  expect(recebidos[0]).toMatchObject({
    caminho: "/v1/responses",
    autorizacao: `Bearer ${CHAVE}`,
    corpo: { model: "gpt-6-luna", input: "O que é uma célula?", store: false, stream: true },
  });
});

test("mostra a recusa do modelo", async () => {
  responder = transmitir({ type: "response.refusal.delta", delta: "Não posso." } as { type: string }, concluida);
  expect(await coletar()).toEqual({ trechos: ["Não posso."], erro: undefined });
});

test("não chama a OpenAI com uma pergunta em branco", async () => {
  expect((await coletar(" \n")).erro).toMatchObject({ name: "ErroAgora", tipo: "entrada" });
  expect(recebidos).toEqual([]);
});

test.each([
  [401, "invalid_api_key", "ambiente", "recusou a chave"],
  [403, null, "ambiente", "negou o acesso"],
  [404, "model_not_found", "ambiente", "gpt-6-luna"],
  [429, "credit_balance_exhausted", "ambiente", "sem crédito"],
  [429, "project_spend_limit_exceeded", "ambiente", "limite de gasto"],
  [429, "organization_usage_limit_exceeded", "ambiente", "limite de gasto"],
  [429, "rate_limit_exceeded", "ocupado", "Muitos pedidos"],
  [400, "context_length_exceeded", "entrada", "longo demais"],
  [400, "invalid_prompt", "ambiente", "invalid_prompt"],
  [503, "server_is_overloaded", "ocupado", "com problemas"],
])("traduz a falha %i %s", async (status, codigo, tipo, mensagem) => {
  responder = recusar(status, codigo);
  const { erro } = await coletar();
  expect(erro).toMatchObject({ name: "ErroAgora", tipo, message: expect.stringContaining(mensagem) });
  expect(String(erro)).not.toContain(CHAVE);
});

test("reconhece a falta de crédito pelo tipo do erro", async () => {
  responder = recusar(429, null, "insufficient_quota");
  expect((await coletar()).erro).toMatchObject({ message: expect.stringContaining("sem crédito") });
});

test.each([
  ["sem evento final", transmitir(texto("Uma ")), "interrompida"],
  [
    "conexão derrubada",
    (resposta: ServerResponse) => {
      resposta.writeHead(200, { "Content-Type": "text/event-stream" });
      resposta.write(`data: ${JSON.stringify(texto("Uma "))}\n\n`, () => setTimeout(() => resposta.destroy(), 50));
    },
    "interrompida",
  ],
  [
    "falha do serviço",
    transmitir(texto("Uma "), { type: "response.failed", response: { error: { code: "server_error" } } } as { type: string }),
    "com problemas",
  ],
  [
    "evento de erro",
    transmitir(texto("Uma "), { type: "error", code: "rate_limit_exceeded", message: "x" } as { type: string }),
    "Muitos pedidos",
  ],
  [
    "resposta cortada",
    transmitir(texto("Uma "), {
      type: "response.incomplete",
      response: { incomplete_details: { reason: "max_output_tokens" } },
    } as { type: string }),
    "foi cortada",
  ],
  [
    "filtro de conteúdo",
    transmitir(texto("Uma "), {
      type: "response.incomplete",
      response: { incomplete_details: { reason: "content_filter" } },
    } as { type: string }),
    "filtro de conteúdo",
  ],
])("não trata como completa uma resposta parcial: %s", async (_, resposta, mensagem) => {
  responder = resposta;
  const { trechos, erro } = await coletar();
  expect(trechos).toEqual(["Uma "]);
  expect(erro).toMatchObject({ name: "ErroAgora", message: expect.stringContaining(mensagem) });
});

test("explica quando não há conexão", async () => {
  vi.stubEnv("OPENAI_BASE_URL", "http://127.0.0.1:1/v1");
  expect((await coletar()).erro).toMatchObject({ name: "ErroAgora", message: expect.stringContaining("internet") });
});

test("agora ia escreve a resposta no terminal", async () => {
  responder = transmitir(texto("Uma "), texto("célula."), concluida);
  expect(await agoraIa(["O que é uma célula?"])).toEqual({ codigo: 0, stdout: "Uma célula.\n", stderr: "" });
});

test("agora ia mantém o texto parcial e sai com erro", async () => {
  responder = transmitir(texto("Uma "));
  const { codigo, stdout, stderr } = await agoraIa(["Pergunta"]);
  expect({ codigo, stdout }).toEqual({ codigo: 1, stdout: "Uma \n" });
  expect(stderr).toBe("A resposta da OpenAI foi interrompida antes do fim. Tente de novo.\n");
});

test.each([
  ["sem pergunta", [], {}, "Uso: agora ia"],
  ["pergunta sem aspas", ["o", "que"], {}, "Uso: agora ia"],
  ["sem chave", ["Pergunta"], { OPENAI_API_KEY: "" }, "Falta a chave da OpenAI"],
])("agora ia explica o erro: %s", async (_, args, ambiente, mensagem) => {
  const { codigo, stdout, stderr } = await agoraIa(args, ambiente);
  expect({ codigo, stdout }).toEqual({ codigo: 1, stdout: "" });
  expect(stderr).toContain(mensagem);
  expect(stderr).not.toMatch(/\n\s+at |Erro inesperado/);
  expect(recebidos).toEqual([]);
});
