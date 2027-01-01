import { execFile, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { criarServidor } from "./index.ts";

const programa = fileURLToPath(new URL("./index.ts", import.meta.url));

let raiz: string;
let vault: string;
let raizWeb: string;
let servidor: Server;
let porta: number;
let processos: ChildProcess[];

beforeEach(async () => {
  raiz = mkdtempSync(join(tmpdir(), "agora-servidor-"));
  vault = join(raiz, "vault");
  raizWeb = join(raiz, "web");
  processos = [];
  mkdirSync(raizWeb);
  writeFileSync(join(raizWeb, "index.html"), "<!doctype html><title>Tela</title>");
  writeFileSync(join(raizWeb, "estilo.css"), "body { margin: 0 }");
  writeFileSync(join(raizWeb, "app.ts"), 'import type { Nota } from "../src/contratos.ts";\nconst n: number = 1;\n');
  writeFileSync(join(raizWeb, "app.test.ts"), "const segredo = 1;");
  writeFileSync(join(raizWeb, "outro.json"), "{}");
  writeFileSync(join(raiz, "fora.ts"), "const segredo = 1;");
  symlinkSync(join(raiz, "fora.ts"), join(raizWeb, "atalho.ts"));
  servidor = criarServidor({ vault, raizWeb });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  porta = (servidor.address() as AddressInfo).port;
});

afterEach(async () => {
  for (const processo of processos) processo.kill();
  servidor.closeAllConnections();
  await new Promise((pronto) => servidor.close(pronto));
  rmSync(raiz, { recursive: true, force: true });
});

interface Resposta {
  status: number;
  cabecalhos: IncomingHttpHeaders;
  texto: string;
}

interface Pedido {
  metodo?: string;
  cabecalhos?: Record<string, string>;
  corpo?: string | Buffer;
  naPorta?: number;
}

function pedir(caminho: string, { metodo = "GET", cabecalhos = {}, corpo, naPorta = porta }: Pedido = {}) {
  return new Promise<Resposta>((resolver, rejeitar) => {
    const opcoes = { host: "127.0.0.1", port: naPorta, path: caminho, method: metodo, headers: cabecalhos };
    const pedido = request(opcoes, (resposta) => {
      const partes: Buffer[] = [];
      resposta.on("data", (parte: Buffer) => partes.push(parte));
      resposta.on("end", () =>
        resolver({ status: resposta.statusCode ?? 0, cabecalhos: resposta.headers, texto: Buffer.concat(partes).toString() }),
      );
    });
    pedido.on("error", rejeitar);
    pedido.end(corpo);
  });
}

const publicar = (corpo: string | Buffer, cabecalhos: Record<string, string> = {}) =>
  pedir("/api/notas", { metodo: "POST", cabecalhos: { "Content-Type": "application/json", ...cabecalhos }, corpo });

const json = ({ texto }: Resposta) => JSON.parse(texto);

test("cria, lista, lê e busca uma nota", async () => {
  expect(json(await pedir("/api/notas"))).toEqual({ notas: [], avisos: [] });

  const corpo = "linha fictícia\r\nsobre fotossíntese  ";
  const criada = await publicar(JSON.stringify({ titulo: "Plantas", tags: ["bio"], corpo }), {
    "Content-Type": "application/json; charset=utf-8",
    Origin: `http://127.0.0.1:${porta}`,
  });
  expect(criada.status).toBe(201);
  expect(json(criada).arquivo).toBe("plantas.md");
  const { id } = json(criada);

  expect(json(await pedir("/api/notas")).notas).toMatchObject([{ id, titulo: "Plantas", tags: ["bio"] }]);
  expect(json(await pedir(`/api/notas/${id}`))).toMatchObject({ id, corpo });

  const busca = await pedir(`/api/busca?q=${encodeURIComponent("fotossíntese")}`);
  expect(busca.status).toBe(200);
  expect(json(busca).resultados).toMatchObject([{ id, titulo: "Plantas" }]);
});

test("aceita nota sem tags e BOM antes do JSON", async () => {
  const resposta = await publicar(`\uFEFF${JSON.stringify({ titulo: "Sem tags", corpo: "x" })}`);
  expect(resposta.status).toBe(201);
});

test.each([
  ["UTF-8 inválido", Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x7d])],
  ["JSON quebrado", "{"],
  ["nulo", "null"],
  ["lista", "[]"],
  ["sem título", '{"corpo":"x"}'],
  ["título numérico", '{"titulo":1,"corpo":"x"}'],
  ["sem corpo", '{"titulo":"x"}'],
  ["corpo em branco", '{"titulo":"x","corpo":"  "}'],
  ["tags em texto", '{"titulo":"x","corpo":"x","tags":"a"}'],
  ["tag numérica", '{"titulo":"x","corpo":"x","tags":[1]}'],
  ["tags nulas", '{"titulo":"x","corpo":"x","tags":null}'],
  ["substituto solto", '{"titulo":"x","corpo":"\\ud800"}'],
])("POST inválido é 400 e não grava: %s", async (_, corpo) => {
  const resposta = await publicar(corpo);
  expect(resposta.status).toBe(400);
  expect(json(resposta).erro).toEqual(expect.any(String));
  expect(existsSync(vault)).toBe(false);
});

test("POST sem application/json ou grande demais é recusado", async () => {
  const valido = JSON.stringify({ titulo: "x", corpo: "x" });
  expect((await publicar(valido, { "Content-Type": "text/plain" })).status).toBe(415);
  const grande = JSON.stringify({ titulo: "x", corpo: "a".repeat(1024 * 1024) });
  expect((await publicar(grande)).status).toBe(413);
  expect(existsSync(vault)).toBe(false);
});

test.each([
  ["/api/notas/inexistente", "GET", 404],
  ["/api/notas/%E0%A4%A", "GET", 404],
  ["/api/outra", "GET", 404],
  ["/api/busca", "GET", 400],
  ["/api/busca?q=%20", "GET", 400],
  ["/api/notas", "DELETE", 405],
  ["/api/notas/x", "PUT", 405],
  ["/api/busca?q=a", "POST", 405],
  ["/", "POST", 405],
])("erro em %s com %s responde %i", async (caminho, metodo, status) => {
  const resposta = await pedir(caminho, { metodo });
  expect(resposta.status).toBe(status);
  expect(json(resposta).erro).toEqual(expect.any(String));
});

test("vault que não é pasta é 500 com mensagem", async () => {
  writeFileSync(vault, "arquivo");
  for (const resposta of [await pedir("/api/notas"), await publicar('{"titulo":"x","corpo":"x"}')]) {
    expect(resposta.status).toBe(500);
    expect(json(resposta).erro).toContain(vault);
  }
});

test("erro inesperado é 500 sem stack trace", async () => {
  writeFileSync(join(raizWeb, "ruim.ts"), "enum Cor { Azul }");
  const resposta = await pedir("/ruim.ts");
  expect(resposta.status).toBe(500);
  expect(json(resposta)).toEqual({ erro: "Erro inesperado no servidor." });
});

test.each([
  ["/", "text/html", "<title>Tela</title>"],
  ["/index.html", "text/html", "<title>Tela</title>"],
  ["/estilo.css?v=1", "text/css", "margin"],
  ["/app.ts", "text/javascript", "const n"],
])("entrega %s", async (caminho, tipo, trecho) => {
  const resposta = await pedir(caminho);
  expect(resposta.status).toBe(200);
  expect(resposta.cabecalhos["content-type"]).toBe(`${tipo}; charset=utf-8`);
  expect(resposta.cabecalhos["content-security-policy"]).toBe("default-src 'self'");
  expect(resposta.texto).toContain(trecho);
  expect(resposta.texto).not.toMatch(/: number|import type/);
});

test.each([
  "/app.test.ts",
  "/app.TEST.ts",
  "/atalho.ts",
  "/outro.json",
  "/nao-existe.ts",
  "/../fora.ts",
  "/%2e%2e/fora.ts",
  "/..%2ffora.ts",
  "/web/../../fora.ts",
  "//fora.ts",
  "/constructor",
])("não entrega %s", async (caminho) => {
  const resposta = await pedir(caminho);
  expect(resposta.status).toBe(404);
  expect(resposta.texto).not.toContain("segredo");
});

test("aceita Host local com a porta certa", async () => {
  const Host = `localhost:${porta}`;
  expect((await pedir("/api/notas", { cabecalhos: { Host, Origin: `http://${Host}` } })).status).toBe(200);
});

test.each([
  () => ({ Host: "exemplo.invalid" }),
  () => ({ Host: `exemplo.invalid:${porta}` }),
  () => ({ Host: "127.0.0.1" }),
  () => ({ Host: "127.0.0.1:1" }),
  () => ({ Origin: "http://exemplo.invalid" }),
  () => ({ Origin: "null" }),
  () => ({ Origin: `https://127.0.0.1:${porta}` }),
  () => ({ Origin: `http://localhost:${porta}` }),
])("recusa Host ou Origin de fora (%#)", async (cabecalhos) => {
  const resposta = await publicar('{"titulo":"x","corpo":"x"}', cabecalhos());
  expect(resposta.status).toBe(403);
  expect(existsSync(vault)).toBe(false);
});

function subir(AGORA_PORTA: string) {
  const processo = spawn(process.execPath, [programa], { env: { ...process.env, AGORA_VAULT: vault, AGORA_PORTA } });
  processos.push(processo);
  let erros = "";
  processo.stderr.on("data", (parte) => (erros += parte));
  const url = new Promise<string>((resolver, rejeitar) => {
    processo.stdout.once("data", (parte) => resolver(String(parte)));
    processo.once("exit", () => rejeitar(new Error(erros)));
  });
  return { url, erros: () => erros };
}

test("o processo imprime a URL e busca sem aviso experimental", async () => {
  const { url, erros } = subir("0");
  const naPorta = Number(/^Ágora em http:\/\/127\.0\.0\.1:(\d+)\n$/.exec(await url)?.[1]);
  const Host = `127.0.0.1:${naPorta}`;
  const criada = await pedir("/api/notas", {
    naPorta,
    metodo: "POST",
    cabecalhos: { Host, "Content-Type": "application/json" },
    corpo: '{"titulo":"Processo","corpo":"texto fictício"}',
  });
  expect(criada.status).toBe(201);
  const buscas = await Promise.all([1, 2, 3].map(() => pedir("/api/busca?q=texto", { naPorta })));
  expect(buscas.map(({ status }) => status)).toEqual([200, 200, 200]);
  expect(readdirSync(vault)).toContain("processo.md");
  expect(erros()).toBe("");
});

test("entregar TypeScript não mostra aviso experimental", async () => {
  const roteiro = join(raiz, "roteiro.mjs");
  writeFileSync(
    roteiro,
    `import { criarServidor } from ${JSON.stringify(new URL("./index.ts", import.meta.url).href)};
const servidor = criarServidor({ vault: ${JSON.stringify(vault)}, raizWeb: ${JSON.stringify(raizWeb)} });
servidor.listen(0, "127.0.0.1", async () => {
  const resposta = await fetch("http://127.0.0.1:" + servidor.address().port + "/app.ts");
  console.log(resposta.status);
  servidor.closeAllConnections();
  servidor.close();
});
`,
  );
  const { stdout, stderr } = await promisify(execFile)(process.execPath, [roteiro]);
  expect(stdout).toBe("200\n");
  expect(stderr).toBe("");
});

test("porta ocupada dá mensagem clara", async () => {
  const resposta = await promisify(execFile)(process.execPath, [programa], {
    env: { ...process.env, AGORA_VAULT: vault, AGORA_PORTA: String(porta) },
  }).catch((erro: { code: number; stderr: string }) => erro);
  expect(resposta).toMatchObject({ code: 1 });
  expect(resposta.stderr).toBe(`A porta ${porta} já está em uso. Escolha outra com AGORA_PORTA.\n`);
});

test.each(["abc", "70000"])("AGORA_PORTA inválida é recusada: %s", (AGORA_PORTA) => {
  const resposta = spawnSync(process.execPath, [programa], { env: { ...process.env, AGORA_PORTA }, encoding: "utf8" });
  expect(resposta.status).toBe(1);
  expect(resposta.stderr).toContain("AGORA_PORTA");
});
