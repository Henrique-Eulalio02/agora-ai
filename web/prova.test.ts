import { expect, test } from "vitest";
import { avancarPergunta, iniciarProva, perguntaAtual, perguntasErradas, responder, respostaAtual } from "./prova.ts";

const pergunta = (enunciado: string, correta: number) => ({ enunciado, correta, alternativas: ["a", "b", "c", "d"], explicacao: "x" });
const perguntas = [pergunta("um", 0), pergunta("dois", 1), pergunta("três", 2)];

test("percorre a prova e separa as erradas", () => {
  let prova = iniciarProva(perguntas);
  for (const resposta of [0, 3, 2]) prova = avancarPergunta(responder(prova, resposta));
  expect(perguntaAtual(prova)).toBeUndefined();
  expect(perguntasErradas(prova).map(({ enunciado }) => enunciado)).toEqual(["dois"]);
});

test("não troca uma resposta já conferida", () => {
  const prova = responder(iniciarProva(perguntas), 3);
  expect(respostaAtual(responder(prova, 0))).toBe(3);
});

test("não avança sem resposta nem aceita alternativa inexistente", () => {
  const prova = iniciarProva(perguntas);
  expect(avancarPergunta(prova)).toBe(prova);
  expect(responder(prova, 4)).toBe(prova);
});
