import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { validarMural } from "./erros.ts";

let raiz: string;

beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "mural-"));
  mkdirSync(join(raiz, ".github/workflows"), { recursive: true });
  writeFileSync(join(raiz, ".github/workflows/ci.yml"), "on: push\njobs:\n  testes:\n    runs-on: x\n");
  writeFileSync(join(raiz, "a.test.ts"), 'test("[E001] não volta", () => {});\n');
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

function mural(opcoes: { id?: string; vezes?: string; verificacao?: string; extra?: string } = {}) {
  const { id = "E001", vezes = "1", verificacao = "teste:a.test.ts", extra = "" } = opcoes;
  const texto = `# Mural
## ${id} — Algo quebrou
- **Data:** 2027-01-01
- **Ocorrências:** ${vezes}
- **Sintoma:** s
- **Causa:** c
- **Correção:** c
- **Regra:** r
- **Verificação:** ${verificacao}
${extra}`;
  writeFileSync(join(raiz, "ERROS.md"), texto);
  return validarMural(raiz);
}

test("aceita verificação por teste e por job do CI", () => {
  expect(mural()).toEqual([]);
  expect(mural({ verificacao: "ci:testes" })).toEqual([]);
});

test("recusa verificação que não existe", () => {
  expect(mural({ verificacao: "teste:sumiu.test.ts" })).toHaveLength(1);
  expect(mural({ verificacao: "ci:sumiu" })).toHaveLength(1);
  expect(mural({ verificacao: "vou tomar cuidado" })).toHaveLength(1);
});

test("recusa teste pulado ou sem o código do erro", () => {
  writeFileSync(join(raiz, "a.test.ts"), 'test.skip("[E001] não volta", () => {});\n');
  expect(mural()).toHaveLength(1);
  writeFileSync(join(raiz, "a.test.ts"), 'test("outro", () => {});\n');
  expect(mural()).toHaveLength(1);
});

test("repetição exige explicar por que a proteção falhou", () => {
  expect(mural({ vezes: "2" })).toHaveLength(1);
  expect(mural({ vezes: "2", extra: "- **Reincidência:** 2027-01-02, motivo e barreira\n" })).toEqual([]);
});

test("recusa campo vazio, numeração pulada e mural ausente", () => {
  expect(mural({ vezes: "" }).length).toBeGreaterThan(0);
  expect(mural({ id: "E002" })).toHaveLength(1);
  rmSync(join(raiz, "ERROS.md"));
  expect(validarMural(raiz)).toEqual(["ERROS.md não existe."]);
});

test("[E002] comentário aberto não esconde erros do mural", () => {
  mural();
  const caminho = join(raiz, "ERROS.md");
  const original = readFileSync(caminho, "utf8");
  writeFileSync(caminho, original.replace("# Mural", "# Mural\n<!-- modelo\n## E000 — x\n-->"));
  expect(validarMural(raiz)).toEqual([]);
  writeFileSync(caminho, original.replace("# Mural", "# Mural\n<!-- sem fechar"));
  expect(validarMural(raiz)).toContain("Há um comentário sem fechar.");
});
