import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { InterpretarNota } from "../contratos.ts";
import { buscar } from "./index.ts";

const interpretar: InterpretarNota = (conteudo) => {
  const [titulo = "", ...resto] = conteudo.split("\n");
  return { id: titulo, titulo, tags: [], criado: "", corpo: resto.join("\n") };
};

let vault: string;
beforeEach(() => {
  vault = mkdtempSync(join(tmpdir(), "agora-estilos-"));
});
afterEach(() => rmSync(vault, { recursive: true, force: true }));

const gravar = (corpo: string) => writeFileSync(join(vault, "a.md"), `Nota\n${corpo}`);
const procurar = (consulta: string) => buscar(vault, consulta, { interpretar }).resultados;
const trecho = (corpo: string) => {
  gravar(`alfa ${corpo}`);
  return procurar("alfa")[0]?.trecho.replace("[alfa] ", "");
};

describe("marcações de estilo", () => {
  test.each(["u", "mark", "b", "strong", "i", "em", "s", "del", "strike", "B"])("junta a palavra cortada por <%s>", (tag) => {
    gravar(`<${tag}>Re</${tag}>gressão`);
    expect(procurar("regressao")[0]?.trecho).toBe("[Regressão]");
    expect(procurar(tag === "B" ? "b" : tag)).toEqual([]);
  });

  test.each([
    ['<span style="color:#ff8087">a</span>b', "ab"],
    ["<span style='font-family: &quot;Times New Roman&quot;; font-size:20px;'>a</span>b", "ab"],
    ["um<br>dois<br/>três<br />fim", "um dois três fim"],
    ["(==um==) e ==dois termos==.", "(um) e dois termos."],
    ["==<u>x</u> `y`==", "x `y`"],
  ])("limpa %j", (corpo, esperado) => {
    expect(trecho(corpo)).toBe(esperado);
  });

  test.each([
    "a < b e c > d",
    "a == b == c",
    "x === y",
    "==sem par",
    "if (a==b || c==d) usa a tag <b> aqui",
    "==rea==lce",
    "<u>aberta sem fechar",
    "sem abrir</u>",
    "<div>x</div>",
    '<u class="x">',
    '<span class="x">a</span>',
    '<span style="background:red">a</span>',
    '<span style="color:red" onclick="x">',
    "<ul> <bx> <br-x>",
    "\\<u> \\==a==",
    "`<u>a</u> ==b==`",
    "``<u> ` </u>``",
  ])("mantém %j", (corpo) => {
    expect(trecho(corpo)).toBe(corpo);
  });

  test("crase sem par ou escapada não protege as marcações", () => {
    expect(trecho("` <u>a</u> ``")).toBe("` a ``");
    expect(trecho("\\`<u>a</u>\\`")).toBe("\\`a\\`");
  });

  test("crases de itens ou parágrafos diferentes não formam código", () => {
    expect(trecho("\n- `um\n- <u>dois</u>`")).toBe("- `um - dois`");
    expect(trecho("`um\n\n<u>dois</u>`")).toBe("`um dois`");
  });

  test.each([
    "```\n<u>zebra</u>\n```",
    "~~~\n\n<u>zebra</u>\n~~~",
    "- ```\n  <u>zebra</u>\n  ```",
    "- a\n  - b\n\n    ```\n\n    <u>zebra</u>\n    ```",
  ])("não mexe na cerca %j", (corpo) => {
    gravar(corpo);
    expect(procurar("zebra")[0]?.trecho).toContain("<u>[zebra]</u>");
  });

  test("limpa depois de fechar a cerca", () => {
    gravar("```\nx\n```\n<u>ze</u>bra");
    expect(procurar("zebra")).toHaveLength(1);
  });

  test("devolve o nome da seção sem as marcações e não altera o arquivo", () => {
    const corpo = '## <span style="color:red">Re</span>gressão ==linear== `<b>` **x** ##\nzebra';
    gravar(corpo);
    expect(procurar("zebra")[0]?.secao).toBe("Regressão linear `<b>` **x**");
    expect(procurar("regressao linear")).toHaveLength(1);
    expect(procurar("span")).toEqual([]);
    expect(procurar("color")).toEqual([]);
    expect(readFileSync(join(vault, "a.md"), "utf8")).toBe(`Nota\n${corpo}`);
  });

  test("reindexa um índice da versão anterior", () => {
    gravar("<b>Re</b>gressão");
    procurar("regressao");
    const db = new DatabaseSync(join(vault, ".agora", "index.db"));
    db.exec("UPDATE secoes SET corpo = '<b>Re</b>gressão'; PRAGMA user_version = 1");
    db.close();
    expect(procurar("regressao")).toHaveLength(1);
  });

  test.each(["<", "<u", "<span style=\"", "<span style='x' ", "</b ", "` ", "`a``b```", "== a", "\\"])(
    "indexa em tempo linear milhares de %j",
    (pedaco) => {
      gravar(`zebra ${pedaco.repeat(100_000)}`);
      expect(procurar("zebra")).toHaveLength(1);
    },
    4000,
  );
});
