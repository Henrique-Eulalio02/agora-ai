import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const programa = fileURLToPath(new URL("./index.ts", import.meta.url));

test("anuncia um endereço localhost que responde", async () => {
  const vault = mkdtempSync(join(tmpdir(), "agora-endereco-"));
  const servidor = spawn(process.execPath, [programa], {
    env: { ...process.env, AGORA_VAULT: vault, AGORA_PORTA: "0" },
  });
  try {
    const anuncio = await new Promise<string>((pronto, falhar) => {
      servidor.stdout.once("data", (dados: Buffer) => pronto(dados.toString()));
      servidor.once("exit", () => falhar(new Error("O servidor encerrou antes de subir.")));
    });
    const [endereco = ""] = /http:\S+/.exec(anuncio) ?? [];
    expect(endereco).toMatch(/^http:\/\/localhost:\d+$/);
    expect((await fetch(`${endereco}/api/notas`)).status).toBe(200);
  } finally {
    servidor.kill();
    rmSync(vault, { recursive: true, force: true });
  }
});
