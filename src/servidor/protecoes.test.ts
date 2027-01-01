import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { criarServidor, hostPermitido } from "./index.ts";

test("na porta 80 o Host vem sem a porta", () => {
  expect(hostPermitido("127.0.0.1", 80)).toBe(true);
  expect(hostPermitido("localhost", 80)).toBe(true);
  expect(hostPermitido("127.0.0.1", 4321)).toBe(false);
  expect(hostPermitido("exemplo.com", 80)).toBe(false);
});

test("a página não pode ser enquadrada por outro site", async () => {
  const vault = mkdtempSync(join(tmpdir(), "agora-protecoes-"));
  const servidor = criarServidor({ vault });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  try {
    const resposta = await fetch(`http://127.0.0.1:${(servidor.address() as AddressInfo).port}/`);
    expect(resposta.headers.get("x-frame-options")).toBe("DENY");
  } finally {
    servidor.close();
    rmSync(vault, { recursive: true, force: true });
  }
});
