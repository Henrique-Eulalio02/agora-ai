import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { lerEstatico } from "./estaticos.ts";

const raizWeb = fileURLToPath(new URL("../../web/", import.meta.url));

test("entrega o editor em um único módulo, sem importações pendentes", () => {
  const { tipo, conteudo } = lerEstatico(raizWeb, "/vendor/prosemirror.js")!;
  expect(tipo).toContain("text/javascript");
  expect(conteudo).toContain("EditorView");
  expect(conteudo).not.toMatch(/\bfrom\s*["']/);
});

test("não entrega outros pacotes", () => {
  expect(lerEstatico(raizWeb, "/vendor/esbuild.js")).toBeUndefined();
  expect(lerEstatico(raizWeb, "/vendor/constructor")).toBeUndefined();
});

test("entrega o leitor de XML em um único módulo, sem importações pendentes", () => {
  const { conteudo } = lerEstatico(raizWeb, "/vendor/saxes.js")!;
  expect(conteudo).toContain("SaxesParser");
  expect(conteudo).not.toMatch(/\bfrom\s*["']/);
});
