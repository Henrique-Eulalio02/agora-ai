import { parse } from "/vendor/parse5.js";
import type { DefaultTreeAdapterTypes as Arvore } from "/vendor/parse5.js";

const NOME_DE_TAG = /^[a-z][\w.:-]*$/i;
const NOME_DE_ATRIBUTO = /^[a-z_][\w.:-]*$/i;
const XHTML = "http://www.w3.org/1999/xhtml";
const PROFUNDIDADE_MAXIMA = 500;

function criarElementoInerte(pagina: Document, lido: Arvore.Element): Element {
  const nome = NOME_DE_TAG.test(lido.tagName) ? lido.tagName : "span";
  const elemento =
    String(lido.namespaceURI) === XHTML ? pagina.createElement(nome) : pagina.createElementNS(lido.namespaceURI, nome);
  for (const { name, value } of lido.attrs) {
    if (NOME_DE_ATRIBUTO.test(name) && !/^on/i.test(name)) elemento.setAttribute(name, value);
  }
  return elemento;
}

function criarNoInerte(pagina: Document, lido: Arvore.ChildNode): Node | undefined {
  if ("tagName" in lido) return criarElementoInerte(pagina, lido);
  if ("value" in lido) return pagina.createTextNode(lido.value);
  return undefined;
}

export function lerHtml(html: string): Document {
  const pagina = new DOMParser().parseFromString("", "text/html");
  pagina.documentElement.remove();
  const pendentes: { lido: Arvore.ChildNode; pai: Node; profundidade: number }[] = [];
  const empilhar = (filhos: Arvore.ChildNode[], pai: Node, profundidade: number) => {
    for (const lido of [...filhos].reverse()) pendentes.push({ lido, pai, profundidade });
  };
  empilhar(parse(html, { scriptingEnabled: false }).childNodes, pagina, 0);
  for (let proximo = pendentes.pop(); proximo; proximo = pendentes.pop()) {
    const { lido, pai, profundidade } = proximo;
    const no = criarNoInerte(pagina, lido);
    if (!no) continue;
    pai.appendChild(no);
    if (!("childNodes" in lido)) continue;
    const noLimite = profundidade >= PROFUNDIDADE_MAXIMA;
    empilhar(lido.childNodes, noLimite ? pai : no, noLimite ? profundidade : profundidade + 1);
  }
  return pagina;
}
