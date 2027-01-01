import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { criarNota, lerNota, listarNotas } from "./index.ts";

let raiz: string;
let vault: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), "agora-listar-"));
  vault = join(raiz, "vault");
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

const nota = (id: string, criado: string) => `---\nid: ${id}\ntitulo: Nota ${id}\ncriado: ${criado}\n---\ncorpo`;

test("vault inexistente dá listas vazias", () => {
  expect(listarNotas(vault)).toEqual({ notas: [], avisos: [] });
});

test("lista da mais nova para a mais antiga, sem o corpo", () => {
  mkdirSync(vault);
  writeFileSync(join(vault, "a.md"), nota("antiga", "2026-01-01T00:00:00Z"));
  writeFileSync(join(vault, "b.md"), nota("nova", "2027-01-01T00:00:00.000Z"));
  writeFileSync(join(vault, "c.md"), nota("meio", "2026-06-01T00:00:00.000Z"));
  expect(listarNotas(vault).notas.map(({ id }) => id)).toEqual(["nova", "meio", "antiga"]);
  expect(listarNotas(vault).notas[0]).toEqual({
    id: "nova", titulo: "Nota nova", tags: [], criado: "2027-01-01T00:00:00.000Z",
  });
});

test("arquivo inválido vira aviso; subpastas e links são ignorados", () => {
  mkdirSync(join(vault, "sub.md"), { recursive: true });
  writeFileSync(join(raiz, "fora.md"), nota("fora", "2027-01-01T00:00:00Z"));
  symlinkSync(join(raiz, "fora.md"), join(vault, "link.md"));
  writeFileSync(join(vault, "boa.md"), nota("boa", "2027-01-01T00:00:00Z"));
  writeFileSync(join(vault, "binaria.md"), Buffer.from([0xff, 0xfe]));
  writeFileSync(join(vault, "solta.md"), "sem cabeçalho");
  const { notas, avisos } = listarNotas(vault);
  expect(notas.map(({ id }) => id)).toEqual(["boa"]);
  expect(avisos.map(({ arquivo }) => arquivo)).toEqual(["binaria.md", "solta.md"]);
  expect(avisos[0]?.motivo).toContain("UTF-8");
  expect(avisos[1]?.motivo).toContain("frontmatter");
});

test.each([
  ["listar", () => listarNotas(vault)],
  ["ler", () => lerNota(vault, "x")],
  ["criar", () => criarNota(vault, { titulo: "x", corpo: "x" })],
])("vault que não é pasta é erro de ambiente: %s", (_, operacao) => {
  writeFileSync(vault, "arquivo");
  expect(operacao).toThrow(expect.objectContaining({ name: "ErroAgora", tipo: "ambiente" }));
});
