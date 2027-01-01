import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

const CLI = fileURLToPath(new URL("./cli/index.ts", import.meta.url));
let vault: string;

beforeEach(() => {
  vault = mkdtempSync(join(tmpdir(), "agora-integracao-"));
});
afterEach(() => rmSync(vault, { recursive: true, force: true }));

function agora(args: string[], input = "") {
  const r = spawnSync(process.execPath, [CLI, ...args], {
    input,
    encoding: "utf8",
    env: { ...process.env, AGORA_VAULT: vault },
  });
  return { codigo: r.status, saida: r.stdout, erro: r.stderr };
}

test("criar, buscar sem acento, ler, editar e apagar", () => {
  const corpo = "Introdução.\n\n## Hipóteses\n\nOs resíduos têm variância constante.\n";
  const criada = agora(["nova", "Regressão linear", "--tags", "estatística"], corpo);
  expect(criada.codigo).toBe(0);
  const id = /^id: (.+)$/m.exec(criada.saida)![1]!;
  const arquivo = join(vault, "regressao-linear.md");

  const achada = agora(["buscar", "residuos"]);
  expect(achada.codigo).toBe(0);
  expect(achada.saida).toContain("Regressão linear");
  expect(achada.saida).toContain("seção: Hipóteses");
  expect(achada.saida).toContain("[resíduos]");
  expect(achada.saida).toContain(id);

  expect(agora(["buscar", "estatistica"]).saida).toContain(id);
  expect(agora(["ler", id]).saida.endsWith(corpo)).toBe(true);

  appendFileSync(arquivo, "\n## Extra\n\nHomocedasticidade.\n");
  const antes = readFileSync(arquivo);
  expect(agora(["buscar", "homocedasticidade"]).saida).toContain("seção: Extra");
  expect(readFileSync(arquivo)).toEqual(antes);

  rmSync(arquivo);
  expect(agora(["buscar", "residuos"]).saida).toBe("Nenhum resultado encontrado.\n");
});

test("arquivo inválido gera aviso sem esconder as outras notas", () => {
  agora(["nova", "Teorema de Bayes"], "Probabilidade condicional.");
  writeFileSync(join(vault, "solta.md"), "probabilidade sem frontmatter");
  const r = agora(["buscar", "probabilidade"]);
  expect(r.codigo).toBe(0);
  expect(r.saida).toContain("Teorema de Bayes");
  expect(r.erro).toContain("solta.md");
});
