import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { lerNota, listarNotas } from "./index.ts";

let vault: string;
beforeEach(() => {
  vault = mkdtempSync(join(tmpdir(), "agora-repetidas-"));
});
afterEach(() => rmSync(vault, { recursive: true, force: true }));

test("id repetido aparece uma vez, igual ao que abre, e gera aviso", () => {
  for (const arquivo of ["a.md", "a copia.md"]) {
    writeFileSync(join(vault, arquivo), `---\nid: x\ntitulo: ${arquivo}\ncriado: 2027-01-01T00:00:00Z\n---\ncorpo`);
  }
  const { notas, avisos } = listarNotas(vault);
  expect(notas.map((nota) => nota.titulo)).toEqual([lerNota(vault, "x")!.nota.titulo]);
  expect(avisos).toHaveLength(1);
  expect(avisos[0]!.motivo).toContain("Mesmo id");
});
