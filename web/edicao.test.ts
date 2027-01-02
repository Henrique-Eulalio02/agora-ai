import { expect, test } from "vitest";
import { acrescentarAoCorpo, conversaoPreserva, corpoParaGravar, separarTags } from "./edicao.ts";

test.each([
  ["texto comum", "# T\n\ntexto **a** _b_ `c`\n\n\n\n* x\n* y\n"],
  ["diagrama", "antes\n\n```mermaid\ngraph TD\n  A[\"x\"] --> B\n```\n\ndepois\n"],
  ["tabela", "| a | b |\n|---|:-:|\n| 1 | 2 |\n"],
  ["quebras de linha", "um\ndois\r\ntrês\r\n"],
  ["listas e tarefas", "- a\n  - b\n- [ ] t\n- [x] u\n\n3. c\n4. d\n"],
  ["ligações e estilos", "[[Nota#Seção|apelido]] #tag <u>b</u> ==c== [d](https://x.com/a)\n"],
  ["pontuação", "x_y 2 * 3 (a) a-b 1.5 #tag $5 50% a/b: \"c\" 2 < 3 & 4\n"],
  ["nota de rodapé com frase", "texto[^1]\n\n[^1]: fonte de exemplo\n"],
  ["imagem", "![alt](https://x.com/a.png)\n"],
])("o editor visual preserva: %s", (_, corpo) => {
  expect(conversaoPreserva(corpo)).toBe(true);
});

test.each([
  ["HTML", '<div class="x">oi</div>\n'],
  ["comentário", "a\n\n<!-- c -->\n"],
  ["nota de rodapé", "texto[^1]\n\n[^1]: nota\n"],
  ["referência", "[a][b]\n\n[b]: https://x.com\n"],
  ["fórmula em bloco", "$$\nx_1\n$$\n"],
  ["callout", "> [!note] Título\n> texto\n"],
  ["título de link", '[a](https://x.com "dica")\n'],
  ["escape", "2 \\* 3 e \\{a\\}\n"],
  ["entidade", "a&nbsp;b\n"],
])("pede o modo fonte: %s", (_, corpo) => {
  expect(conversaoPreserva(corpo)).toBe(false);
});

test("grava com as quebras de linha e o fim do original", () => {
  expect(corpoParaGravar("a\nc", "a\r\nb\r\n")).toBe("a\r\nc\r\n");
  expect(corpoParaGravar("a\nc", "a\nb\n")).toBe("a\nc\n");
  expect(corpoParaGravar("a\nc", "a\nb")).toBe("a\nc");
  expect(corpoParaGravar("a\r\nb\n", "a\r\nb\n")).toBe("a\r\nb\n");
});

test("acrescenta depois de uma linha em branco", () => {
  expect(acrescentarAoCorpo("a\n", "\nb\n")).toBe("a\n\nb");
  expect(acrescentarAoCorpo(" ", "b")).toBe("b");
});

test("separa as tags", () => {
  expect(separarTags(" a, ,b ")).toEqual(["a", "b"]);
});

test("com quebras misturadas, as linhas não tocadas ficam como estavam", () => {
  expect(corpoParaGravar("X\nb\nc", "a\r\nb\nc\n")).toBe("X\r\nb\nc\n");
  expect(corpoParaGravar("a\nnova\nb\nc", "a\nb\r\nc\n")).toBe("a\nnova\nb\r\nc\n");
  expect(corpoParaGravar("X\nb\nc\nY", "a\r\nb\nc\r\nd")).toBe("X\r\nb\nc\r\nY");
});
