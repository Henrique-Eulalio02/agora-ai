import { expect, test } from "vitest";
import { abaAtiva, abrir, conteudoDe, criarAbas } from "./abas.ts";

const questionario = (notaId: string) => ({ tipo: "questionario", notaId, titulo: notaId }) as const;

test("o questionário abre ao lado da nota e não se repete", () => {
  const comNota = abrir(criarAbas(), { tipo: "nota", id: "a" });
  const primeiro = questionario("a");
  const comQuestionario = abrir(comNota, primeiro, true);
  expect(comQuestionario.lista).toHaveLength(2);
  const deVolta = abrir(comQuestionario, { tipo: "nota", id: "a" });
  const outraVez = abrir(deVolta, questionario("a"), true);
  expect(outraVez.lista).toHaveLength(2);
  expect(conteudoDe(abaAtiva(outraVez))).toBe(primeiro);
  expect(abrir(outraVez, questionario("b"), true).lista).toHaveLength(3);
});
