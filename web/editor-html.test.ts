import { JSDOM } from "jsdom";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { lerHtml } from "./editor-html.ts";

const { window } = new JSDOM();

beforeAll(() => vi.stubGlobal("DOMParser", window.DOMParser));
afterAll(() => vi.unstubAllGlobals());

test.each([
  "texto & <b>n</b>",
  "<p class=MsoNormal>a<o:p></o:p></p><![if !x]>b<![endif]>",
  "<head><style>p{color:red}</style></head><body lang=pt><p>a</body>",
  "<table><tr><td>a<td>b</table><noscript><i>c</i></noscript>",
  '<math><mi>x</mi><annotation encoding="application/x-tex">x</annotation></math><svg viewBox="0 0 1 1"><path d=""/></svg>',
  "<p>a<div>b</p><b><i>c</b>d</i>",
])("lê %s como o navegador leria", (html) => {
  const semComentarios = new window.DOMParser().parseFromString(html, "text/html");
  const comentarios = semComentarios.createNodeIterator(semComentarios, window.NodeFilter.SHOW_COMMENT);
  for (let no = comentarios.nextNode(); no; no = comentarios.nextNode()) (no as Comment).remove();
  expect(lerHtml(html).documentElement.outerHTML).toBe(semComentarios.documentElement.outerHTML);
});

test("descarta eventos e nomes inválidos sem perder o texto", () => {
  const { body } = lerHtml('<p onclick="x()" a"b="1" title="t">um</p><x<y>dois</x<y>');
  expect(body.textContent).toBe("umdois");
  expect(body.querySelector("p")?.getAttributeNames()).toEqual(["title"]);
});

test("aninhamento extremo mantém o texto e não estoura a pilha", () => {
  const { body } = lerHtml(`${"<div>a".repeat(5000)}fim`);
  expect(body.textContent).toBe(`${"a".repeat(5000)}fim`);
});
