import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { ErroAgora } from "../contratos.ts";
import type { InterpretarNota } from "../contratos.ts";
import { buscar } from "./index.ts";

const interpretar: InterpretarNota = (conteudo) => {
  const [cabecalho = "", ...resto] = conteudo.split("\n");
  const [titulo = "", tags = ""] = cabecalho.split("|");
  if (titulo === "INVALIDA") throw new ErroAgora("nota inválida");
  return { id: titulo, titulo, tags: tags ? tags.split(",") : [], criado: "", corpo: resto.join("\n") };
};

let vault: string;
beforeEach(() => {
  vault = mkdtempSync(join(tmpdir(), "agora-busca-"));
});
afterEach(() => rmSync(vault, { recursive: true, force: true }));

const gravar = (arquivo: string, conteudo: string) => writeFileSync(join(vault, arquivo), conteudo);
const procurar = (consulta: string, limite?: number) =>
  buscar(vault, consulta, { interpretar, ...(limite === undefined ? {} : { limite }) });
const indice = () => join(vault, ".agora", "index.db");

describe("consulta", () => {
  test("acha por prefixo e sem acento, com trecho em uma linha", () => {
    gravar("a.md", "Estatística\nA regressão\nlinear ajusta uma reta.");
    const [r] = procurar("regress").resultados;
    expect(r).toMatchObject({ id: "Estatística", arquivo: "a.md", secao: "" });
    expect(r?.trecho).toBe("A [regressão] linear ajusta uma reta.");
    expect(procurar("REGRESSAO estatistica").resultados).toHaveLength(1);
  });

  test("exige todas as palavras na mesma seção", () => {
    gravar("a.md", "Nota\n## Um\nalfa\n## Dois\nbeta");
    expect(procurar("alfa beta").resultados).toEqual([]);
    expect(procurar("alfa um nota").resultados.map((r) => r.secao)).toEqual(["Um"]);
  });

  test("acha só por título ou tag, sem repetir a nota por seção", () => {
    gravar("a.md", "Cálculo|matematica\n## Um\nx\n## Dois\ny");
    gravar("vazia.md", "Vazia|solta");
    for (const consulta of ["calculo", "matematica"]) {
      expect(procurar(consulta).resultados.map((r) => r.arquivo)).toEqual(["a.md"]);
    }
    expect(procurar("solta").resultados.map((r) => r.arquivo)).toEqual(["vazia.md"]);
  });

  test("título pesa mais que seção e tag, que pesam mais que corpo", () => {
    gravar("corpo.md", "Um\nzebra");
    gravar("secao.md", "Dois\n## zebra\nx");
    gravar("titulo.md", "zebra\nx");
    gravar("outra.md", "Outra\nnada");
    expect(procurar("zebra").resultados.map((r) => r.arquivo)).toEqual(["titulo.md", "secao.md", "corpo.md"]);
    expect(procurar("zebra", 2).resultados).toHaveLength(2);
  });

  test("ignora headings dentro de blocos de código", () => {
    gravar("a.md", "Nota\nintro\n# Real ##\n```sh\n# comentario\n```\n~~~~\n~~~\n## outro\n~~~~\nfim");
    for (const consulta of ["comentario", "outro", "fim"]) {
      expect(procurar(consulta).resultados.map((r) => r.secao)).toEqual(["Real"]);
    }
    expect(procurar("intro").resultados[0]?.secao).toBe("");
  });

  test("não indica seção quando só o título ou as tags casam", () => {
    gravar("a.md", "Cálculo|matematica\n## Um\nx\n## Dois\ny");
    for (const consulta of ["calculo", "matematica"]) {
      expect(procurar(consulta).resultados.map((r) => r.secao)).toEqual([""]);
    }
  });

  test.each(["- ", "* ", "1. ", "- - ", "-\t", "- a\n  - ", "- a\n  - b\n    1. "])(
    "ignora headings em cerca aberta no item de lista %j",
    (item) => {
      const recuo = " ".repeat(item.split("\n").at(-1)!.replace(/\t/g, "   ").length);
      for (const cerca of ["```", "~~~"]) {
        const bloco = [`${item}${cerca}sh`, `${recuo}# comentario`, "", `${recuo}${cerca}`];
        gravar("a.md", ["Nota", "## Antes", ...bloco, "## Depois", "fim"].join("\n"));
        expect(procurar("comentario").resultados.map((r) => r.secao)).toEqual(["Antes"]);
        expect(procurar("fim").resultados.map((r) => r.secao)).toEqual(["Depois"]);
      }
    },
  );

  test("encerra a cerca sem fechamento quando o item de lista acaba", () => {
    gravar("a.md", "Nota\n- ```sh\n  ls\n\n## Depois\nfim");
    expect(procurar("fim").resultados.map((r) => r.secao)).toEqual(["Depois"]);
  });

  test("trata a consulta como texto puro", () => {
    gravar("a.md", "Nota\nalfa and or near beta");
    for (const consulta of ['"alfa', "alfa*", "-alfa", "corpo:alfa", "(alfa)", "AND", "OR NEAR(alfa, beta)", "^alfa +"]) {
      expect(() => procurar(consulta)).not.toThrow();
    }
    expect(procurar("alfa OR inexistente").resultados).toEqual([]);
  });

  test("recusa consulta sem palavras e limite inválido", () => {
    for (const consulta of ["", "   ", '"*-:()', "_"]) expect(() => procurar(consulta)).toThrow(ErroAgora);
    for (const limite of [0, -1, 1.5, Number.NaN]) expect(() => procurar("a", limite)).toThrow(ErroAgora);
  });
});

describe("sincronização", () => {
  test("acompanha arquivos alterados, novos e removidos", () => {
    gravar("a.md", "A\nalfa");
    utimesSync(join(vault, "a.md"), 1000, 1000);
    expect(procurar("alfa").resultados).toHaveLength(1);
    gravar("a.md", "A\nbeta");
    gravar("b.md", "B\ngama");
    expect(procurar("alfa").resultados).toEqual([]);
    expect(procurar("beta").resultados).toHaveLength(1);
    expect(procurar("gama").resultados).toHaveLength(1);
    rmSync(join(vault, "b.md"));
    expect(procurar("gama").resultados).toEqual([]);
  });

  test("não relê o que não mudou", () => {
    gravar("a.md", "A\nalfa");
    procurar("alfa");
    const falhar = () => {
      throw new Error("releu");
    };
    expect(buscar(vault, "alfa", { interpretar: falhar }).avisos).toEqual([]);
  });

  test("avisa sobre arquivo inválido em toda busca e remove o conteúdo antigo", () => {
    gravar("a.md", "A\nalfa");
    gravar("b.md", "B\nbeta");
    procurar("alfa");
    gravar("a.md", "INVALIDA\nalfa");
    for (let i = 0; i < 2; i++) {
      expect(procurar("alfa")).toEqual({ resultados: [], avisos: [{ arquivo: "a.md", motivo: "nota inválida" }] });
    }
    expect(procurar("beta").resultados).toHaveLength(1);
    gravar("a.md", "A\nalfa de novo");
    expect(procurar("alfa").avisos).toEqual([]);
  });

  test("avisa sobre arquivo que não é UTF-8 até ele ser corrigido", () => {
    gravar("a.md", "A\nalfa");
    procurar("alfa");
    writeFileSync(join(vault, "a.md"), Buffer.from("A\nalfa ação", "latin1"));
    const avisos = [{ arquivo: "a.md", motivo: "O arquivo não é um texto UTF-8 válido." }];
    for (let i = 0; i < 2; i++) expect(procurar("alfa")).toEqual({ resultados: [], avisos });
    gravar("a.md", "A\nalfa ação");
    expect(procurar("acao").resultados).toHaveLength(1);
    expect(procurar("acao").avisos).toEqual([]);
  });

  test("volta a ler arquivo que estava sem permissão", () => {
    gravar("a.md", "A\nalfa");
    chmodSync(join(vault, "a.md"), 0o000);
    expect(procurar("alfa").avisos).toHaveLength(1);
    chmodSync(join(vault, "a.md"), 0o644);
    expect(procurar("alfa").resultados).toHaveLength(1);
  });

  test("tolera arquivo apagado entre a listagem e a leitura", () => {
    gravar("a.md", "A\nalfa");
    gravar("b.md", "B\nalfa");
    const apagarOutro: InterpretarNota = (conteudo) => {
      const nota = interpretar(conteudo);
      rmSync(join(vault, nota.id === "A" ? "b.md" : "a.md"), { force: true });
      return nota;
    };
    const resposta = buscar(vault, "alfa", { interpretar: apagarOutro });
    expect(resposta.resultados).toHaveLength(1);
    expect(resposta.avisos).toEqual([]);
  });

  test("considera só os .md regulares da raiz e não altera as notas", () => {
    gravar("a.md", "A\nalfa");
    gravar("b.txt", "B\nalfa");
    mkdirSync(join(vault, "sub"));
    gravar("sub/c.md", "C\nalfa");
    symlinkSync(join(vault, "sub", "c.md"), join(vault, "d.md"));
    const antes = statSync(join(vault, "a.md")).mtimeMs;
    expect(procurar("alfa").resultados.map((r) => r.arquivo)).toEqual(["a.md"]);
    expect(readFileSync(join(vault, "a.md"), "utf8")).toBe("A\nalfa");
    expect(statSync(join(vault, "a.md")).mtimeMs).toBe(antes);
  });

  test("não cria nada se o vault não existe", () => {
    const ausente = join(vault, "nao-existe");
    expect(buscar(ausente, "alfa", { interpretar })).toEqual({ resultados: [], avisos: [] });
    expect(existsSync(ausente)).toBe(false);
  });
});

describe("índice derivado", () => {
  beforeEach(() => {
    gravar("a.md", "A\nalfa");
    procurar("alfa");
  });

  test("refaz índice corrompido", () => {
    writeFileSync(indice(), "isto não é um banco".repeat(100));
    expect(procurar("alfa").resultados).toHaveLength(1);
  });

  test("refaz índice de outra versão", () => {
    const db = new DatabaseSync(indice());
    db.exec("PRAGMA user_version = 99; DROP TABLE secoes");
    db.close();
    expect(procurar("alfa").resultados).toHaveLength(1);
  });

  test("não apaga índice ocupado", { timeout: 15000 }, () => {
    const db = new DatabaseSync(indice());
    db.exec("BEGIN EXCLUSIVE");
    const inode = statSync(indice()).ino;
    expect(() => procurar("alfa")).toThrow(/ocupado/);
    expect(statSync(indice()).ino).toBe(inode);
    db.close();
  });
});

describe("pasta do índice inacessível", () => {
  const erroAgora = (mensagem: RegExp) => {
    expect(() => procurar("alfa")).toThrow(ErroAgora);
    expect(() => procurar("alfa")).toThrow(mensagem);
  };

  test("explica que o vault não é uma pasta", () => {
    gravar("arquivo", "x");
    const arquivo = join(vault, "arquivo");
    const buscarNoArquivo = () => buscar(arquivo, "alfa", { interpretar });
    expect(buscarNoArquivo).toThrow(ErroAgora);
    expect(buscarNoArquivo).toThrow(/vault não é uma pasta/);
  });

  test("explica que .agora não é uma pasta", () => {
    gravar(".agora", "x");
    erroAgora(/não é uma pasta/);
  });

  test.each([
    ["vault sem escrita", "", 0o500, false],
    [".agora sem acesso", ".agora", 0o000, true],
    [".agora sem escrita e sem índice", ".agora", 0o500, false],
    ["índice sem leitura", ".agora/index.db", 0o000, true],
    ["índice somente leitura", ".agora/index.db", 0o400, true],
  ])("explica falta de permissão: %s", (_, alvo, modo, indexado) => {
    gravar("a.md", "A\nalfa");
    if (indexado) procurar("alfa");
    else if (alvo) mkdirSync(join(vault, alvo));
    gravar("b.md", "B\nalfa");
    chmodSync(join(vault, alvo), modo);
    try {
      erroAgora(/Sem permissão/);
    } finally {
      chmodSync(join(vault, alvo), 0o700);
    }
  });
});
