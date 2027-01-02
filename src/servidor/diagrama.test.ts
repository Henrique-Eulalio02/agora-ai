import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { criarServidor } from "./index.ts";

let vault: string;
let servidor: Server;
let raiz: string;
beforeAll(async () => {
  vault = mkdtempSync(join(tmpdir(), "agora-diagrama-"));
  servidor = criarServidor({ vault });
  await new Promise<void>((pronto) => servidor.listen(0, "127.0.0.1", pronto));
  raiz = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
afterAll(async () => {
  servidor.closeAllConnections();
  await new Promise((pronto) => servidor.close(pronto));
  rmSync(vault, { recursive: true, force: true });
});

test("a página do diagrama fica isolada e sem rede", async () => {
  const resposta = await fetch(`${raiz}/diagrama.html`);
  expect(resposta.status).toBe(200);
  const politica = resposta.headers.get("content-security-policy");
  for (const regra of ["default-src 'none'", "script-src 'self'", "frame-ancestors 'self'", "sandbox allow-scripts"]) {
    expect(politica).toContain(regra);
  }
  expect(politica).not.toMatch(/unsafe|allow-same-origin|connect-src/);
  expect(resposta.headers.get("x-frame-options")).toBe("SAMEORIGIN");
});

test("as proteções das outras páginas não mudam", async () => {
  for (const caminho of ["/", "/moldura.ts", "/vendor/mermaid.js"]) {
    const { headers } = await fetch(`${raiz}${caminho}`);
    expect(headers.get("content-security-policy")).toBe("default-src 'self'");
    expect(headers.get("x-frame-options")).toBe("DENY");
  }
});

test.each(["/moldura.ts", "/vendor/mermaid.js"])("%s roda como script clássico", async (caminho) => {
  const codigo = await (await fetch(`${raiz}${caminho}`)).text();
  expect(codigo.length).toBeGreaterThan(100);
  expect(() => new Function(codigo)).not.toThrow();
});
