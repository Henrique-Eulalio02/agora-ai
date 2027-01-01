import { expect, test } from "vitest";
import { esquema } from "./editor-esquema.ts";
import { documentoParaMarkdown } from "./editor-markdown.ts";

function gravar(href: string): string {
  const link = esquema.text("site", [esquema.mark("ligacao", { href }), esquema.mark("negrito")]);
  const paragrafo = esquema.node("paragrafo", null, [esquema.text("veja "), link]);
  return documentoParaMarkdown(esquema.node("doc", null, [paragrafo]));
}

test("link sem a barra final é gravado, com a formatação", () => {
  expect(gravar("https://exemplo.com")).toBe("veja [**site**](https://exemplo.com/)");
  expect(gravar("HTTPS://Exemplo.com/Ação")).toBe("veja [**site**](https://exemplo.com/A%C3%A7%C3%A3o)");
});

test("endereço inválido ou proibido perde só o link", () => {
  expect(gravar("https://")).toBe("veja **site**");
  expect(gravar("javascript:alert(1)")).toBe("veja **site**");
});
