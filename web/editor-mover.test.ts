import { EditorState, TextSelection, history, undo } from "/vendor/prosemirror.js";
import type { Command } from "/vendor/prosemirror.js";
import { expect, test } from "vitest";
import { documentoParaMarkdown, markdownParaDocumento } from "./editor-markdown.ts";
import { blocosMarcados, faixaParaMover, marcarUltimosBlocos, moverBlocos } from "./editor-mover.ts";

function estado(markdown: string, trecho: string): EditorState {
  const doc = markdownParaDocumento(markdown);
  let posicao = 0;
  doc.descendants((no, inicio) => {
    const indice = no.text?.indexOf(trecho) ?? -1;
    if (indice >= 0) posicao = inicio + indice;
  });
  return EditorState.create({
    doc,
    selection: TextSelection.create(doc, posicao),
    plugins: [history(), blocosMarcados()],
  });
}

function aplicar(state: EditorState, ...comandos: Command[]): EditorState {
  return comandos.reduce((atual, comando) => {
    let novo = atual;
    comando(atual, (tr) => {
      novo = atual.apply(tr);
    });
    novo.doc.check();
    return novo;
  }, state);
}

const markdownDe = (state: EditorState) => documentoParaMarkdown(state.doc);
const subir = moverBlocos("subir");
const descer = moverBlocos("descer");
const DIAGRAMA = "```mermaid\nflowchart TD\n  a --> b\n```";

test("sobe o diagrama e mantém o cursor nele", () => {
  const movido = aplicar(estado(`um\n\ndois\n\n${DIAGRAMA}`, "a -->"), subir);
  expect(markdownDe(movido)).toBe(`um\n\n${DIAGRAMA}\n\ndois`);
  expect(movido.selection.$from.parent.textContent).toContain("a --> b");
  expect(movido.doc.textBetween(movido.selection.from, movido.selection.from + 3)).toBe("a -");
});

test("leva a seção inteira, e o que ela encontra no caminho não entra nela", () => {
  const inicial = estado("p1\n\np2\n\n## A\n\ntexto\n\n---", "A");
  const movido = aplicar(inicial, subir, subir);
  expect(markdownDe(movido)).toBe("## A\n\ntexto\n\n---\n\np1\n\np2");
  expect(markdownDe(aplicar(movido, descer, descer))).toBe(markdownDe(inicial));
});

test("move dentro de uma lista a lista toda", () => {
  expect(markdownDe(aplicar(estado("um\n\n- a\n- b", "b"), subir))).toBe("- a\n- b\n\num");
});

test("não passa das pontas", () => {
  expect(subir(estado("um\n\ndois", "um"))).toBe(false);
  expect(descer(estado("um\n\ndois", "dois"))).toBe(false);
});

test("desfazer volta um movimento por vez", () => {
  const movido = aplicar(estado("um\n\ndois\n\ntrês", "três"), subir, subir);
  expect(markdownDe(aplicar(movido, undo))).toBe("um\n\ntrês\n\ndois");
});

test("o trecho acrescentado anda inteiro até o cursor mudar", () => {
  const inicial = estado(`## A\n\na\n\n## B\n\nb\n\nVeja:\n\n## Fluxo\n\n${DIAGRAMA}\n\nfim`, "b");
  const marcado = inicial.apply(marcarUltimosBlocos(inicial, 4));
  const movido = aplicar(marcado, subir);
  expect(markdownDe(movido)).toBe(`## A\n\na\n\nVeja:\n\n## Fluxo\n\n${DIAGRAMA}\n\nfim\n\n## B\n\nb`);
  const comOutroCursor = movido.apply(movido.tr.setSelection(TextSelection.atEnd(movido.doc)));
  expect(faixaParaMover(comOutroCursor)).toEqual({ de: 7, ate: 8 });
});
