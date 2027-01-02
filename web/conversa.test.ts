import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { iniciarConversa } from "./conversa.ts";
import type { Disposicao } from "./disposicao.ts";
import { iniciarPainelDireito } from "./painel-direito.ts";

const ALTURA_DA_LINHA_PX = 28;
const { window } = new JSDOM(readFileSync(new URL("index.html", import.meta.url), "utf8"));
const aoMudarDeTamanho = new Map<Element, () => void>();

class ObservadorFalso {
  readonly avisar: () => void;

  constructor(avisar: () => void) {
    this.avisar = avisar;
  }

  observe(alvo: Element): void {
    aoMudarDeTamanho.set(alvo, this.avisar);
  }
}

beforeAll(() => {
  for (const nome of [
    "document",
    "HTMLElement",
    "HTMLDivElement",
    "HTMLButtonElement",
    "HTMLParagraphElement",
    "HTMLTextAreaElement",
  ] as const) {
    vi.stubGlobal(nome, window[nome]);
  }
  vi.stubGlobal("ResizeObserver", ObservadorFalso);
  Object.defineProperty(window.HTMLTextAreaElement.prototype, "scrollHeight", {
    get(this: HTMLTextAreaElement) {
      return this.closest("[hidden]") ? 0 : this.value.split("\n").length * ALTURA_DA_LINHA_PX;
    },
  });
});
afterAll(() => vi.unstubAllGlobals());

function obter<T extends HTMLElement>(id: string): T {
  return window.document.getElementById(id) as T;
}

function abrirPelaGuia(): void {
  obter("guia-conversa").click();
  aoMudarDeTamanho.get(obter("painel-conversa"))?.();
}

test("[E007] o campo tem a altura do texto ao abrir a conversa pela guia", () => {
  iniciarPainelDireito({ mostrar: () => {} } as unknown as Disposicao);
  const conversa = iniciarConversa({
    ligacoes: { existe: () => true, abrir: () => {} },
    criarQuestionario: () => {},
    adicionarANota: () => {},
  });
  const campo = obter<HTMLTextAreaElement>("conversa-campo");

  abrirPelaGuia();
  expect(campo.style.height).toBe("28px");

  campo.value = "uma\nduas";
  obter("guia-sumario").click();
  conversa.mudarNota({ id: "celula", titulo: "Célula" });
  conversa.mudarNota(undefined);
  abrirPelaGuia();
  expect(campo.value).toBe("uma\nduas");
  expect(campo.style.height).toBe("56px");
});
