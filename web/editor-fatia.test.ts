import { EditorState, Fragment, Selection, Slice } from "/vendor/prosemirror.js";
import type { EditorView, Node as No } from "/vendor/prosemirror.js";
import { expect, test } from "vitest";
import { prepararFatia } from "./editor-fatia.ts";
import { esquema } from "./editor-esquema.ts";
import { documentoParaMarkdown, markdownParaDocumento } from "./editor-markdown.ts";
import { regrasDeDigitacao } from "./editor-teclas.ts";

const fatiaDe = (markdown: string) => new Slice(markdownParaDocumento(markdown).content, 0, 0);

function naCelula(markdown: string): string {
  const celula = esquema.node("celula", { cabecalho: true }, prepararFatia(fatiaDe(markdown), true).content);
  const tabela = esquema.node("tabela", null, [esquema.node("linha", null, [celula])]);
  return documentoParaMarkdown(esquema.node("doc", null, [tabela])).split("\n")[0]!;
}

test("blocos colados em uma célula ficam separados por quebras", () => {
  expect(naCelula("primeiro\n\nsegundo")).toBe("| primeiro<br>segundo |");
  expect(naCelula("- um\n- **dois**\n  - três")).toBe("| um<br>**dois**<br>três |");
  expect(naCelula("```\na\nb\n```")).toBe("| `a`<br>`b` |");
  expect(naCelula("| a | b |\n| --- | --- |\n| c | d |")).toBe("| a b<br>c d |");
});

test("atributos inválidos viram o padrão e o texto é mantido", () => {
  const texto = esquema.text("x");
  const paragrafo = esquema.node("paragrafo", null, [texto]);
  const casos: [No, string][] = [
    [esquema.node("titulo", { nivel: -1 }, [texto]), "# x"],
    [esquema.node("titulo", { nivel: 9 }, [texto]), "# x"],
    [esquema.node("lista_numerada", { inicio: -5 }, [esquema.node("item", null, [paragrafo])]), "1. x"],
  ];
  for (const [no, esperado] of casos) {
    const { content } = prepararFatia(new Slice(Fragment.from(no), 0, 0), false);
    expect(documentoParaMarkdown(esquema.node("doc", null, content))).toBe(esperado);
  }
});

test("atributos válidos continuam iguais", () => {
  const fatia = fatiaDe("### t\n\n3. a\n\n- [x] b\n\n```ts\nc\n```\n\n| d |\n| :-: |");
  expect(prepararFatia(fatia, false).eq(fatia)).toBe(true);
});

function digitar(texto: string): string {
  const regras = regrasDeDigitacao();
  let state = EditorState.create({ schema: esquema, plugins: [regras] });
  state = state.apply(state.tr.setSelection(Selection.atStart(state.doc)));
  for (const letra of texto) {
    const view = { get state() { return state; }, composing: false, dispatch: (tr: typeof state.tr) => (state = state.apply(tr)) };
    const { from, to } = state.selection;
    const tratado = regras.props.handleTextInput?.call(regras, view as unknown as EditorView, from, to, letra, () => state.tr);
    if (!tratado) state = state.apply(state.tr.insertText(letra, from, to));
  }
  return state.doc.textContent;
}

test("operadores de código não viram formatação ao digitar", () => {
  expect(digitar("if(a==b||c==d)")).toBe("if(a==b||c==d)");
  expect(digitar("x**2 + y**2")).toBe("x**2 + y**2");
  expect(digitar("um ==realce== e **negrito**")).toBe("um realce e negrito");
});
