import { describe, expect, it } from "vitest";
import type { ResumoNota } from "../src/contratos.ts";
import { calcularPosicoes, montarGrafo, simular } from "./grafo-dados.ts";

function nota(id: string, tags: string[] = []): ResumoNota {
  return { id, titulo: `Título ${id}`, tags, criado: "2027-01-01T00:00:00.000Z" };
}

function distancia(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

describe("dados do grafo", () => {
  it("cria nós de notas e tags sem colisão de ids, com arestas e contagem", () => {
    const { nos, arestas } = montarGrafo([nota("tag:x", ["x", "x"]), nota("x", ["x"])]);

    expect(new Set(nos.map((no) => no.id)).size).toBe(3);
    expect(arestas).toHaveLength(2);
    expect(nos.find((no) => no.tipo === "tag")).toMatchObject({ chave: "x", rotulo: "#x", ligacoes: 2 });
    expect(nos.filter((no) => no.tipo === "nota").map((no) => no.ligacoes)).toEqual([1, 1]);
  });

  it("calcula posições determinísticas e aproxima o que está ligado", () => {
    const grafo = montarGrafo([nota("a", ["t"]), nota("b", ["t"]), nota("c"), nota("d")]);
    const posicoes = calcularPosicoes(grafo);
    const de = (id: string) => posicoes.get(id)!;

    expect(calcularPosicoes(grafo)).toEqual(posicoes);
    expect(distancia(de("nota:a"), de("tag:t"))).toBeLessThan(distancia(de("nota:a"), de("nota:d")));
    expect(distancia(de("nota:c"), de("nota:d"))).toBeGreaterThan(20);
  });

  it("separa nós coincidentes sem produzir NaN", () => {
    const origem = { x: 0, y: 0 };
    const pontos = simular([origem, origem, origem], [[0, 1]]);

    for (const { x, y } of pontos) expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    expect(distancia(pontos[0]!, pontos[2]!)).toBeGreaterThan(1);
  });

  it("aceita grafo vazio", () => {
    expect(calcularPosicoes(montarGrafo([])).size).toBe(0);
  });

  it("posiciona 500 notas em tempo curto", () => {
    const notas = Array.from({ length: 500 }, (_, i) => nota(`n${i}`, [`t${i % 40}`, `u${i % 7}`]));
    const inicio = performance.now();
    const posicoes = calcularPosicoes(montarGrafo(notas));

    expect(performance.now() - inicio).toBeLessThan(5000);
    expect([...posicoes.values()].every(({ x, y }) => Number.isFinite(x + y))).toBe(true);
  });
});
