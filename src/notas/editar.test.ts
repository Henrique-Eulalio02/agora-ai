import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buscar } from "../busca/index.ts";
import { abrirNota, criarNota, editarNota, excluirNota, interpretarNota } from "./index.ts";

let vault: string;
beforeEach(() => {
  vault = mkdtempSync(join(tmpdir(), "agora-editar-"));
});
afterEach(() => rmSync(vault, { recursive: true, force: true }));

const caminho = (arquivo: string) => join(vault, arquivo);
const ler = (arquivo: string) => readFileSync(caminho(arquivo), "utf8");

function nova(titulo = "Célula", corpo = "A célula tem membrana.\n") {
  const { nota } = criarNota(vault, { titulo, tags: ["biologia"], corpo });
  const aberta = abrirNota(vault, nota.id);
  if (!aberta) throw new Error("A nota não foi criada.");
  return aberta;
}

test("edita título, tags e corpo sem mudar id, data nem nome do arquivo", () => {
  const { nota, arquivo, versao } = nova();
  const corpo = "linha\r\n---\n\n\nfim sem quebra  ";
  const editada = editarNota(vault, nota.id, versao, { titulo: ' "Outro": título ', tags: ["b", " a ", "b"], corpo });
  expect(editada?.arquivo).toBe(arquivo);
  expect(editada?.nota).toEqual({ ...nota, titulo: '"Outro": título', tags: ["b", "a"], corpo });
  expect(abrirNota(vault, nota.id)).toEqual(editada);
  expect(editada?.versao).not.toBe(versao);
  expect(readdirSync(vault)).toEqual([arquivo]);
});

test.each([["\n"], ["\r\n"]])("preserva campos extras, comentários e BOM com quebra %j", (quebra) => {
  const original = ["\uFEFF---", "id: x1", "aliases: [cel]", "titulo: 'Célula'", "# meu comentário", "criado: 2026-01-02", "nota: 10", "---", "corpo", ""].join(quebra);
  writeFileSync(caminho("c.md"), original);
  const { versao } = abrirNota(vault, "x1")!;
  const soCorpo = editarNota(vault, "x1", versao, { titulo: "Célula", corpo: "novo" })!;
  expect(ler("c.md")).toBe(original.slice(0, original.lastIndexOf("corpo")) + "novo");
  editarNota(vault, "x1", soCorpo.versao, { titulo: "Tecido", tags: ["t"], corpo: "novo" });
  const final = ler("c.md");
  for (const trecho of ["\uFEFF---", "aliases: ", "cel", "# meu comentário", "criado: 2026-01-02", "nota: 10"]) {
    expect(final).toContain(trecho);
  }
  expect(final.replaceAll("\r\n", "").includes("\n")).toBe(quebra === "\n");
  expect(interpretarNota(final)).toEqual({ id: "x1", titulo: "Tecido", tags: ["t"], criado: "2026-01-02", corpo: "novo" });
});

test("salvar sem mudanças não toca no arquivo", () => {
  const { nota, arquivo, versao } = nova();
  const antes = statSync(caminho(arquivo), { bigint: true });
  const igual = editarNota(vault, nota.id, versao, { titulo: nota.titulo, tags: nota.tags, corpo: nota.corpo });
  expect(igual?.versao).toBe(versao);
  const depois = statSync(caminho(arquivo), { bigint: true });
  expect([depois.ino, depois.mtimeNs]).toEqual([antes.ino, antes.mtimeNs]);
});

test("não sobrescreve nem exclui uma nota que mudou no disco", () => {
  const { nota, arquivo, versao } = nova();
  const deFora = ler(arquivo).replace("membrana", "núcleo");
  writeFileSync(caminho(arquivo), deFora);
  expect(() => editarNota(vault, nota.id, versao, { titulo: "x", corpo: "meu" })).toThrow(/mudou no disco/);
  expect(() => excluirNota(vault, nota.id, versao)).toThrow(/mudou no disco/);
  expect(ler(arquivo)).toBe(deFora);
  expect(readdirSync(vault).filter((nome) => nome.endsWith(".tmp"))).toEqual([]);
});

test.each([
  [{ titulo: " ", corpo: "x" }],
  [{ titulo: "a\nb", corpo: "x" }],
  [{ titulo: "a", corpo: " \n" }],
])("recusa a entrada sem alterar o arquivo: %j", (entrada) => {
  const { nota, arquivo, versao } = nova();
  const antes = ler(arquivo);
  expect(() => editarNota(vault, nota.id, versao, entrada)).toThrow();
  expect(ler(arquivo)).toBe(antes);
});

test("escreve o corpo em um arquivo que terminava no cabeçalho", () => {
  writeFileSync(caminho("vazia.md"), "---\nid: v\ntitulo: Vazia\ncriado: 2026-01-02\n---");
  const { versao } = abrirNota(vault, "v")!;
  const comTitulo = editarNota(vault, "v", versao, { titulo: "Ainda vazia", corpo: "" })!;
  editarNota(vault, "v", comTitulo.versao, { titulo: "Ainda vazia", corpo: "texto" });
  expect(abrirNota(vault, "v")?.nota.corpo).toBe("texto");
});

test("mantém as permissões do arquivo", () => {
  const { nota, arquivo, versao } = nova();
  chmodSync(caminho(arquivo), 0o600);
  editarNota(vault, nota.id, versao, { titulo: nota.titulo, corpo: "novo" });
  expect(statSync(caminho(arquivo)).mode & 0o777).toBe(0o600);
});

test("não edita nem exclui por um link simbólico", () => {
  const { nota, arquivo, versao } = nova();
  const fora = mkdtempSync(join(tmpdir(), "agora-fora-"));
  try {
    renameSync(caminho(arquivo), join(fora, "alvo.md"));
    symlinkSync(join(fora, "alvo.md"), caminho(arquivo));
    expect(editarNota(vault, nota.id, versao, { titulo: "x", corpo: "x" })).toBeUndefined();
    expect(excluirNota(vault, nota.id, versao)).toBeUndefined();
    expect(readFileSync(join(fora, "alvo.md"), "utf8")).toContain("membrana");
  } finally {
    rmSync(fora, { recursive: true, force: true });
  }
});

test("a lixeira guarda a nota inteira e nunca sobrescreve", () => {
  const primeira = nova();
  const conteudo = ler(primeira.arquivo);
  expect(excluirNota(vault, primeira.nota.id, primeira.versao)).toEqual({ arquivo: ".agora/lixeira/celula.md" });
  expect(existsSync(caminho(primeira.arquivo))).toBe(false);
  expect(abrirNota(vault, primeira.nota.id)).toBeUndefined();
  const segunda = nova();
  expect(excluirNota(vault, segunda.nota.id, segunda.versao)).toEqual({ arquivo: ".agora/lixeira/celula-2.md" });
  expect(ler(".agora/lixeira/celula.md")).toBe(conteudo);
  expect(excluirNota(vault, segunda.nota.id, segunda.versao)).toBeUndefined();
});

test("se a lixeira não pode ser criada, a nota fica onde está", () => {
  const { nota, arquivo, versao } = nova();
  mkdirSync(caminho(".agora"));
  writeFileSync(caminho(".agora/lixeira"), "x");
  expect(() => excluirNota(vault, nota.id, versao)).toThrow(/Não foi possível excluir/);
  expect(ler(arquivo)).toContain("membrana");
});

test("a busca acompanha edições seguidas do mesmo tamanho e a exclusão", () => {
  let aberta = nova("Busca", "palavra aaaa\n");
  const achar = (termo: string) => buscar(vault, termo, { interpretar: interpretarNota }).resultados.length;
  expect(achar("aaaa")).toBe(1);
  for (const termo of ["bbbb", "cccc", "dddd"]) {
    aberta = editarNota(vault, aberta.nota.id, aberta.versao, { titulo: "Busca", corpo: `palavra ${termo}\n` })!;
    expect(achar(termo)).toBe(1);
  }
  expect(achar("aaaa")).toBe(0);
  excluirNota(vault, aberta.nota.id, aberta.versao);
  expect(achar("dddd")).toBe(0);
});

test("sem tags na entrada, mantém as que a nota tem", () => {
  const { nota, versao } = nova();
  expect(editarNota(vault, nota.id, versao, { titulo: nota.titulo, corpo: "novo" })?.nota.tags).toEqual(["biologia"]);
});

test.each([["\n"], ["\r\n"]])("mudar título e tags não toca nas outras linhas do cabeçalho com quebra %j", (quebra) => {
  const outras = ["ref: 12345678901234567890", "versao: 1.10", "hex: 0x1F", "lista:   [ a,b ]", "texto: 'aspas'   # comentário"];
  const linhas = ["---", ...outras.slice(0, 3), "titulo: Célula # do livro", "id: x1", "tags:", "  - a", "  - b", "criado: 2026-01-02", ...outras.slice(3), "---", "corpo"];
  writeFileSync(caminho("c.md"), linhas.join(quebra));
  editarNota(vault, "x1", abrirNota(vault, "x1")!.versao, { titulo: "Tecido: novo", tags: ["t", "u"], corpo: "corpo" });
  const final = ler("c.md");
  const esperado = [...linhas.slice(0, 4), 'titulo: "Tecido: novo" # do livro', "id: x1", "tags:", "  - t", "  - u", ...linhas.slice(9)];
  expect(final.split(quebra)).toEqual(esperado);
});
