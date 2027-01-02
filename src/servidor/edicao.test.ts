import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { criarNota } from "../notas/index.ts";
import { criarServidor } from "./index.ts";

let vault: string;
let arquivo: string;
let endereco: string;
let servidor: Server;

beforeEach(async () => {
  vault = mkdtempSync(join(tmpdir(), "agora-edicao-"));
  const criada = criarNota(vault, { titulo: "Célula", corpo: "Tem membrana." });
  arquivo = join(vault, criada.arquivo);
  servidor = criarServidor({ vault });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  endereco = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/notas/${criada.nota.id}`;
});

afterEach(async () => {
  servidor.closeAllConnections();
  await new Promise((pronto) => servidor.close(pronto));
  rmSync(vault, { recursive: true, force: true });
});

const nova = { titulo: "Célula animal", tags: ["a"], corpo: "Tem núcleo." };
const versao = async () => (await fetch(endereco)).headers.get("etag") ?? "";
const editar = (cabecalhos: Record<string, string>, dados: unknown = nova, destino = endereco) =>
  fetch(destino, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", ...cabecalhos },
    body: JSON.stringify(dados),
  });

test("edita com a versão aberta e devolve a próxima", async () => {
  const primeira = await editar({ "If-Match": await versao() });
  expect(primeira.status).toBe(200);
  expect(await primeira.json()).toMatchObject(nova);
  const seguinte = primeira.headers.get("etag") ?? "";
  expect(seguinte).toBe(await versao());
  expect((await editar({ "If-Match": seguinte }, { ...nova, corpo: "Outro." })).status).toBe(200);
});

test("responde 412 quando a nota mudou no disco", async () => {
  const antiga = await versao();
  const deFora = readFileSync(arquivo, "utf8") + " De fora.";
  writeFileSync(arquivo, deFora);
  const edicao = await editar({ "If-Match": antiga });
  expect(edicao.status).toBe(412);
  expect(await edicao.json()).toEqual({ erro: expect.stringContaining("mudou no disco") });
  expect((await fetch(endereco, { method: "DELETE", headers: { "If-Match": antiga } })).status).toBe(412);
  expect(readFileSync(arquivo, "utf8")).toBe(deFora);
});

test("exige a versão para editar e excluir", async () => {
  expect((await editar({})).status).toBe(428);
  expect((await editar({ "If-Match": "*" })).status).toBe(428);
  expect((await fetch(endereco, { method: "DELETE" })).status).toBe(428);
});

test("exclui para a lixeira", async () => {
  const excluida = await fetch(endereco, { method: "DELETE", headers: { "If-Match": await versao() } });
  expect(excluida.status).toBe(200);
  expect(await excluida.json()).toEqual({ arquivo: ".agora/lixeira/celula.md" });
  expect((await fetch(endereco)).status).toBe(404);
  expect((await fetch(endereco, { method: "DELETE", headers: { "If-Match": '"x"' } })).status).toBe(404);
});

test("recusa entradas inválidas e outros sites", async () => {
  const atual = { "If-Match": await versao() };
  expect((await editar(atual, { titulo: " ", corpo: "x" })).status).toBe(400);
  expect((await editar({ ...atual, "Content-Type": "text/plain" })).status).toBe(415);
  expect((await editar(atual, nova, `${endereco}x`)).status).toBe(404);
  expect((await editar({ ...atual, Origin: "http://exemplo.com" })).status).toBe(403);
  const deFora = { ...atual, Origin: "http://exemplo.com" };
  expect((await fetch(endereco, { method: "DELETE", headers: deFora })).status).toBe(403);
});

test("PATCH sem tags não apaga as tags da nota", async () => {
  await editar({ "If-Match": await versao() });
  const semTags = await editar({ "If-Match": await versao() }, { titulo: nova.titulo, corpo: "Outro." });
  expect(await semTags.json()).toMatchObject({ tags: ["a"], corpo: "Outro." });
});
