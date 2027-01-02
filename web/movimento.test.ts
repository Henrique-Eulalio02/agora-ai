import { describe, expect, test } from "vitest";
import { destinoDaFaixa, faixaDosBlocos, moverNoTexto, type Direcao } from "./movimento.ts";

const NOTA = "intro\n\n## A\na1\n\na2\n\n## B\n\nb1\n\n### B.1\n\nb2\n\n## C\n\nc1\n";

function mover(texto: string, trecho: string, direcao: Direcao): string | undefined {
  const de = texto.indexOf(trecho);
  const troca = moverNoTexto(texto, { de, ate: de + trecho.length }, direcao);
  return troca && texto.slice(0, troca.de) + troca.novo + texto.slice(troca.ate);
}

describe("destino dos blocos", () => {
  test.each([
    ["um parágrafo sobe um bloco", [0, 0, 0], 2, 2, "subir", 1],
    ["um parágrafo desce um bloco", [0, 0, 0], 0, 0, "descer", 2],
    ["o primeiro não sobe", [0, 0], 0, 0, "subir", undefined],
    ["o último não desce", [0, 0], 1, 1, "descer", undefined],
    ["a seção pula a irmã de cima", [2, 0, 3, 0, 2, 0], 4, 4, "subir", 0],
    ["a seção pula a irmã de baixo", [2, 0, 2, 0, 3, 0, 1], 0, 0, "descer", 6],
    ["a subseção entra na seção seguinte", [1, 2, 0, 1, 0, 2, 0], 1, 1, "descer", 5],
    ["a seção sem títulos acima sobe um bloco", [0, 0, 2, 0], 2, 2, "subir", 1],
    ["vários blocos com título andam como seção", [2, 0, 2, 0, 0, 2, 0], 4, 6, "subir", 2],
  ] as const)("%s", (_, niveis, primeiro, ultimo, direcao, destino) => {
    expect(destinoDaFaixa(niveis, faixaDosBlocos(niveis, primeiro, ultimo), direcao)).toBe(destino);
  });
});

describe("no modo fonte", () => {
  test("move um parágrafo para outra seção", () => {
    expect(mover(NOTA, "a2", "descer")).toBe("intro\n\n## A\na1\n\n## B\n\na2\n\nb1\n\n### B.1\n\nb2\n\n## C\n\nc1\n");
  });

  test("leva a seção inteira e guarda as quebras de dentro dela", () => {
    expect(mover(NOTA, "## A", "descer")).toBe("intro\n\n## B\n\nb1\n\n### B.1\n\nb2\n\n## A\na1\n\na2\n\n## C\n\nc1\n");
  });

  test("separa blocos que estavam colados", () => {
    expect(mover("# T\num\n## X\ndois", "um", "descer")).toBe("# T\n\n## X\n\num\n\ndois");
  });

  test("ida e volta mantém o texto e a seleção", () => {
    const de = NOTA.indexOf("## C");
    const subida = moverNoTexto(NOTA, { de, ate: de }, "subir")!;
    const texto = NOTA.slice(0, subida.de) + subida.novo + NOTA.slice(subida.ate);
    expect(texto.slice(subida.selecao.de, subida.selecao.ate)).toBe("## C\n\nc1");
    const descida = moverNoTexto(texto, subida.selecao, "descer")!;
    expect(texto.slice(0, descida.de) + descida.novo + texto.slice(descida.ate)).toBe(NOTA);
  });

  test("um bloco de código com títulos e linhas em branco anda inteiro", () => {
    const codigo = "```mermaid\nflowchart TD\n\n# x\n  a --> b\n```";
    expect(mover(`um\n\n${codigo}`, "a --> b", "subir")).toBe(`${codigo}\n\num`);
  });

  test("não move o que engoliria o resto da nota", () => {
    expect(mover("um\n\n```js\naberto", "aberto", "subir")).toBeUndefined();
  });

  test("não faz nada em uma nota vazia", () => {
    expect(moverNoTexto("", { de: 0, ate: 0 }, "subir")).toBeUndefined();
  });
});
