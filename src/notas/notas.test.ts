import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { ErroAgora } from "../contratos.ts";
import { criarNota, interpretarNota, lerNota } from "./index.ts";

let raiz: string;
let vault: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "agora-notas-"));
  vault = join(raiz, "vault");
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const frontmatter = "id: abc\ntitulo: Exemplo\ncriado: 2027-01-01T00:00:00.000Z\n";

test.each([
  "linha\r\noutra  \r\n",
  "antes\n---\ndepois",
  "---\nid: falso\n---\n",
  "\n\n  sem quebra final   ",
  "\uFEFFcomeça com BOM",
])("preserva o corpo %j", (corpo) => {
  const { nota } = criarNota(vault, { titulo: "Corpo", corpo });
  expect(lerNota(vault, nota.id)?.nota.corpo).toBe(corpo);
});

test("grava os metadados limpos e cria o vault", () => {
  const { nota, arquivo } = criarNota(vault, {
    titulo: "  Regressão: 'linear' # 1  ",
    tags: [" a ", "a", "", "123", "true"],
    corpo: "x",
  });
  expect(arquivo).toBe("regressao-linear-1.md");
  expect(nota.titulo).toBe("Regressão: 'linear' # 1");
  expect(nota.tags).toEqual(["a", "123", "true"]);
  expect(new Date(nota.criado).toISOString()).toBe(nota.criado);
  expect(interpretarNota(readFileSync(join(vault, arquivo), "utf8"))).toEqual(nota);
  expect(readdirSync(vault)).toEqual([arquivo]);
});

test("nunca sobrescreve e usa sufixos", () => {
  mkdirSync(vault);
  writeFileSync(join(vault, "tema.md"), "já existia");
  expect(criarNota(vault, { titulo: "Tema", corpo: "um" }).arquivo).toBe("tema-2.md");
  expect(criarNota(vault, { titulo: "Tema", corpo: "dois" }).arquivo).toBe("tema-3.md");
  expect(readFileSync(join(vault, "tema.md"), "utf8")).toBe("já existia");
});

test("limita o nome e usa 'nota' quando o slug fica vazio", () => {
  expect(criarNota(vault, { titulo: "a".repeat(200), corpo: "x" }).arquivo).toBe(`${"a".repeat(80)}.md`);
  expect(criarNota(vault, { titulo: "???", corpo: "x" }).arquivo).toBe("nota.md");
});

test.each([
  { titulo: "  ", corpo: "x" },
  { titulo: "a\nb", corpo: "x" },
  { titulo: "a", corpo: " \r\n\t" },
])("rejeita %j sem gravar nada", (entrada) => {
  expect(() => criarNota(vault, entrada)).toThrow(ErroAgora);
  expect(existsSync(vault)).toBe(false);
});

test("aceita BOM e CRLF no frontmatter; tags ausentes viram []", () => {
  const conteudo = `\uFEFF---\n${frontmatter}---\ncorpo`.replaceAll("\n", "\r\n");
  expect(interpretarNota(conteudo)).toMatchObject({ id: "abc", tags: [], corpo: "corpo" });
});

test.each([
  ["sem frontmatter", "texto"],
  ["sem fechamento", `---\n${frontmatter}`],
  ["YAML inválido", "---\n: [\n---\n"],
  ["vazio", "---\n---\n"],
  ["sem id", "---\ntitulo: a\ncriado: b\n---\n"],
  ["id numérico", "---\nid: 1\ntitulo: a\ncriado: b\n---\n"],
  ["tags em texto", `---\n${frontmatter}tags: a\n---\n`],
  ["tag numérica", `---\n${frontmatter}tags: [1]\n---\n`],
])("interpretarNota rejeita: %s", (_, conteudo) => {
  expect(() => interpretarNota(conteudo)).toThrow(ErroAgora);
});

test("lerNota ignora inválidos, links, subpastas e outras extensões", () => {
  expect(lerNota(vault, "abc")).toBeUndefined();
  mkdirSync(join(vault, "sub.md"), { recursive: true });
  const valida = `---\n${frontmatter}---\n`;
  writeFileSync(join(raiz, "fora.md"), valida);
  symlinkSync(join(raiz, "fora.md"), join(vault, "link.md"));
  writeFileSync(join(vault, "sub.md", "dentro.md"), valida);
  writeFileSync(join(vault, "outra.txt"), valida);
  writeFileSync(join(vault, "a-invalida.md"), "lixo");
  expect(lerNota(vault, "abc")).toBeUndefined();
  writeFileSync(join(vault, "boa.md"), valida);
  expect(lerNota(vault, "abc")?.arquivo).toBe("boa.md");
});
