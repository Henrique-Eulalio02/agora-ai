import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { criarQuestionario } from "./index.ts";
import { FIM, subirOpenAIFalsa, transmitir, trecho } from "./openai-falsa.ts";

let falsa: Awaited<ReturnType<typeof subirOpenAIFalsa>>;
beforeEach(async () => {
  falsa = await subirOpenAIFalsa();
  vi.stubEnv("OPENAI_BASE_URL", falsa.base);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await falsa.encerrar();
});

const nota = { titulo: "Célula", corpo: "A célula tem membrana." };
const gerar = (quantidade = 5, usada = nota) => criarQuestionario(usada, quantidade, { chave: "ficticia" });
const valida = { enunciado: "O que envolve a célula?", correta: "Membrana", erradas: ["Osso", "Pelo", "Unha"], explicacao: "Está na nota." };

function devolver(dados: unknown) {
  const texto = JSON.stringify(dados);
  falsa.responder = transmitir(trecho(texto.slice(0, 20)), trecho(texto.slice(20)), FIM);
}

test("monta as perguntas com a posição da resposta certa", async () => {
  devolver({ perguntas: Array.from({ length: 5 }, () => valida) });
  const { perguntas } = await gerar();
  expect(perguntas).toHaveLength(5);
  for (const { alternativas, correta } of perguntas) {
    expect([...alternativas].sort()).toEqual(["Membrana", "Osso", "Pelo", "Unha"]);
    expect(alternativas[correta]).toBe("Membrana");
  }
});

test("sorteia a posição da resposta certa", async () => {
  devolver({ perguntas: Array.from({ length: 60 }, () => valida) });
  const posicoes = new Set((await gerar(60)).perguntas.map(({ correta }) => correta));
  expect(posicoes).toEqual(new Set([0, 1, 2, 3]));
});

test("envia a nota, a quantidade e o formato estrito, sem guardar na OpenAI", async () => {
  devolver({ perguntas: [valida] });
  await gerar(7);
  const [pedido] = falsa.recebidos;
  expect(pedido?.store).toBe(false);
  expect(pedido?.input[0]?.content).toContain(nota.corpo);
  expect(pedido?.input[1]?.content).toContain("7 perguntas");
  expect(pedido?.text?.format).toMatchObject({ type: "json_schema", strict: true });
});

test("descarta perguntas malformadas e o que passar da quantidade", async () => {
  const repetida = { ...valida, erradas: ["Membrana", "Pelo", "Unha"] };
  const incompleta = { ...valida, erradas: ["Osso"] };
  devolver({ perguntas: [repetida, incompleta, { ...valida, enunciado: " " }, null, valida, valida, valida] });
  expect((await gerar(2)).perguntas).toHaveLength(2);
});

test.each([["Não posso ajudar."], ["{}"], ['{"perguntas":[]}'], ["null"]])("explica quando não há perguntas: %s", async (texto) => {
  falsa.responder = transmitir(trecho(texto), FIM);
  await expect(gerar()).rejects.toMatchObject({ name: "ErroAgora", message: expect.stringContaining("não conseguiu") });
});

test("não envia uma nota sem texto", async () => {
  await expect(gerar(5, { titulo: "Vazia", corpo: " \n" })).rejects.toMatchObject({ tipo: "entrada" });
  expect(falsa.recebidos).toEqual([]);
});
