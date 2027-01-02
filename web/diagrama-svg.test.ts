import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { prepararSvg } from "./diagrama-svg.ts";

beforeAll(() => {
  const { window } = new JSDOM();
  vi.stubGlobal("DOMParser", window.DOMParser);
  vi.stubGlobal("XMLSerializer", window.XMLSerializer);
});
afterAll(() => vi.unstubAllGlobals());

test("completa o espaço de nomes e usa o tamanho da viewBox", () => {
  const pronto = prepararSvg('\n<svg viewBox="0 0 200 100"><text>Célula</text></svg>\n');
  expect(pronto?.tamanho).toEqual({ largura: 200, altura: 100 });
  expect(pronto?.svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  expect(pronto?.svg).toContain("Célula");
});

test.each([
  ['<svg width="80" height="40px"/>', { largura: 80, altura: 40 }],
  ['<svg width="100%" height="100%" viewBox="0,0,30,20"/>', { largura: 30, altura: 20 }],
  ["<svg/>", { largura: 300, altura: 150 }],
  ['<svg viewBox="0 0 0 0"/>', { largura: 300, altura: 150 }],
])("descobre o tamanho de %s", (codigo, tamanho) => {
  const pronto = prepararSvg(codigo);
  expect(pronto?.tamanho).toEqual(tamanho);
  expect(pronto?.svg).toContain("viewBox=");
});

test.each(["", "texto", "<svg><rect></svg>", "<html><svg/></html>", '<svg xmlns="http://exemplo.com"/>'])(
  "recusa o que não é um SVG válido: %j",
  (codigo) => expect(prepararSvg(codigo)).toBeUndefined(),
);

test("reescreve só a raiz e preserva o resto do desenho", () => {
  const pronto = prepararSvg('<?xml version="1.0"?><svg viewBox="0 0 10 20" data-nota="a &amp; &quot;b&quot;"><text>1 &lt; 2</text></svg>');
  expect(pronto?.svg).toBe(
    '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 20" data-nota="a &amp; &quot;b&quot;" width="10" height="20"><text>1 &lt; 2</text></svg>',
  );
});

test("[E008] os diagramas não passam o texto da nota a um leitor de DOM", () => {
  for (const nome of ["diagrama-svg.ts", "diagrama.ts", "moldura.ts"]) {
    const codigo = readFileSync(new URL(nome, import.meta.url), "utf8");
    expect(codigo).not.toMatch(/parseFromString|createContextualFragment/);
  }
});
