import { describe, expect, it } from "vitest";
import { filtrarAproximado } from "./aproximado.ts";

function textos(itens: string[], consulta: string): string[] {
  return filtrarAproximado(itens, consulta, (texto) => texto).map((achado) => achado.item);
}

function destaques(texto: string, consulta: string): string[] {
  const [achado] = filtrarAproximado([texto], consulta, (item) => item);
  return achado?.trechos.map(({ inicio, fim }) => texto.slice(inicio, fim)) ?? [];
}

describe("filtro aproximado", () => {
  it("acha letras em ordem sem diferenciar maiúsculas nem acentos", () => {
    expect(textos(["Regressão linear", "Redes neurais"], "regr lin")).toEqual(["Regressão linear"]);
    expect(textos(["Álgebra"], "ALGE")).toEqual(["Álgebra"]);
    expect(textos(["Algebra"], "álg")).toEqual(["Algebra"]);
    expect(textos(["abc"], "cba")).toEqual([]);
    expect(textos(["ab"], "abc")).toEqual([]);
  });

  it("mantém a ordem original com consulta vazia", () => {
    expect(textos(["b", "a", "c"], "")).toEqual(["b", "a", "c"]);
    expect(textos(["b", "a"], "   ")).toEqual(["b", "a"]);
  });

  it("valoriza início do texto, início de palavra e trechos contíguos", () => {
    expect(textos(["O mar", "Mar aberto"], "mar")).toEqual(["Mar aberto", "O mar"]);
    expect(textos(["Amarelo", "O mar"], "mar")).toEqual(["O mar", "Amarelo"]);
    expect(textos(["xmxaxrx", "xxmarxx"], "mar")).toEqual(["xxmarxx", "xmxaxrx"]);
  });

  it("escolhe o melhor alinhamento e não o primeiro", () => {
    expect(destaques("alfa linear", "lin")).toEqual(["lin"]);
  });

  it("destaca índices do texto original", () => {
    expect(destaques("Regressão linear", "regr lin")).toEqual(["Regr", "lin"]);
    expect(destaques("Regressão linear".normalize("NFD"), "ssao")).toEqual(["ssão".normalize("NFD")]);
    expect(destaques("🧠 Memória", "mem")).toEqual(["Mem"]);
    expect(destaques("İstanbul café", "cafe")).toEqual(["café"]);
    expect(destaques("a 👩‍💻 b", "👩")).toEqual(["👩‍💻"]);
  });
});
