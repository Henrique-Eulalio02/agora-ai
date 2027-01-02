import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { lerChave } from "./chave.ts";

let pasta: string;
let arquivo: string;
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), "agora-chave-"));
  arquivo = join(pasta, ".env");
});
afterEach(() => rmSync(pasta, { recursive: true, force: true }));

test("lê a chave do arquivo .env", () => {
  writeFileSync(arquivo, 'OUTRA=1\nOPENAI_API_KEY="chave-do-arquivo"\n');
  expect(lerChave({}, arquivo)).toBe("chave-do-arquivo");
});

test("a variável de ambiente vale mais que o arquivo", () => {
  writeFileSync(arquivo, "OPENAI_API_KEY=chave-do-arquivo\n");
  expect(lerChave({ OPENAI_API_KEY: " chave-do-ambiente\n" }, arquivo)).toBe("chave-do-ambiente");
});

test.each([["OUTRA=1\n"], ["OPENAI_API_KEY=\n"], [undefined]])("explica como preencher a chave que falta: %j", (texto) => {
  if (texto !== undefined) writeFileSync(arquivo, texto);
  expect(() => lerChave({}, arquivo)).toThrow(/Falta a chave.*OPENAI_API_KEY.*\.env/);
});

test("recusa uma chave com caracteres inválidos sem mostrá-la", () => {
  writeFileSync(arquivo, "OPENAI_API_KEY=chave “colada”\n");
  expect(() => lerChave({}, arquivo)).toThrow(/^A chave em OPENAI_API_KEY tem caracteres inválidos\. Copie-a de novo\.$/);
});

test("explica quando o .env não pode ser lido", () => {
  mkdirSync(arquivo);
  expect(() => lerChave({}, arquivo)).toThrow("Não foi possível ler o arquivo .env.");
});
