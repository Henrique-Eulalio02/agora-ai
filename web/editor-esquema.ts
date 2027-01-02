import { Schema } from "/vendor/prosemirror.js";
import type { DOMOutputSpec, MarkSpec, NodeSpec } from "/vendor/prosemirror.js";
import { corValida, cssDaFonte, fonteValida, tamanhoValido } from "./estilos.ts";

const nodes = {
  doc: { content: "bloco+" },
  paragrafo: { group: "bloco", content: "inline*", parseDOM: [{ tag: "p" }], toDOM: (): DOMOutputSpec => ["p", 0] },
  titulo: {
    group: "bloco",
    content: "inline*",
    defining: true,
    attrs: { nivel: { default: 1, validate: "number" } },
    parseDOM: [1, 2, 3, 4, 5, 6].map((nivel) => ({ tag: `h${nivel}`, attrs: { nivel } })),
    toDOM: (no): DOMOutputSpec => [`h${no.attrs["nivel"]}`, 0],
  },
  citacao: {
    group: "bloco",
    content: "bloco+",
    defining: true,
    parseDOM: [{ tag: "blockquote" }],
    toDOM: (): DOMOutputSpec => ["blockquote", 0],
  },
  bloco_de_codigo: {
    group: "bloco",
    content: "text*",
    marks: "",
    code: true,
    defining: true,
    attrs: { linguagem: { default: "", validate: "string" } },
    parseDOM: [
      {
        tag: "pre",
        preserveWhitespace: "full",
        getAttrs: (elemento) => ({ linguagem: elemento.getAttribute("data-linguagem") ?? "" }),
      },
    ],
    toDOM: (no): DOMOutputSpec => ["pre", { "data-linguagem": no.attrs["linguagem"] }, ["code", 0]],
  },
  regra: { group: "bloco", parseDOM: [{ tag: "hr" }], toDOM: (): DOMOutputSpec => ["hr"] },
  lista: { group: "bloco", content: "item+", parseDOM: [{ tag: "ul" }], toDOM: (): DOMOutputSpec => ["ul", 0] },
  lista_numerada: {
    group: "bloco",
    content: "item+",
    attrs: { inicio: { default: 1, validate: "number" } },
    parseDOM: [{ tag: "ol", getAttrs: (elemento) => ({ inicio: (elemento as HTMLOListElement).start }) }],
    toDOM: (no): DOMOutputSpec => ["ol", no.attrs["inicio"] === 1 ? {} : { start: no.attrs["inicio"] }, 0],
  },
  item: {
    content: "paragrafo bloco*",
    defining: true,
    attrs: { tarefa: { default: null, validate: "boolean|null" } },
    parseDOM: [
      {
        tag: "li",
        getAttrs: (elemento) => {
          const tarefa = elemento.getAttribute("data-tarefa");
          return { tarefa: tarefa === null ? null : tarefa === "true" };
        },
      },
    ],
    toDOM: (no): DOMOutputSpec =>
      no.attrs["tarefa"] === null ? ["li", 0] : ["li", { class: "tarefa", "data-tarefa": no.attrs["tarefa"] }, 0],
  },
  tabela: {
    group: "bloco",
    content: "linha+",
    isolating: true,
    parseDOM: [{ tag: "table" }],
    toDOM: (): DOMOutputSpec => ["div", { class: "tabela" }, ["table", ["tbody", 0]]],
  },
  linha: { content: "celula+", parseDOM: [{ tag: "tr" }], toDOM: (): DOMOutputSpec => ["tr", 0] },
  celula: {
    content: "inline*",
    isolating: true,
    attrs: { cabecalho: { default: false }, alinhamento: { default: null } },
    parseDOM: ["th", "td"].map((tag) => ({
      tag,
      getAttrs: (elemento: HTMLElement) => ({
        cabecalho: tag === "th",
        alinhamento: elemento.getAttribute("align"),
      }),
    })),
    toDOM: (no): DOMOutputSpec => [
      no.attrs["cabecalho"] ? "th" : "td",
      no.attrs["alinhamento"] ? { align: no.attrs["alinhamento"] } : {},
      0,
    ],
  },
  text: { group: "inline" },
  quebra: {
    group: "inline",
    inline: true,
    selectable: false,
    linebreakReplacement: true,
    parseDOM: [{ tag: "br" }],
    toDOM: (): DOMOutputSpec => ["br"],
  },
} satisfies Record<string, NodeSpec>;

function marcaSimples(tag: string, ...outras: string[]): MarkSpec {
  return { parseDOM: [tag, ...outras].map((nome) => ({ tag: nome })), toDOM: () => [tag, 0] };
}

const marks = {
  ligacao: {
    attrs: { href: { validate: "string" } },
    inclusive: false,
    parseDOM: [{ tag: "a[href]", getAttrs: (elemento) => ({ href: elemento.getAttribute("href") }) }],
    toDOM: (marca): DOMOutputSpec => ["a", { href: marca.attrs["href"], rel: "noopener noreferrer" }, 0],
  },
  cor: {
    attrs: { valor: { validate: "string" } },
    parseDOM: [
      {
        tag: "span[data-cor]",
        consuming: false,
        getAttrs: (elemento) => {
          const valor = corValida(elemento.getAttribute("data-cor") ?? "");
          return valor === undefined ? false : { valor };
        },
      },
    ],
    toDOM: ({ attrs }): DOMOutputSpec => ["span", { "data-cor": attrs["valor"], style: `color: ${attrs["valor"]}` }, 0],
  },
  fonte: {
    attrs: { nome: { validate: "string" } },
    parseDOM: [
      {
        tag: "span[data-fonte]",
        consuming: false,
        getAttrs: (elemento) => {
          const nome = fonteValida(elemento.getAttribute("data-fonte") ?? "");
          return nome === undefined ? false : { nome };
        },
      },
    ],
    toDOM: ({ attrs }): DOMOutputSpec => [
      "span",
      { "data-fonte": attrs["nome"], style: `font-family: ${cssDaFonte(attrs["nome"])}` },
      0,
    ],
  },
  tamanho: {
    attrs: { valor: { validate: "number" } },
    parseDOM: [
      {
        tag: "span[data-tamanho]",
        consuming: false,
        getAttrs: (elemento) => {
          const valor = tamanhoValido(`${elemento.getAttribute("data-tamanho")}px`);
          return valor === undefined ? false : { valor };
        },
      },
    ],
    toDOM: ({ attrs }): DOMOutputSpec => [
      "span",
      { "data-tamanho": attrs["valor"], style: `font-size: ${attrs["valor"]}px` },
      0,
    ],
  },
  realce: marcaSimples("mark"),
  negrito: marcaSimples("strong", "b"),
  italico: marcaSimples("em", "i"),
  sublinhado: marcaSimples("u"),
  riscado: marcaSimples("s", "del", "strike"),
  codigo: { ...marcaSimples("code"), code: true },
} satisfies Record<string, MarkSpec>;

export const esquema = new Schema({ nodes, marks });
