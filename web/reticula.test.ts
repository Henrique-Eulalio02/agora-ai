import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const estilo = readFileSync(new URL("./estilo.css", import.meta.url), "utf8");

const regra = (seletor: string): string => {
  const inicio = `\n${estilo}`.indexOf(`\n${seletor} {`);
  return inicio < 0 ? "" : `\n${estilo}`.slice(inicio, `\n${estilo}`.indexOf("}", inicio));
};

describe("retícula roxa", () => {
  it("usa o roxo do tema", () => {
    expect(regra(":root")).toMatch(/--reticula:\s*radial-gradient\(circle, var\(--roxo-vivo\)/);
  });

  it.each([".centro:has(.inicio)::before", ".cartao::after", ".editor .folha::before"])("decora %s sem capturar cliques", (seletor) => {
    expect(regra(seletor)).toContain("background: var(--reticula)");
    expect(regra(seletor)).toContain("pointer-events: none");
  });

  it("deixa o topo da elipse sem título na tela inicial", () => {
    expect(regra(".centro:has(.inicio) .cabecalho-titulo")).toContain("visibility: hidden");
  });
});
