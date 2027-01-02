import type { Tamanho } from "./diagrama.ts";

const ESPACO_SVG = "http://www.w3.org/2000/svg";
const TAMANHO_PADRAO: Tamanho = { largura: 300, altura: 150 };

function medida(valor: string | null): number | undefined {
  const numero = /^\s*\d+(?:\.\d+)?(?:px)?\s*$/.test(valor ?? "") ? Number.parseFloat(valor ?? "") : 0;
  return numero > 0 ? numero : undefined;
}

function tamanhoDaCaixa(raiz: Element): Tamanho | undefined {
  const [, , largura = 0, altura = 0] = (raiz.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  return largura > 0 && altura > 0 ? { largura, altura } : undefined;
}

export function prepararSvg(codigo: string): { svg: string; tamanho: Tamanho } | undefined {
  const comEspaco = /<svg[^>]*\sxmlns\s*=/.test(codigo) ? codigo : codigo.replace(/<svg(?=[\s/>])/, `<svg xmlns="${ESPACO_SVG}"`);
  const documento = new DOMParser().parseFromString(comEspaco.trim(), "image/svg+xml");
  const raiz = documento.documentElement;
  if (raiz.localName !== "svg" || raiz.namespaceURI !== ESPACO_SVG || documento.querySelector("parsererror")) return undefined;
  const caixa = tamanhoDaCaixa(raiz);
  const largura = medida(raiz.getAttribute("width"));
  const altura = medida(raiz.getAttribute("height"));
  const tamanho = largura && altura ? { largura, altura } : (caixa ?? TAMANHO_PADRAO);
  if (!caixa) raiz.setAttribute("viewBox", `0 0 ${tamanho.largura} ${tamanho.altura}`);
  raiz.setAttribute("width", String(tamanho.largura));
  raiz.setAttribute("height", String(tamanho.altura));
  return { svg: new XMLSerializer().serializeToString(raiz), tamanho };
}
