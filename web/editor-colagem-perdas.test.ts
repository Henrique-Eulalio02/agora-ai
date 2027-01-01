import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DOMParser as LeitorDoEditor } from "/vendor/prosemirror.js";
import type { Slice } from "/vendor/prosemirror.js";
import * as colagem from "./editor-colagem.ts";
import { esquema } from "./editor-esquema.ts";
import { documentoParaMarkdown } from "./editor-markdown.ts";

const { window } = new JSDOM();

beforeAll(() => vi.stubGlobal("DOMParser", window.DOMParser));
afterAll(() => vi.unstubAllGlobals());

function lerPreparado(html: string) {
  const pagina = new window.DOMParser().parseFromString(colagem.prepararHtml(html), "text/html");
  const documento = LeitorDoEditor.fromSchema(esquema).parse(pagina.body);
  documento.check();
  return documento;
}

const colar = (html: string) => documentoParaMarkdown(lerPreparado(html));
const textoColado = (html: string) => {
  const documento = lerPreparado(html);
  return documento.textBetween(0, documento.content.size, "\n", "\n");
};

const mathml = (tex: string, atributos = "") =>
  `<math xmlns="http://www.w3.org/1998/Math/MathML" ${atributos}><semantics><mrow><msup><mi>x</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`;
const katex = (tex: string) =>
  `<span class="katex"><span class="katex-mathml">${mathml(tex)}</span><span class="katex-html" aria-hidden="true"><span>x</span><span>2</span></span></span>`;

describe("fórmulas", () => {
  it("cola KaTeX em linha e em bloco como TeX, uma vez", () => {
    expect(textoColado(`<p>antes ${katex("x^2")} depois</p>`)).toBe("antes $x^2$ depois");
    expect(textoColado(`<p>a</p><span class="katex-display">${katex("x^2")}</span><p>b</p>`)).toBe("a\n$$x^2$$\nb");
  });

  it("cola MathJax 3 e 2 como TeX, uma vez", () => {
    const tres = `<p>a <mjx-container class="MathJax" display="true"><mjx-math aria-hidden="true"><mjx-mi></mjx-mi></mjx-math><mjx-assistive-mml>${mathml("y_1")}</mjx-assistive-mml></mjx-container></p>`;
    expect(textoColado(tres)).toBe("a\n$$y_1$$");
    const dois = `<p>a <span class="MathJax_Preview">p</span><span class="MathJax"><nobr aria-hidden="true">x2</nobr><span class="MJX_Assistive_MathML">${mathml("z")}</span></span><script type="math/tex">x^2</script> b</p>`;
    expect(textoColado(dois)).toBe("a $x^2$ b");
    expect(textoColado(`<p><script type="math/tex; mode=display">x^2</script></p>`)).toBe("$$x^2$$");
  });

  it("cola MathML solto e a fórmula da Wikipedia", () => {
    expect(textoColado(`<p>v ${mathml("x^2")}</p>`)).toBe("v $x^2$");
    const wiki = `<p>e <span class="mwe-math-element"><span class="mwe-math-mathml-a11y" style="display:none">${mathml("{\\displaystyle E=mc^{2}}")}</span><img aria-hidden="true" alt="{\\displaystyle E=mc^{2}}"></span></p>`;
    expect(textoColado(wiki)).toBe("e $E=mc^{2}$");
    expect(textoColado(`<p><img aria-hidden="true" alt="{\\displaystyle a+b}"></p>`)).toBe("$a+b$");
  });

  it("usa o texto visível quando não há TeX", () => {
    expect(textoColado("<p>r <math><msup><mi>x</mi><mn>2</mn></msup><mo>+</mo><mi>y</mi></math></p>")).toBe("r x²+y");
    expect(textoColado(`<p><span class="katex"><span class="katex-html" aria-hidden="true">ab</span></span></p>`)).toBe(
      "ab",
    );
  });
});

describe("legendas, sobrescritos e subscritos", () => {
  it("mantém a legenda da tabela e a da figura", () => {
    const tabela = "<table><caption>Tabela 1</caption><tr><td>a</td><td>b</td></tr></table>";
    expect(colar(tabela)).toBe("Tabela 1\n\n| a | b |\n| --- | --- |");
    expect(textoColado(`<figure>${tabela}<figcaption>Fonte: x</figcaption></figure>`)).toContain("Fonte: x");
  });

  it.each([
    ["10<sup>6</sup>", "10⁶"],
    ["H<sub>2</sub>O", "H₂O"],
    ["x<sup>-1</sup>", "x⁻¹"],
    ["x<sup>q+1</sup>", "x^(q+1)"],
    ["a<sub>max,q</sub>", "a_(max,q)"],
    ["fato<sup>[1]</sup>", "fato[1]"],
    ["marca<sup>®</sup>", "marca®"],
    ['10<span style="vertical-align:super;font-size:0.6em">6</span>', "10⁶"],
  ])("cola %s como %s", (html, esperado) => {
    expect(textoColado(`<p>${html}</p>`)).toBe(esperado);
  });
});

describe("HTML de outros editores ProseMirror", () => {
  it("mantém negrito e cor de estilos inline", () => {
    const html = `<p data-pm-slice="1 1 []"><span style="font-weight:700;color:#ff0000">a</span></p>`;
    expect(colar(html)).toMatch(/^<span style="color:#[0-9a-f]{6}">\*\*a\*\*<\/span>$/);
  });

  it("lê as tarefas do Tiptap", () => {
    const item = (feito: boolean, texto: string) =>
      `<li data-checked="${feito}" data-type="taskItem"><label><input type="checkbox"><span></span></label><div><p>${texto}</p></div></li>`;
    const html = `<ul data-type="taskList" data-pm-slice="3 3 []">${item(true, "a")}${item(false, "b")}</ul>`;
    expect(colar(html)).toBe("- [x] a\n- [ ] b");
    expect(colagem.prepararHtml(html)).not.toContain("data-pm-slice");
  });

  it("devolve idêntico o HTML do próprio editor sem cor nem fonte", () => {
    const html =
      '<ul data-pm-slice="0 0 []"><li class="tarefa" data-tarefa="true"><p><strong>a</strong></p></li></ul>' +
      '<pre data-linguagem="ts"><code>x  = 1\ny</code></pre>' +
      '<div class="tabela"><table><tbody><tr><th align="right"><a href="https://a.com/" rel="noopener noreferrer">b</a></th></tr></tbody></table></div>';
    expect(colagem.prepararHtml(html)).toBe(html);
    const semMarca = html.replace(' data-pm-slice="0 0 []"', "");
    expect(lerPreparado(semMarca).eq(lerPreparado(html))).toBe(true);
  });
});

describe("tabelas hostis", () => {
  const celulas = (html: string) => {
    let total = 0;
    lerPreparado(html).descendants((no) => {
      if (no.type.name === "celula") total++;
    });
    return total;
  };

  it("limita a expansão de colspan e rowspan sem perder texto", () => {
    const linhas = Array.from(
      { length: 300 },
      (_, y) => `<tr><td colspan="100000000" rowspan="100000000">t${y}</td></tr>`,
    ).join("");
    const html = `<table>${linhas}</table>`;
    const texto = textoColado(html);
    for (let y = 0; y < 300; y++) expect(texto).toContain(`t${y}`);
    expect(celulas(html)).toBeLessThanOrEqual(20300);
  });

  it("não preenche uma tabela muito irregular e mantém o texto", () => {
    const larga = `<tr>${"<td>a</td>".repeat(300)}</tr>`;
    const html = `<table>${larga}${"<tr><td>b</td></tr>".repeat(300)}</table>`;
    expect(celulas(html)).toBeLessThanOrEqual(20600);
    expect(textoColado(html).match(/b/g)).toHaveLength(300);
  });
});

describe("fatiaDoTextoColado", () => {
  const python = "class A:\n    def __init__(self):\n        self.p = r'C:\\tmp\\*.txt &amp;'";
  const colarTexto = (texto: string, dadosDoEditor = "", html = ""): Slice =>
    colagem.fatiaDoTextoColado({ html, texto, dadosDoEditor });
  const doEditor = (mode: string) => JSON.stringify({ mode });
  const literal = (fatia: Slice) => fatia.content.textBetween(0, fatia.content.size, "\n\n", "\n");

  it("cola código do VS Code em bloco idêntico", () => {
    const bloco = colarTexto(python.replaceAll("\n", "\r\n"), doEditor("python")).content.firstChild!;
    expect([bloco.type.name, bloco.attrs["linguagem"], bloco.textContent]).toEqual([
      "bloco_de_codigo",
      "python",
      python,
    ]);
  });

  it("interpreta o modo markdown e mantém literal uma linha de código", () => {
    expect(String(colarTexto("# a", doEditor("markdown")).content)).toBe('<titulo("a")>');
    const linha = "def __init__(self): **x**";
    expect(literal(colarTexto(linha, doEditor("python")))).toBe(linha);
  });

  it("reconhece código em texto puro", () => {
    for (const texto of [python, "# instala\nnpm install", '{\n  "a": 1\n}', "const a = 1;\n- b"]) {
      const bloco = colarTexto(texto).content.firstChild!;
      expect([bloco.type.name, bloco.textContent]).toEqual(["bloco_de_codigo", texto]);
    }
  });

  it("interpreta markdown com sinais claros", () => {
    expect(String(colarTexto("# a\n\n- **b**").content)).toBe('<titulo("a"), lista(item(paragrafo(negrito("b"))))>');
    expect(colarTexto("```py\ndef f():\n    pass\n```").content.firstChild!.textContent).toBe("def f():\n    pass");
  });

  it.each([
    "C:\\tmp\\*.txt &amp;",
    "def __init__(self):",
    "a *b* `c`\n  d ==e==\n\nf ~~g~~",
    "**negrito** em C:\\tmp\\*.txt",
    "Lista de compras;\npão;",
  ])("cola literal na dúvida: %s", (texto) => {
    expect(literal(colarTexto(texto))).toBe(texto);
  });

  it("trata código colorido sem dados do editor como código", () => {
    const html = `<div style="font-family:Menlo, monospace;white-space:pre"><div><span>a</span></div></div>`;
    expect(colarTexto("a\n# b", "", html).content.firstChild!.type.name).toBe("bloco_de_codigo");
  });
});
