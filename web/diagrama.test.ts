import { JSDOM } from "jsdom";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { formatoDaLinguagem } from "./diagrama.ts";
import { montarMarkdown, montarMarkdownParcial } from "./markdown-dom.ts";
import { interpretarMarkdown } from "./markdown.ts";

beforeAll(() => {
  const { window } = new JSDOM();
  for (const nome of ["document", "DOMParser", "XMLSerializer", "CustomEvent"] as const) vi.stubGlobal(nome, window[nome]);
});
afterAll(() => vi.unstubAllGlobals());

const ligacoes = { existe: () => true, abrir: () => {} };
const bloco = (linguagem: string, codigo: string) => interpretarMarkdown(`\`\`\`${linguagem}\n${codigo}\n\`\`\``).nos;

test.each([
  ["mermaid", "mermaid"],
  [" Mermaid titulo", "mermaid"],
  ["SVG", "svg"],
  ["js", undefined],
  ["mermaidjs", undefined],
  [undefined, undefined],
])("reconhece a linguagem %j", (linguagem, formato) => expect(formatoDaLinguagem(linguagem)).toBe(formato));

test("troca o bloco por uma moldura isolada e guarda o código", () => {
  const figura = montarMarkdown(bloco("mermaid", "flowchart TD\n  a --> b"), ligacoes).firstElementChild;
  const moldura = figura?.querySelector("iframe");
  expect(moldura?.getAttribute("sandbox")).toBe("allow-scripts");
  expect(moldura?.getAttribute("src")).toBe("/diagrama.html");
  expect(figura?.querySelector("pre")?.textContent).toBe("flowchart TD\n  a --> b");
  expect(figura?.querySelector("pre")?.hidden).toBe(true);
});

test("um texto parcial e um código comum continuam como código", () => {
  for (const fragmento of [
    montarMarkdownParcial(bloco("mermaid", "flowchart TD"), ligacoes),
    montarMarkdown(bloco("js", "const a = 1;"), ligacoes),
  ]) {
    expect(fragmento.querySelector("iframe")).toBeNull();
    expect(fragmento.querySelector("pre")).not.toBeNull();
  }
});

test("um SVG inválido mostra o código e a explicação", () => {
  const figura = montarMarkdown(bloco("svg", "<svg><rect></svg>"), ligacoes).firstElementChild;
  expect(figura?.querySelector("iframe")).toBeNull();
  expect(figura?.querySelector("pre")?.hidden).toBe(false);
  expect(figura?.querySelector(".diagrama-falha")?.textContent).toContain("Não foi possível desenhar");
});

test("um desenho abandonado ao trocar de nota não vira falha depois", () => {
  vi.useFakeTimers();
  try {
    const figura = montarMarkdown(bloco("mermaid", "flowchart TD\n  x --> y"), ligacoes).firstElementChild;
    figura?.querySelector("iframe")?.dispatchEvent(new (document.defaultView!.Event)("load"));
    vi.advanceTimersByTime(60_000);
    expect(figura?.querySelector("iframe")).not.toBeNull();
    expect(figura?.querySelector("pre")?.hidden).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

test("voltar antes do prazo cancela a espera do carregamento anterior", () => {
  vi.useFakeTimers();
  const figura = montarMarkdown(bloco("mermaid", "flowchart TD\n  v --> w"), ligacoes).firstElementChild!;
  const moldura = figura.querySelector("iframe")!;
  Object.defineProperty(moldura, "isConnected", { value: true });
  Object.defineProperty(moldura, "contentWindow", { value: { postMessage: () => {} } });
  const carregar = () => moldura.dispatchEvent(new (document.defaultView!.Event)("load"));
  try {
    carregar();
    vi.advanceTimersByTime(15_000);
    carregar();
    vi.advanceTimersByTime(15_000);
    expect(figura.querySelector("iframe")).not.toBeNull();
    vi.advanceTimersByTime(6_000);
    expect(figura.querySelector("iframe")).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
