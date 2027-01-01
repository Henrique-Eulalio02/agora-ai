import { JSDOM } from "jsdom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DOMParser as LeitorDoEditor } from "/vendor/prosemirror.js";
import { deveColarComoTexto, fatiaDoMarkdown, prepararHtml } from "./editor-colagem.ts";
import { esquema } from "./editor-esquema.ts";
import { documentoParaMarkdown } from "./editor-markdown.ts";

const { window } = new JSDOM();

beforeAll(() => vi.stubGlobal("DOMParser", window.DOMParser));
afterAll(() => vi.unstubAllGlobals());

function colar(html: string): string {
  const pagina = new window.DOMParser().parseFromString(prepararHtml(html), "text/html");
  const documento = LeitorDoEditor.fromSchema(esquema).parse(pagina.body);
  documento.check();
  return documentoParaMarkdown(documento);
}

describe("colagem de documentos", () => {
  it("lê o Google Docs", () => {
    const html = `<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">
      <h2 dir="ltr"><span style="font-size:16pt;font-weight:700;font-family:Arial">Plano</span></h2>
      <p dir="ltr"><span style="font-size:11pt;font-family:Arial;color:#000000;white-space:pre-wrap">Um texto comum com </span><span style="font-size:11pt;font-family:Arial;font-weight:700;white-space:pre-wrap">negrito</span><span style="font-size:11pt;font-family:Arial;white-space:pre-wrap">, </span><span style="font-size:11pt;font-family:Arial;font-style:italic">itálico</span><span style="font-size:11pt;font-family:Arial;text-decoration:underline">sub</span></p>
      <br />
      <ul><li dir="ltr" aria-level="1"><p><span style="font-size:11pt;font-family:Arial">um</span></p></li>
      <ul><li dir="ltr" aria-level="2"><p><span style="font-size:11pt;font-family:Arial">dois</span></p></li></ul>
      <li dir="ltr" aria-level="1"><p><span style="font-size:11pt;font-family:Arial">três</span></p></li></ul></b>`;
    expect(colar(html)).toBe("## Plano\n\nUm texto comum com **negrito**, *itálico*<u>sub</u>\n\n- um\n  - dois\n- três");
  });

  it("lê listas, classes e comentários do Word", () => {
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style><!--
      /* Style Definitions */
      p.MsoNormal, li.MsoNormal {font-size:11.0pt;font-family:"Calibri",sans-serif;}
      span.Destaque {color:#C00000;font-weight:bold;}
      --></style></head><body lang=PT-BR>
      <p class=MsoNormal>Um parágrafo longo de texto normal<o:p></o:p></p>
      <p class=MsoNormal><span class=Destaque>Atenção</span> e <span style='background:yellow;mso-highlight:yellow'>grifo</span><o:p></o:p></p>
      <p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>1.<span>&nbsp;&nbsp;</span></span><![endif]>primeiro<o:p></o:p></p>
      <p class=MsoListParagraph style='mso-list:l0 level2 lfo1'><!--[if !supportLists]--><span style='mso-list:Ignore'>o<span>&nbsp;&nbsp;</span></span><!--[endif]-->sub<o:p></o:p></p>
      <p class=MsoListParagraph style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>2.</span><![endif]>segundo</p>
      <p class=MsoNormal><o:p>&nbsp;</o:p></p></body></html>`;
    expect(colar(html).replace(/#[0-9a-f]{6}/, "#cor")).toBe(
      'Um parágrafo longo de texto normal\n\n<span style="color:#cor">**Atenção**</span> e ==grifo==\n\n1. primeiro\n   - sub\n2. segundo',
    );
  });

  it("lê o Apple Notes e Pages", () => {
    const html = `<head><style type="text/css">p.p1 {margin: 0.0px; font: 12.0px Helvetica; color: #000000}
      p.p2 {margin: 0.0px; font: bold 18.0px Helvetica} span.s1 {text-decoration: line-through}</style></head>
      <body><p class="p2">Grande</p><p class="p1">texto normal bem mais comprido <span class="s1">velho</span></p>
      <ul class="ul1"><li class="p1"><i>a</i></li></ul></body>`;
    expect(colar(html)).toBe(
      '<span style="font-size:24px">**Grande**</span>\n\ntexto normal bem mais comprido ~~velho~~\n\n- *a*',
    );
  });

  it("lê tarefas e código de páginas como Notion e ChatGPT", () => {
    const html = `<ul><li><input type="checkbox" checked> feito</li><li><input type="checkbox"> falta</li></ul>
      <pre><div><div>python</div><div><button>Copiar</button></div></div><div><code class="!whitespace-pre language-python"><span style="color:#2e95d3">def</span> f():\n    <span>pass</span>\n</code></div></pre>
      <p>Use <code style="background:#eee">npm</code>.</p>`;
    expect(colar(html)).toBe("- [x] feito\n- [ ] falta\n\n```python\ndef f():\n    pass\n```\n\nUse `npm`.");
  });

  it("lê o LibreOffice", () => {
    const html = `<style type="text/css">p { margin-bottom: 0.25cm; color: #000000 }</style>
      <p><font face="Liberation Serif, serif"><font size="3">um texto normal e comprido </font></font><font color="#ff0000"><font face="Courier New, monospace"><font size="5">código</font></font></font></p>`;
    expect(colar(html).replace(/#[0-9a-f]{6}/, "#cor")).toBe(
      'um texto normal e comprido <span style="color:#cor;font-family:Courier New;font-size:24px">código</span>',
    );
  });

  it("separa divs e quebras duplas, e mantém links permitidos", () => {
    const html = `<div>a<br>b<br><br>c</div><div><br></div><div><a href="https://a.com" style="color:#0000ee;text-decoration:underline">d</a> <a href="javascript:alert(1)">e</a> <a href="/rel">f</a></div><blockquote><p>g</p></blockquote><hr>`;
    expect(colar(html)).toBe("a\\\nb\n\nc\n\n[d](https://a.com/) e f\n\n> g\n\n---");
  });

  it("normaliza tabelas com células mescladas", () => {
    const html = `<table><thead><tr><th colspan="2">a</th><th align="right">b</th></tr></thead>
      <tbody><tr><td rowspan="2">c</td><td><p>d</p><p>e</p></td><td>f</td></tr><tr><td>g</td></tr></tbody></table>`;
    expect(colar(html)).toBe("| a |  | b |\n| --- | --- | --: |\n| c | d<br>e | f |\n|  | g |  |");
  });

  it("aninha listas mal formadas", () => {
    expect(colar("<ul><li>a</li><ol start='3'><li>b</li></ol><li>c</li></ul>")).toBe("- a\n\n  3. b\n- c");
  });

  it("remove scripts, estilos e conteúdo oculto, e troca imagem pelo texto alternativo", () => {
    const html = `<style>.x{display:none}</style><p>a<script>alert(1)</script><span class="x">b</span><span style="display:none">c</span><span hidden>d</span><img src="x" onerror="alert(1)" alt=" e"><img src="y"></p>`;
    expect(prepararHtml(html)).toBe("<p>a e</p>");
  });

  it("trata texto parecido com HTML como texto", () => {
    expect(prepararHtml("<p>&lt;script&gt; &amp;amp;</p>")).toBe("<p>&lt;script&gt; &amp;amp;</p>");
  });
});

describe("cores, fontes e tamanhos", () => {
  it.each(["#000", "#333333", "rgb(55, 53, 47)", "white", "windowtext", "rgba(255,0,0,0)"])(
    "trata %s como cor padrão",
    (cor) => {
      expect(colar(`<p><span style="color:${cor}">a</span></p>`)).toBe("a");
    },
  );

  it.each(["#000080", "rgb(128, 0, 128)", "hsl(0, 100%, 25%)", "#6fdd8b"])("mantém %s legível no fundo", (cor) => {
    const achada = /color:#([0-9a-f]{6})/.exec(colar(`<p><span style="color:${cor}">a</span></p>`))![1]!;
    const linear = [0, 2, 4].map((inicio) => {
      const fracao = Number.parseInt(achada.slice(inicio, inicio + 2), 16) / 255;
      return fracao <= 0.04045 ? fracao / 12.92 : ((fracao + 0.055) / 1.055) ** 2.4;
    });
    const luz = 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
    expect((luz + 0.05) / (0.0095 + 0.05)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["#ffffff", "#f6f8fa", "transparent", "#212121"])("não realça o fundo %s", (fundo) => {
    expect(colar(`<p><span style="background-color:${fundo}">a</span></p>`)).toBe("a");
  });

  it("torna padrão a fonte e o tamanho predominantes", () => {
    const html = `<div style="font-family:Georgia;font-size:20px"><p>texto predominante bem comprido</p>
      <p><span style="font-family:Arial;font-size:30px">a</span> <span style="font-family:Inventada;font-size:1.2em">b</span></p></div>`;
    expect(colar(html)).toBe(
      'texto predominante bem comprido\n\n<span style="font-family:Arial;font-size:24px">a</span> <span style="font-size:20px">b</span>',
    );
  });

  it("devolve idêntico o HTML do próprio editor", () => {
    const html = `<p data-pm-slice="1 1 []"><span data-cor="#a8a2b5">a</span><span data-fonte="Arial">b</span><span data-tamanho="12">c</span></p>`;
    expect(prepararHtml(`<meta charset="utf-8">${html}`)).toBe(html);
  });

  it("não deixa passar destino perigoso com a marca do editor", () => {
    expect(prepararHtml('<p data-pm-slice="1 1 []"><a href="javascript:alert(1)" onclick="x()">a</a></p>')).toBe(
      '<p data-pm-slice="1 1 []"><a>a</a></p>',
    );
  });
});

describe("deveColarComoTexto", () => {
  const codigo = `<div style="color:#ccc;font-family:Menlo, monospace;white-space:pre"><div><span style="color:#f00">const</span></div></div>`;

  it.each([
    ["sem HTML", "", "a", []],
    ["do editor de código", "<div>a</div>", "a", ["vscode-editor-data"]],
    ["de código colorido", codigo, "const", []],
    ["sem formatação e com markdown", "<div># a</div><div>- b</div>", "# a\n- b", []],
    ["sem conteúdo útil", "<img src='x'>", "a", []],
  ])("cola como texto quando vem %s", (_, html, texto, tipos) => {
    expect(deveColarComoTexto(html, texto, tipos)).toBe(true);
  });

  it.each([
    ["formatação", "<p><b>a</b></p>", "a"],
    ["texto comum", "<p>uma frase.</p>", "uma frase."],
    ["a marca do editor", '<p data-pm-slice="1 1 []">**a**</p>', "**a**"],
    ["uma lista", "<ul><li>**a**</li></ul>", "**a**"],
  ])("usa o HTML quando há %s", (_, html, texto) => {
    expect(deveColarComoTexto(html, texto, ["text/html"])).toBe(false);
  });
});

describe("fatiaDoMarkdown", () => {
  it("abre o parágrafo único para juntar à linha", () => {
    const fatia = fatiaDoMarkdown(" **a** b ");
    expect([fatia.openStart, fatia.openEnd]).toEqual([1, 1]);
    expect(fatia.content.firstChild!.textContent).toBe(" a b ");
  });

  it("mantém as quebras simples e interpreta blocos", () => {
    expect(fatiaDoMarkdown("a\r\nb").content.firstChild!.childCount).toBe(3);
    const fatia = fatiaDoMarkdown("# a\n\n- b");
    expect([fatia.openStart, fatia.openEnd]).toEqual([0, 0]);
    expect(String(fatia.content)).toBe('<titulo("a"), lista(item(paragrafo("b")))>');
  });

  it("não muda texto comum", () => {
    const texto = "Custa R$ 5 * 2, a == b, c_d e <não é tag>.";
    expect(fatiaDoMarkdown(texto).content.firstChild!.textContent).toBe(texto);
  });
});
