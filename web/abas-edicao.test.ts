import { expect, test } from "vitest";
import type { Conteudo } from "./tipos.ts";
import {
  abaAtiva,
  abrir,
  conteudoDe,
  criarAbas,
  edicaoAproveitavel,
  edicaoDaNota,
  esquecerNota,
  irPara,
  rascunhoNaoSalvo,
  trocarConteudo,
  type Abas,
  type Edicao,
} from "./abas.ts";

const nota = (id: string) => ({ tipo: "nota", id }) as const;

function editar(abas: Abas, id: string): { abas: Abas; edicao: Edicao } {
  const leitura = conteudoDe(abaAtiva(abas));
  const original = { titulo: id, tags: "", corpo: "texto" };
  const edicao: Edicao = { tipo: "edicao", id, versao: '"1"', ...original, original, tagsOriginais: [], leitura };
  return { abas: trocarConteudo(abas, leitura, edicao), edicao };
}

test("só uma edição alterada conta como não salva", () => {
  const { abas, edicao } = editar(abrir(criarAbas(), nota("a")), "a");
  expect(rascunhoNaoSalvo(abaAtiva(abas))).toBeUndefined();
  edicao.corpo = "outro";
  expect(rascunhoNaoSalvo(abaAtiva(abas))).toBe(edicao);
});

test("abrir a nota leva à edição, e sair de uma edição alterada usa outra aba", () => {
  const { abas, edicao } = editar(abrir(criarAbas(), nota("a")), "a");
  edicao.titulo = "novo";
  const comOutra = abrir(abas, nota("b"));
  expect(comOutra.lista).toHaveLength(2);
  const deVolta = abrir(comOutra, nota("a"));
  expect(deVolta.lista).toHaveLength(2);
  expect(conteudoDe(abaAtiva(deVolta))).toBe(edicao);
});

test("encontra uma edição que ficou no histórico", () => {
  const { abas, edicao } = editar(abrir(criarAbas(), nota("a")), "a");
  const adiante = abrir(abas, nota("b"));
  expect(edicaoDaNota(adiante, "a")).toBe(edicao);
  expect(conteudoDe(abaAtiva(irPara(adiante, edicao)))).toBe(edicao);
  expect(edicaoDaNota(adiante, "b")).toBeUndefined();
});

test("esquecer a nota limpa o histórico e fecha a aba que só tinha ela", () => {
  const comDuas = abrir(abrir(abrir(criarAbas(), nota("a")), nota("b")), nota("c"), true);
  const semC = esquecerNota(comDuas, "c");
  expect(semC.lista).toHaveLength(1);
  expect(conteudoDe(abaAtiva(semC))).toEqual(nota("b"));
  const semB = esquecerNota(semC, "b");
  expect(conteudoDe(abaAtiva(semB))).toEqual(nota("a"));
  const vazia = esquecerNota(abrir({ ...criarAbas() }, nota("a"), true), "a");
  expect(conteudoDe(abaAtiva(vazia))).toEqual({ tipo: "inicio" });
});

test("só reaproveita uma edição alterada ou feita sobre a versão atual", () => {
  const original = { titulo: "Alfa", tags: "", corpo: "texto" };
  const leitura: Conteudo = { tipo: "nota", id: "a" };
  const edicao: Edicao = { tipo: "edicao", id: "a", versao: "v1", ...original, original, tagsOriginais: [], leitura };
  const abertas = abrir(criarAbas(), edicao);
  expect(edicaoAproveitavel(abertas, "a", "v1")).toBe(edicao);
  expect(edicaoAproveitavel(abertas, "a", "v2")).toBeUndefined();
  edicao.corpo = "mudei";
  expect(edicaoAproveitavel(abertas, "a", "v2")).toBe(edicao);
});
