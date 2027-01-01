import { execFile, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";

const cli = fileURLToPath(new URL("./index.ts", import.meta.url));

let raiz: string;
let vault: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "agora-cli-"));
  vault = join(raiz, "vault");
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const ambiente = () => ({ ...process.env, AGORA_VAULT: vault });

function agora(args: string[], input: string | Buffer = "") {
  return spawnSync(process.execPath, [cli, ...args], { env: ambiente(), input, encoding: "utf8" });
}

const idDe = (saida: string) => /^id: (.+)$/m.exec(saida)?.[1] ?? "";

test("cria a partir do stdin e lê de volta", () => {
  const corpo = "primeira\r\n---\nfim sem quebra  ";
  const criada = agora(["nova", "Teste Fictício", "--tags", "a, b,,a"], corpo);
  expect(criada.status).toBe(0);
  expect(criada.stderr).toBe("");
  expect(criada.stdout).toContain(`arquivo: ${join(vault, "teste-ficticio.md")}`);

  const lida = agora(["ler", idDe(criada.stdout)]);
  expect(lida.status).toBe(0);
  expect(lida.stdout).toMatch(/^Teste Fictício\ntags: a, b\ncriado: \S+Z\n\n/);
  expect(lida.stdout.endsWith(`\n\n${corpo}`)).toBe(true);
});

test("cria a partir de --arquivo", () => {
  const origem = join(raiz, "origem.txt");
  writeFileSync(origem, "do arquivo\n");
  const criada = agora(["nova", "Arquivo", "--arquivo", origem]);
  expect(agora(["ler", idDe(criada.stdout)]).stdout.endsWith("\n\ndo arquivo\n")).toBe(true);
});

test("processos simultâneos não se sobrescrevem", async () => {
  const origem = join(raiz, "origem.txt");
  writeFileSync(origem, "x");
  const saidas = await Promise.all(
    Array.from({ length: 6 }, () =>
      promisify(execFile)(process.execPath, [cli, "nova", "Igual", "--arquivo", origem], { env: ambiente() }),
    ),
  );
  expect(new Set(saidas.map(({ stdout }) => idDe(stdout))).size).toBe(6);
  expect(readdirSync(vault).sort()).toEqual(
    ["igual-2.md", "igual-3.md", "igual-4.md", "igual-5.md", "igual-6.md", "igual.md"],
  );
});

test("rejeita entrada que não é UTF-8", () => {
  const resposta = agora(["nova", "Binário"], Buffer.from([0x61, 0xff, 0xfe]));
  expect(resposta.status).toBe(1);
  expect(resposta.stderr).toContain("UTF-8");
  expect(existsSync(vault)).toBe(false);
});

function falhar(input: string | Buffer, args = ["nova", "Resgate"], temporarios = join(raiz, "tmp")) {
  writeFileSync(vault, "não é uma pasta");
  return spawnSync(process.execPath, [cli, ...args], { env: { ...ambiente(), TMPDIR: temporarios }, input });
}

const copiaDe = (stderr: Buffer) => /^Seu texto foi salvo em: (.+)$/m.exec(stderr.toString())?.[1] ?? "";

test.each([
  ["texto", Buffer.from("\uFEFFlinha\r\nsem quebra final  "), "Não foi possível gravar"],
  ["não UTF-8", Buffer.from([0x61, 0xff, 0xfe, 0x00]), "UTF-8"],
])("falha com corpo do stdin guarda os bytes originais: %s", (_, bytes, motivo) => {
  mkdirSync(join(raiz, "tmp"));
  const resposta = falhar(bytes);
  expect(resposta.status).toBe(1);
  expect(resposta.stderr.toString()).toContain(motivo);
  const copia = copiaDe(resposta.stderr);
  expect(dirname(dirname(copia))).toBe(join(raiz, "tmp"));
  expect(readFileSync(copia)).toEqual(bytes);
  expect(statSync(copia).mode & 0o777).toBe(0o600);
});

test("sem onde salvar a cópia, o texto sai em stderr", () => {
  const bytes = Buffer.from([0x6f, 0x69, 0x20, 0xff]);
  const resposta = falhar(bytes, undefined, join(raiz, "nao-existe"));
  expect(resposta.status).toBe(1);
  expect(resposta.stderr.includes(bytes)).toBe(true);
  expect(resposta.stderr.toString()).toContain("UTF-8");
});

test.each([
  ["corpo em branco", " \r\n\t", false],
  ["--arquivo", "", true],
])("falha sem criar cópia: %s", (_, input, usarArquivo) => {
  mkdirSync(join(raiz, "tmp"));
  const origem = join(raiz, "origem.txt");
  writeFileSync(origem, "do arquivo");
  const resposta = falhar(input, ["nova", "Sem cópia", ...(usarArquivo ? ["--arquivo", origem] : [])]);
  expect(resposta.status).toBe(1);
  expect(readdirSync(join(raiz, "tmp"))).toEqual([]);
});

test.each([
  [["-alfa"]],
  [["--alfa"]],
  [["-alfa-beta"]],
  [["--", "--limite"]],
  [["--", "--help"]],
  [["-alfa", "--limite", "1"]],
  [["--limite=1", "-alfa"]],
])("buscar trata como termo: %j", (args) => {
  agora(["nova", "Termos"], "use -alfa, --alfa, -alfa-beta, --limite e --help");
  const resposta = agora(["buscar", ...args]);
  expect(resposta.stderr).toBe("");
  expect(resposta.status).toBe(0);
  expect(resposta.stdout).toContain("Termos");
});

test.each([
  [["x", "--limite"]],
  [["x", "--limite="]],
  [["x", "--limite", "-1"]],
  [["x", "--limite=abc"]],
])("buscar rejeita --limite: %j", (args) => {
  const resposta = agora(["buscar", ...args]);
  expect(resposta.status).toBe(1);
  expect(resposta.stderr).toContain("--limite");
});

test("buscar aceita --help depois dos termos", () => {
  expect(agora(["buscar", "x", "--help"]).stdout).toContain("agora nova");
});

test.each([
  [["nova"]],
  [["nova", "a", "b"]],
  [["nova", "  "]],
  [["nova", "Vazia"]],
  [["nova", "a", "--nada"]],
  [["nova", "a", "--arquivo", "/nao/existe"]],
  [["buscar"]],
  [["buscar", "x", "--limite", "0"]],
  [["ler"]],
  [["ler", "inexistente"]],
  [["outro"]],
])("erro sem stack trace: %j", (args) => {
  const resposta = agora(args);
  expect(resposta.status).toBe(1);
  expect(resposta.stdout).toBe("");
  expect(resposta.stderr).not.toBe("");
  expect(resposta.stderr).not.toMatch(/\n\s+at |Erro inesperado/);
});

test.each([[[]], [["ajuda"]], [["--help"]]])("mostra a ajuda: %j", (args) => {
  const resposta = agora(args);
  expect(resposta.status).toBe(0);
  expect(resposta.stdout).toContain("agora nova");
});

test("é executável pelo shebang", () => {
  const resposta = spawnSync(cli, ["ajuda"], { env: ambiente(), encoding: "utf8" });
  expect(resposta.status).toBe(0);
});

test("[E004] buscar não mostra o aviso experimental do SQLite", () => {
  agora(["nova", "Silêncio"], "texto comum");
  const resposta = agora(["buscar", "comum"]);
  expect(resposta.status).toBe(0);
  expect(resposta.stdout).toContain("Silêncio");
  expect(resposta.stderr).toBe("");
});
