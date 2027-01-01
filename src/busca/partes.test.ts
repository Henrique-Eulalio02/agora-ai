import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { InterpretarNota, TipoErro } from "../contratos.ts";
import { buscar } from "./index.ts";

const interpretar: InterpretarNota = (conteudo) => {
  const [titulo = "", ...resto] = conteudo.split("\n");
  return { id: titulo, titulo, tags: [], criado: "", corpo: resto.join("\n") };
};

let vault: string;
beforeEach(() => {
  vault = mkdtempSync(join(tmpdir(), "agora-partes-"));
});
afterEach(() => rmSync(vault, { recursive: true, force: true }));

const gravar = (conteudo: string) => writeFileSync(join(vault, "a.md"), conteudo);
const procurar = (consulta: string) => buscar(vault, consulta, { interpretar }).resultados;

describe("partes do trecho", () => {
  test("marca os termos encontrados sem colchetes", () => {
    gravar("Nota\nA regressão\nlinear ajusta uma reta.");
    const [resultado] = procurar("regress reta");
    expect(resultado?.trecho).toBe("A [regressão] linear ajusta uma [reta].");
    expect(resultado?.partes).toEqual([
      { texto: "A ", destaque: false },
      { texto: "regressão", destaque: true },
      { texto: " linear ajusta uma ", destaque: false },
      { texto: "reta", destaque: true },
      { texto: ".", destaque: false },
    ]);
  });

  test("mantém os colchetes do usuário como texto normal", () => {
    gravar("Nota\n[[alfa]] e [beta]");
    const [resultado] = procurar("alfa");
    expect(resultado?.trecho).toBe("[[[alfa]]] e [beta]");
    expect(resultado?.partes).toEqual([
      { texto: "[[", destaque: false },
      { texto: "alfa", destaque: true },
      { texto: "]] e [beta]", destaque: false },
    ]);
  });

  test("não confunde caracteres de controle do texto com destaque", () => {
    gravar("Nota\n\u0001 \u0002x\u0002 alfa \u0003y\u0003");
    const [resultado] = procurar("alfa");
    expect(resultado?.partes).toEqual([
      { texto: "\u0001 \u0002x\u0002 ", destaque: false },
      { texto: "alfa", destaque: true },
      { texto: " \u0003y\u0003", destaque: false },
    ]);
    expect(resultado?.trecho).toBe("\u0001 \u0002x\u0002 [alfa] \u0003y\u0003");
  });

  test("não toma caractere de controle do corpo por termo encontrado nele", () => {
    gravar("zebra\n## Um\n\u0001 um\n## Dois\n\u0001 dois");
    expect(procurar("zebra").map((r) => r.secao)).toEqual([""]);
  });

  test("marca o termo quando só o título casa", () => {
    gravar("zebra\nnada");
    expect(procurar("zebra")[0]?.partes).toEqual([{ texto: "zebra", destaque: true }]);
  });
});

describe("tipo do erro", () => {
  const tipo = (tipoEsperado: TipoErro, consulta = "alfa") =>
    expect(() => procurar(consulta)).toThrow(expect.objectContaining({ name: "ErroAgora", tipo: tipoEsperado }));

  test("consulta sem palavras é erro de entrada", () => {
    tipo("entrada", "*");
  });

  test("índice preso por outro processo é erro de ocupado", { timeout: 15000 }, () => {
    gravar("Nota\nalfa");
    procurar("alfa");
    const db = new DatabaseSync(join(vault, ".agora", "index.db"));
    db.exec("BEGIN EXCLUSIVE");
    try {
      tipo("ocupado");
    } finally {
      db.close();
    }
  });

  test(".agora que não é pasta é erro de ambiente", () => {
    writeFileSync(join(vault, ".agora"), "x");
    tipo("ambiente");
  });

  test.each([
    ["sem escrita", 0o500, false],
    ["sem leitura", 0o300, true],
  ])("vault %s é erro de ambiente", (_, modo, indexado) => {
    gravar("Nota\nalfa");
    if (indexado) procurar("alfa");
    chmodSync(vault, modo);
    try {
      tipo("ambiente");
    } finally {
      chmodSync(vault, 0o700);
    }
  });
});
