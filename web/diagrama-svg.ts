import type { Tamanho } from "./diagrama.ts";

const ESPACO_SVG = "http://www.w3.org/2000/svg";
const TAMANHO_PADRAO: Tamanho = { largura: 300, altura: 150 };
const ELEMENTOS_BLOQUEADOS = new Set(["script", "foreignobject", "iframe", "object", "embed", "link", "meta"]);

function medida(valor: string | null): number | undefined {
  const numero = /^\s*\d+(?:\.\d+)?(?:px)?\s*$/.test(valor ?? "") ? Number.parseFloat(valor ?? "") : 0;
  return numero > 0 ? numero : undefined;
}

function tamanhoDaCaixa(raiz: Element): Tamanho | undefined {
  const [, , largura = 0, altura = 0] = (raiz.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  return largura > 0 && altura > 0 ? { largura, altura } : undefined;
}

function urlSegura(valor: string): boolean {
  const normalizado = valor.trim().replace(/[\u0000-\u001F\u007F\s]+/g, "").toLowerCase();
  return normalizado.startsWith("#") || normalizado.startsWith("http://") || normalizado.startsWith("https://");
}

function sanitizarSvg(raiz: Element): void {
  const elementos = [raiz, ...Array.from(raiz.querySelectorAll("*"))];
  for (const elemento of elementos) {
    if (ELEMENTOS_BLOQUEADOS.has(elemento.localName.toLowerCase())) {
      elemento.remove();
      continue;
    }
    for (const atributo of Array.from(elemento.attributes)) {
      const nome = atributo.name.toLowerCase();
      const valor = atributo.value;
      if (nome.startsWith("on")) {
        elemento.removeAttribute(atributo.name);
        continue;
      }
      if ((nome === "href" || nome === "xlink:href") && !urlSegura(valor)) {
        elemento.removeAttribute(atributo.name);
      }
    }
  }
}

export function prepararSvg(codigo: string): { svg: string; tamanho: Tamanho } | undefined {
  const comEspaco = /<svg[^>]*\sxmlns\s*=/.test(codigo) ? codigo : codigo.replace(/<svg(?=[\s/>])/, `<svg xmlns="${ESPACO_SVG}"`);
  const documento = new DOMParser().parseFromString(comEspaco.trim(), "image/svg+xml");
  const raiz = documento.documentElement;
  if (raiz.localName !== "svg" || raiz.namespaceURI !== ESPACO_SVG || documento.querySelector("parsererror")) return undefined;
  sanitizarSvg(raiz);
  const caixa = tamanhoDaCaixa(raiz);
  const largura = medida(raiz.getAttribute("width"));
  const altura = medida(raiz.getAttribute("height"));
  const tamanho = largura && altura ? { largura, altura } : (caixa ?? TAMANHO_PADRAO);
  if (!caixa) raiz.setAttribute("viewBox", `0 0 ${tamanho.largura} ${tamanho.altura}`);
  raiz.setAttribute("width", String(tamanho.largura));
  raiz.setAttribute("height", String(tamanho.altura));
  return { svg: new XMLSerializer().serializeToString(raiz), tamanho };
}
