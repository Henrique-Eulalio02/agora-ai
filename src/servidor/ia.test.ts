import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import type { Server, ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FIM, iniciarTransmissao, recusar, subirOpenAIFalsa, transmitir, trecho } from "../ia/openai-falsa.ts";
import { criarNota } from "../notas/index.ts";
import { criarServidor } from "./index.ts";

let vault: string;
let notaId: string;
let servidor: Server;
let raiz: string;
let falsa: Awaited<ReturnType<typeof subirOpenAIFalsa>>;

beforeEach(async () => {
  falsa = await subirOpenAIFalsa();
  vi.stubEnv("OPENAI_BASE_URL", falsa.base);
  vi.stubEnv("OPENAI_API_KEY", "ficticia");
  vault = mkdtempSync(join(tmpdir(), "agora-ia-"));
  notaId = criarNota(vault, { titulo: "Célula", corpo: "A célula tem membrana." }).nota.id;
  servidor = criarServidor({ vault });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  raiz = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  servidor.closeAllConnections();
  await new Promise((pronto) => servidor.close(pronto));
  await falsa.encerrar();
  rmSync(vault, { recursive: true, force: true });
});

function enviar(caminho: string, dados: unknown, opcoes: RequestInit = {}) {
  return fetch(`${raiz}${caminho}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados),
    ...opcoes,
  });
}

const pergunta = { autor: "usuario", texto: "O que envolve a célula?" };
const linhas = async (resposta: Response) =>
  (await resposta.text()).trimEnd().split("\n").map((linha) => JSON.parse(linha));

test("transmite a conversa sobre uma nota com o histórico", async () => {
  falsa.responder = transmitir(trecho("A "), trecho("membrana."), FIM);
  const mensagens = [{ autor: "usuario", texto: "Oi" }, { autor: "assistente", texto: "Olá!" }, pergunta];
  const resposta = await enviar("/api/conversa", { mensagens, notaId });
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get("content-type")).toContain("application/x-ndjson");
  expect(resposta.headers.get("content-security-policy")).toBe("default-src 'self'");
  expect(await linhas(resposta)).toEqual([
    { tipo: "trecho", texto: "A " },
    { tipo: "trecho", texto: "membrana." },
    { tipo: "fim" },
  ]);
  const [pedido] = falsa.recebidos;
  expect(pedido?.input.map(({ role }) => role)).toEqual(["user", "user", "assistant", "user"]);
  expect(pedido?.input[0]?.content).toContain("A célula tem membrana.");
  expect(pedido?.store).toBe(false);
});

test("a conversa geral não envia notas", async () => {
  falsa.responder = transmitir(trecho("Oi"), FIM);
  await (await enviar("/api/conversa", { mensagens: [pergunta] })).text();
  expect(falsa.recebidos[0]?.input).toEqual([{ role: "user", content: pergunta.texto }]);
});

test("uma falha antes do texto vira status de erro", async () => {
  falsa.responder = recusar(429, "rate_limit_exceeded");
  const resposta = await enviar("/api/conversa", { mensagens: [pergunta] });
  expect(resposta.status).toBe(503);
  expect(await resposta.json()).toEqual({ erro: expect.stringContaining("Muitos pedidos") });
});

test("uma falha no meio do texto chega como evento", async () => {
  falsa.responder = transmitir(trecho("A "));
  expect(await linhas(await enviar("/api/conversa", { mensagens: [pergunta] }))).toEqual([
    { tipo: "trecho", texto: "A " },
    { tipo: "erro", erro: expect.stringContaining("interrompida") },
  ]);
});

test("cancela o pedido à OpenAI quando a tela desiste", async () => {
  let naOpenAI: ServerResponse | undefined;
  falsa.responder = (resposta) => {
    naOpenAI = resposta;
    iniciarTransmissao(resposta);
    resposta.write(trecho("A "));
  };
  const controle = new AbortController();
  const resposta = await enviar("/api/conversa", { mensagens: [pergunta] }, { signal: controle.signal });
  if (!naOpenAI) throw new Error("A OpenAI falsa não recebeu o pedido.");
  const fechou = once(naOpenAI, "close");
  controle.abort();
  await expect(resposta.text()).rejects.toThrow();
  await fechou;
});

test("cria um questionário", async () => {
  const dados = { enunciado: "O que envolve a célula?", correta: "Membrana", erradas: ["Osso", "Pelo", "Unha"], explicacao: "Sim." };
  falsa.responder = transmitir(trecho(JSON.stringify({ perguntas: [dados] })), FIM);
  const resposta = await enviar("/api/questionario", { notaId, quantidade: 5 });
  expect(resposta.status).toBe(200);
  const { perguntas } = await resposta.json();
  expect(perguntas).toHaveLength(1);
  expect(perguntas[0].alternativas[perguntas[0].correta]).toBe("Membrana");
});

test.each([
  ["/api/conversa", {}, 400],
  ["/api/conversa", { mensagens: [] }, 400],
  ["/api/conversa", { mensagens: [{ autor: "usuario", texto: " " }] }, 400],
  ["/api/conversa", { mensagens: [{ autor: "system", texto: "Oi" }] }, 400],
  ["/api/conversa", { mensagens: [{ autor: "assistente", texto: "Oi" }] }, 400],
  ["/api/conversa", { mensagens: [null] }, 400],
  ["/api/conversa", { mensagens: [pergunta], notaId: 1 }, 400],
  ["/api/conversa", { mensagens: [pergunta], notaId: "inexistente" }, 404],
  ["/api/questionario", { notaId: "inexistente", quantidade: 5 }, 404],
  ["/api/questionario", { quantidade: 5 }, 400],
  ["/api/questionario", { notaId: "x", quantidade: 0 }, 400],
  ["/api/questionario", { notaId: "x", quantidade: 21 }, 400],
  ["/api/questionario", { notaId: "x", quantidade: 2.5 }, 400],
])("recusa sem chamar a OpenAI: %s %j", async (caminho, dados, status) => {
  const resposta = await enviar(caminho, dados);
  expect(resposta.status).toBe(status);
  expect(await resposta.json()).toEqual({ erro: expect.any(String) });
  expect(falsa.recebidos).toEqual([]);
});

test.each(["/api/conversa", "/api/questionario"])("protege %s contra outros sites", async (caminho) => {
  expect((await fetch(`${raiz}${caminho}`)).status).toBe(405);
  expect((await enviar(caminho, {}, { headers: { "Content-Type": "text/plain" } })).status).toBe(415);
  const deFora = { "Content-Type": "application/json", Origin: "http://exemplo.com" };
  expect((await enviar(caminho, {}, { headers: deFora })).status).toBe(403);
});

test("explica quando falta a chave", async () => {
  vi.stubEnv("OPENAI_API_KEY", "");
  const resposta = await enviar("/api/questionario", { notaId, quantidade: 5 });
  expect(resposta.status).toBe(500);
  expect(await resposta.json()).toEqual({ erro: expect.stringContaining("Falta a chave") });
});
