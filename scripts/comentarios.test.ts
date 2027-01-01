import { expect, test } from "vitest";
import { linhasComComentario } from "./comentarios.ts";

test("encontra comentários de linha, de bloco e diretivas", () => {
  expect(linhasComComentario("a.ts", "const a = 1;\n// motivo\n/* bloco */\n// @ts-ignore\n")).toEqual([2, 3, 4]);
  expect(linhasComComentario("a.tsx", "const a = <p>{/* nota */}</p>;\n")).toEqual([1]);
});

test("não confunde textos e endereços com comentários", () => {
  const codigo = 'const a = "https://x.com // y";\nconst b = `/* z */`;\nconst c = /\\/\\//;\n';
  expect(linhasComComentario("a.ts", codigo)).toEqual([]);
  expect(linhasComComentario("a.tsx", "const a = <a>https://x.com</a>;\n")).toEqual([]);
});

test("em shell, aceita só a primeira linha com #!", () => {
  expect(linhasComComentario("a.sh", "#!/bin/sh\n# nota\nls # fim\necho ${#x}\n")).toEqual([2, 3]);
});

test("encontra comentários em CSS e HTML", () => {
  expect(linhasComComentario("a.css", "p {}\n/* nota */\n")).toEqual([2]);
  expect(linhasComComentario("a.html", "<p></p>\n<!-- nota -->\n")).toEqual([2]);
});
