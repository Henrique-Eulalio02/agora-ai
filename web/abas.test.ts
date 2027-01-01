import { describe, expect, it } from "vitest";
import {
  abaAtiva,
  abrir,
  ativar,
  avancar,
  conteudoDe,
  criarAbas,
  fechar,
  novaAba,
  podeAvancar,
  podeVoltar,
  rascunhoNaoSalvo,
  trocarConteudo,
  vizinha,
  voltar,
  type Abas,
  type Rascunho,
} from "./abas.ts";
import type { Conteudo } from "./tipos.ts";

const nota = (id: string): Conteudo => ({ tipo: "nota", id });
const rascunho = (titulo = "", corpo = ""): Rascunho => ({ tipo: "rascunho", titulo, tags: "", corpo });
const atual = (abas: Abas) => conteudoDe(abaAtiva(abas));

describe("abas", () => {
  it("começa com uma aba de início", () => {
    const abas = criarAbas();
    expect(abas.lista).toHaveLength(1);
    expect(atual(abas)).toEqual({ tipo: "inicio" });
  });

  it("abre na aba ativa e guarda o histórico", () => {
    let abas = abrir(abrir(criarAbas(), nota("a")), nota("b"));
    expect(abas.lista).toHaveLength(1);
    expect(atual(abas)).toEqual(nota("b"));
    abas = voltar(abas);
    expect(atual(abas)).toEqual(nota("a"));
    expect(podeAvancar(abaAtiva(abas))).toBe(true);
    expect(atual(avancar(abas))).toEqual(nota("b"));
    abas = abrir(abas, nota("c"));
    expect(podeAvancar(abaAtiva(abas))).toBe(false);
    expect(podeVoltar(abaAtiva(abas))).toBe(true);
  });

  it("não passa dos limites do histórico", () => {
    const abas = criarAbas();
    expect(voltar(abas)).toBe(abas);
    expect(avancar(abas)).toBe(abas);
  });

  it("abre em nova aba quando pedido", () => {
    const abas = abrir(abrir(criarAbas(), nota("a")), nota("b"), true);
    expect(abas.lista.map(conteudoDe)).toEqual([nota("a"), nota("b")]);
    expect(atual(abas)).toEqual(nota("b"));
  });

  it("vai para a aba em que a nota já está aberta", () => {
    let abas = abrir(abrir(criarAbas(), nota("a")), nota("b"), true);
    abas = abrir(abas, nota("a"));
    expect(abas.lista).toHaveLength(2);
    expect(abas.ativa).toBe(abas.lista[0]?.chave);
    expect(abrir(abas, nota("b"), true).lista).toHaveLength(2);
  });

  it("nunca substitui um rascunho com texto", () => {
    const escrito = rascunho("Título");
    const abas = abrir(abrir(criarAbas(), escrito), nota("a"));
    expect(abas.lista.map(conteudoDe)).toEqual([escrito, nota("a")]);
  });

  it("não descarta um rascunho com texto que está à frente no histórico", () => {
    const escrito = rascunho("", "corpo");
    let abas = abrir(abrir(criarAbas(), nota("a")), escrito);
    abas = abrir(voltar(abas), nota("b"));
    expect(abas.lista).toHaveLength(2);
    expect(atual(avancar(ativar(abas, abas.lista[0]?.chave ?? 0)))).toBe(escrito);
  });

  it("troca um rascunho vazio sem deixá-lo no histórico", () => {
    const abas = abrir(abrir(criarAbas(), rascunho()), nota("a"));
    expect(abaAtiva(abas).historico).toEqual([{ tipo: "inicio" }, nota("a")]);
  });

  it("reaproveita o rascunho vazio ao pedir nota nova", () => {
    const abas = abrir(criarAbas(), rascunho());
    expect(abrir(abas, rascunho())).toBe(abas);
    const comTitulo = abrir(abas, rascunho("Do link"));
    expect(comTitulo.lista).toHaveLength(1);
    expect(atual(comTitulo)).toEqual(rascunho("Do link"));
  });

  it("mantém uma única aba de grafo", () => {
    let abas = abrir(criarAbas(), nota("a"));
    abas = abrir(abas, { tipo: "grafo" });
    expect(abas.lista).toHaveLength(2);
    abas = abrir(ativar(abas, 1), { tipo: "grafo" });
    expect(abas.lista).toHaveLength(2);
    expect(atual(abas)).toEqual({ tipo: "grafo" });
  });

  it("ao fechar a última aba deixa uma aba de início", () => {
    const abas = fechar(abrir(criarAbas(), nota("a")), 1);
    expect(abas.lista).toHaveLength(1);
    expect(atual(abas)).toEqual({ tipo: "inicio" });
    expect(abas.ativa).not.toBe(1);
  });

  it("ao fechar a aba ativa escolhe a vizinha, e fechar outra não muda a ativa", () => {
    const abas = novaAba(abrir(abrir(criarAbas(), nota("a")), nota("b"), true));
    const [primeira, segunda, terceira] = abas.lista.map((aba) => aba.chave);
    expect(fechar(ativar(abas, segunda ?? 0), segunda ?? 0).ativa).toBe(terceira);
    expect(fechar(abas, terceira ?? 0).ativa).toBe(segunda);
    expect(fechar(abas, primeira ?? 0).ativa).toBe(terceira);
  });

  it("navega entre vizinhas dando a volta", () => {
    const abas = novaAba(criarAbas());
    expect(vizinha(abas, 1).ativa).toBe(1);
    expect(vizinha(abas, -1).ativa).toBe(1);
    expect(vizinha(vizinha(abas, 1), -1).ativa).toBe(2);
  });

  it("transforma o rascunho salvo em nota sem mudar a aba ativa", () => {
    const escrito = rascunho("Título");
    let abas = novaAba(abrir(criarAbas(), escrito));
    abas = trocarConteudo(abas, escrito, nota("titulo"));
    expect(abas.ativa).toBe(2);
    expect(abas.lista.map(conteudoDe)[0]).toEqual(nota("titulo"));
    expect(abas.lista.some(rascunhoNaoSalvo)).toBe(false);
  });

  it("encontra o rascunho com texto em qualquer posição do histórico", () => {
    const escrito = rascunho("", "x");
    const abas = voltar(abrir(abrir(criarAbas(), nota("a")), escrito));
    expect(rascunhoNaoSalvo(abaAtiva(abas))).toBe(escrito);
  });
});
