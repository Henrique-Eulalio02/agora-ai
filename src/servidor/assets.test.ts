import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { criarServidor } from "./index.ts";

const vault = mkdtempSync(join(tmpdir(), "agora-assets-"));
const servidor = criarServidor({ vault });
let base = "";

beforeAll(async () => {
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});

afterAll(() => {
  servidor.close();
  rmSync(vault, { recursive: true, force: true });
});

test.each([
  ["/assets/icone.png", "image/png", "\u0089PNG"],
  ["/favicon.ico", "image/png", "\u0089PNG"],
  ["/assets/icone.svg", "image/svg+xml", "<svg"],
  ["/assets/marca.svg", "image/svg+xml", "<svg"],
  ["/assets/logo.svg", "image/svg+xml", "<svg"],
])("serve %s", async (caminho, tipo, assinatura) => {
  const resposta = await fetch(`${base}${caminho}`);
  const bytes = Buffer.from(await resposta.arrayBuffer());
  expect(resposta.status).toBe(200);
  expect(resposta.headers.get("content-type")).toBe(tipo);
  expect(bytes.toString("latin1", 0, assinatura.length)).toBe(assinatura);
});

test("recusa um asset que não está na lista", async () => {
  expect((await fetch(`${base}/assets/outro.png`)).status).toBe(404);
});
