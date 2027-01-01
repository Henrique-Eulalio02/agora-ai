import { afterEach, describe, expect, it, vi } from "vitest";
import { montarMarkdown } from "./markdown-dom.ts";
import { contarPalavras, interpretarMarkdown } from "./markdown.ts";
import type { ElementoMarkdown, NoMarkdown } from "./tipos.ts";

const PERMITIDAS = new Set(
  "p h1 h2 h3 h4 h5 h6 ul ol li blockquote pre code strong em del a br hr table thead tbody tr th td div input".split(" "),
);

const nos = (corpo: string) => interpretarMarkdown(corpo).nos;
const texto = (lista: NoMarkdown[]): string =>
  lista.map((no) => (typeof no === "string" ? no : texto(no.filhos))).join("");
const elementos = (lista: NoMarkdown[]): ElementoMarkdown[] =>
  lista.flatMap((no) => (typeof no === "string" ? [] : [no, ...elementos(no.filhos)]));
const buscar = (corpo: string, tag: string) => elementos(nos(corpo)).filter((no) => no.tag === tag);
const ligadas = (corpo: string) => buscar(corpo, "a").map((no) => no.notaLigada);

describe("segurança", () => {
  it.each([
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    'antes <img src=x onerror="alert(1)"> depois',
    '<a href="javascript:alert(1)">x</a>',
    "<iframe src='data:text/html,x'></iframe>",
    "<!-- nota -->",
    "<style>body{}</style>",
  ])("mostra como texto o HTML %s", (corpo) => {
    expect(texto(nos(corpo))).toBe(corpo);
    for (const no of elementos(nos(corpo))) {
      expect(["p", "pre"]).toContain(no.tag);
      expect(no.atributos).toEqual({});
    }
  });

  it.each([
    "[x](javascript:alert(1))",
    "[x](JaVaScRiPt:alert(1))",
    "[x](javascript&#58;alert(1))",
    "[x](java&#10;script:alert(1))",
    "[x](&#1;javascript:alert(1))",
    "[x](data:text/html;base64,eA==)",
    "[x](vbscript:a)",
    "[x](file:///etc/passwd)",
    "[x](/relativo)",
    "[x][r]\n\n[r]: javascript:alert(1)",
  ])("mostra como texto o destino proibido %s", (corpo) => {
    const [escrito] = corpo.split("\n\n");
    expect(nos(corpo)).toEqual([{ tag: "p", atributos: {}, filhos: [escrito] }]);
  });

  it("reduz ao texto alternativo a imagem de destino proibido", () => {
    expect(nos("![x](data:image/png;base64,eA==)")).toEqual([{ tag: "p", atributos: {}, filhos: ["x"] }]);
  });

  it("não cria link para autolink de outro esquema", () => {
    expect(buscar("<javascript:alert(1)>", "a")).toEqual([]);
  });

  it("aceita http, https e mailto com atributos fixos", () => {
    const links = buscar('[a](http://a.com "t") <https://b.com> c@d.com', "a");
    expect(links.map((no) => no.atributos["href"])).toEqual(["http://a.com/", "https://b.com/", "mailto:c@d.com"]);
    for (const no of links) {
      expect(Object.keys(no.atributos)).toEqual(["href", "target", "rel"]);
      expect(no.atributos["rel"]).toBe("noopener noreferrer");
      expect(no.atributos["target"]).toBe("_blank");
    }
  });

  it("troca imagem por link com o texto alternativo ou o endereço", () => {
    expect(buscar("![gato](https://a.com/g.png)", "a")[0]?.filhos).toEqual(["gato"]);
    expect(buscar("![](https://a.com/g.png)", "a")[0]?.filhos).toEqual(["https://a.com/g.png"]);
    expect(buscar("[![selo](https://a.com/s.png)](https://b.com)", "a")).toHaveLength(1);
  });

  it("só produz tags permitidas", () => {
    const corpo =
      "# a\n\n- [ ] b\n\n> *c* **d** ~~e~~ `f`  \ng\n\n---\n\n|h|\n|-|\n|i|\n\n```html\n<b>\n```\n\n1. <video>\n\n[^1]";
    for (const no of elementos(nos(corpo))) expect(PERMITIDAS).toContain(no.tag);
  });
});

describe("formatação além do markdown", () => {
  it.each([
    ["<b>a</b>", "strong"],
    ["<strong>a</strong>", "strong"],
    ["<i>a</i>", "em"],
    ["<em>a</em>", "em"],
    ["<s>a</s>", "del"],
    ["<strike>a</strike>", "del"],
    ["<del>a</del>", "del"],
    ["<u>a</u>", "u"],
    ["<mark>a</mark>", "mark"],
    ["==a==", "mark"],
  ])("reconhece %s", (corpo, tag) => {
    expect(nos(corpo)).toEqual([{ tag: "p", atributos: {}, filhos: [{ tag, atributos: {}, filhos: ["a"] }] }]);
  });

  it("reconhece quebra e span com estilo aceito", () => {
    expect(buscar("a<br/>b", "br")).toHaveLength(1);
    const [span] = buscar('<span style="COLOR: #FF8087; font-size:20px">**a**</span>', "span");
    expect(span?.atributos).toEqual({ style: "color:#ff8087;font-size:20px" });
    expect(elementos(span!.filhos).map((no) => no.tag)).toEqual(["strong"]);
  });

  it.each([
    '<u onclick="x()">a</u>',
    '<b class="x">a</b>',
    '<span onclick="x()" style="color:#ff0000">a</span>',
    '<span style="color:#ff0000" class="x">a</span>',
    '<span style="position:fixed">a</span>',
    '<span style="color:url(javascript:1)">a</span>',
    "<span>a</span>",
    "<u>a",
    "a</u>",
    "**a <u>b** c</u>",
  ])("mantém como texto %s", (corpo) => {
    expect(elementos(nos(corpo)).map((no) => no.tag)).not.toContain("u");
    expect(elementos(nos(corpo)).map((no) => no.tag)).not.toContain("span");
    expect(texto(nos(corpo))).toBe(corpo.startsWith("**") ? "a <u>b c</u>" : corpo);
  });

  it("não deixa um span recusado fechar o de fora", () => {
    const [fora] = buscar('<span style="color:#ff0000">a<span class="x">b</span>c</span>', "span");
    expect(texto(fora!.filhos)).toBe('a<span class="x">b</span>c');
  });

  it.each(["a == b == c", "a==b && c==d", "`==a==`", "== a ==", "===", "a\\==b=="])("não realça %j", (corpo) => {
    expect(buscar(corpo, "mark")).toEqual([]);
  });

  it("ignora o fecho dentro de código", () => {
    expect(texto(buscar("==a `b==` c==", "mark"))).toBe("a b== c");
  });

  it("guarda a linguagem do bloco de código", () => {
    expect(buscar("```ts\na\n```", "pre")[0]?.atributos).toEqual({ "data-linguagem": "ts" });
  });
});

describe("entidades", () => {
  it("decodifica uma única vez", () => {
    expect(texto(nos("&amp; &copy; &#233; &#xE9; &eacute;"))).toBe("& © é é é");
    expect(texto(nos("&amp;copy; &amp;amp;"))).toBe("&copy; &amp;");
    expect(texto(nos("\\&amp;"))).toBe("&amp;");
    expect(texto(nos("&inexistente; & &#0;"))).toBe("&inexistente; & \ufffd");
  });

  it("não transforma entidade em elemento nem em marcação", () => {
    expect(nos("&lt;script&gt; &#42;x&#42;")).toEqual([{ tag: "p", atributos: {}, filhos: ["<script> *x*"] }]);
  });

  it("mantém literais dentro de código", () => {
    expect(texto(nos("`&amp;`"))).toBe("&amp;");
    expect(texto(nos("```\n&copy; [[x]]\n```"))).toBe("&copy; [[x]]");
    expect(texto(nos("    &#233;"))).toBe("&#233;");
  });

  it("decodifica em links, títulos e ligações", () => {
    expect(buscar("[x](https://a.com/?a=1&amp;b=2)", "a")[0]?.atributos["href"]).toBe("https://a.com/?a=1&b=2");
    expect(interpretarMarkdown("# A &amp; B").titulos[0]?.texto).toBe("A & B");
    expect(ligadas("[[P&amp;D]]")).toEqual(["P&D"]);
  });
});

describe("ligações entre notas", () => {
  it("cria o link sem href, com ou sem texto próprio", () => {
    expect(buscar("[[Minha nota]] e [[Outra|ver]]", "a")).toEqual([
      { tag: "a", atributos: {}, filhos: ["Minha nota"], notaLigada: "Minha nota" },
      { tag: "a", atributos: {}, filhos: ["ver"], notaLigada: "Outra" },
    ]);
  });

  it.each([
    ["[[a_b_c]]", "a_b_c"],
    ["_ver [[a_ b]]_", "a_ b"],
    ["*ver [[a* b]] aqui*", "a* b"],
    ["**[[x**y]]**", "x**y"],
    ["[[_privado_]]", "_privado_"],
  ])("preserva o título em %s", (corpo, titulo) => {
    expect(ligadas(corpo)).toEqual([titulo]);
  });

  it("funciona em tabelas, listas e títulos", () => {
    expect(ligadas("|a|\n|-|\n|[[x\\|y]]|")).toEqual(["x"]);
    expect(ligadas("- [ ] [[tarefa]]")).toEqual(["tarefa"]);
    expect(interpretarMarkdown("## Sobre [[x|y]]").titulos[0]?.texto).toBe("Sobre y");
  });

  it("não age em código nem quando escapada ou vazia", () => {
    expect(ligadas("`[[a]]`\n\n```\n[[b]]\n```")).toEqual([]);
    expect(ligadas("\\[[c]] [[ ]] [[]]")).toEqual([]);
  });
});

describe("blocos", () => {
  it("marca tarefas, também em lista espaçada", () => {
    for (const corpo of ["- [ ] a\n- [x] b", "- [ ] a\n\n- [x] b"]) {
      expect(buscar(corpo, "li").map((no) => no.atributos["class"])).toEqual(["tarefa", "tarefa"]);
      expect(buscar(corpo, "input").map((no) => no.atributos)).toEqual([
        { type: "checkbox", disabled: "" },
        { type: "checkbox", disabled: "", checked: "" },
      ]);
      expect(texto(nos(corpo)).replace(/\s/g, "")).toBe("ab");
    }
  });

  it("envolve a tabela e mantém o alinhamento", () => {
    const [caixa] = nos("|a|b|c|\n|:-|-:|-|\n|1|2|3|") as ElementoMarkdown[];
    expect(caixa?.atributos).toEqual({ class: "tabela" });
    expect(elementos([caixa!]).filter((no) => no.tag === "td").map((no) => no.atributos)).toEqual([
      { align: "left" },
      { align: "right" },
      {},
    ]);
  });

  it("respeita o início de listas ordenadas", () => {
    expect(buscar("3. a\n4. b", "ol")[0]?.atributos).toEqual({ start: "3" });
    expect(buscar("1. a", "ol")[0]?.atributos).toEqual({});
    expect(buscar("0. a", "ol")[0]?.atributos).toEqual({ start: "0" });
  });
});

describe("títulos", () => {
  it("gera ids únicos, estáveis e iguais aos do heading", () => {
    const corpo = "# Ação\n## Ação\n## Ação 2\n### !!!\n### ???\n#### **Forte** `x`";
    const { titulos, nos: lista } = interpretarMarkdown(corpo);
    expect(titulos.map((titulo) => titulo.id)).toEqual([
      "secao-acao",
      "secao-acao-2",
      "secao-acao-2-2",
      "secao-titulo",
      "secao-titulo-2",
      "secao-forte-x",
    ]);
    expect(titulos.at(-1)).toEqual({ id: "secao-forte-x", nivel: 4, texto: "Forte x" });
    expect((lista as ElementoMarkdown[]).map((no) => no.atributos["id"])).toEqual(titulos.map((titulo) => titulo.id));
    expect(interpretarMarkdown(corpo).titulos).toEqual(titulos);
  });

  it("ignora headings aninhados", () => {
    const documento = interpretarMarkdown("> # a\n\n- # b");
    expect(documento.titulos).toEqual([]);
    expect(elementos(documento.nos).filter((no) => no.tag === "h1").map((no) => no.atributos)).toEqual([{}, {}]);
  });
});

describe("limites", () => {
  it.each([
    ["citações", `${">".repeat(20000)} a`],
    ["ênfases", `${"*a ".repeat(3000)}${"b* ".repeat(3000)}`],
    ["listas", Array.from({ length: 500 }, (_, nivel) => `${"  ".repeat(nivel)}- a`).join("\n")],
    ["tamanho", "a ".repeat(600_000)],
  ])("devolve o texto num pre com %s demais", (_, corpo) => {
    expect(interpretarMarkdown(corpo)).toEqual({
      nos: [{ tag: "pre", atributos: {}, filhos: [corpo] }],
      titulos: [],
    });
  });
});

describe("contarPalavras", () => {
  it.each([
    ["", 0],
    ["  — ... ## ", 0],
    ["Ação, coração e 42 números", 5],
    ["d'água guarda-chuva l’été", 3],
    ["日本 Ελληνικά", 2],
    ["cafe\u0301 - fim", 2],
  ])("conta %j", (entrada, total) => {
    expect(contarPalavras(entrada)).toBe(total);
  });
});

class NoFalso {
  filhos: NoFalso[] = [];
  style: Record<string, string> = {};
  atributos: Record<string, string> = {};
  ouvintes: ((evento: { preventDefault: () => void }) => void)[] = [];
  constructor(public nome: string) {}
  appendChild(filho: NoFalso) {
    this.filhos.push(filho);
  }
  setAttribute(nome: string, valor: string) {
    this.atributos[nome] = valor;
  }
  addEventListener(_: string, ouvinte: (evento: { preventDefault: () => void }) => void) {
    this.ouvintes.push(ouvinte);
  }
}

describe("montarMarkdown", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("aplica o estilo pelas propriedades, sem o atributo style", () => {
    vi.stubGlobal("document", {
      createElement: (nome: string) => new NoFalso(nome),
      createTextNode: (conteudo: string) => new NoFalso(`#${conteudo}`),
      createDocumentFragment: () => new NoFalso("fragmento"),
    });
    const corpo = '<span style="color:#ff0000;font-family:Georgia;font-size:20px">a</span>';
    const fragmento = montarMarkdown(nos(corpo), { existe: () => true, abrir: vi.fn() }) as unknown as NoFalso;
    const span = fragmento.filhos[0]!.filhos[0]!;
    expect(span.atributos).toEqual({});
    expect(span.style).toEqual({ color: "#ff0000", fontFamily: "Georgia, serif", fontSize: "20px" });
  });

  it("cria os elementos e liga as notas", () => {
    vi.stubGlobal("document", {
      createElement: (nome: string) => new NoFalso(nome),
      createTextNode: (conteudo: string) => new NoFalso(`#${conteudo}`),
      createDocumentFragment: () => new NoFalso("fragmento"),
    });
    const abrir = vi.fn();
    const fragmento = montarMarkdown(nos("[[Existe]] [[Falta]]"), {
      existe: (titulo) => titulo === "Existe",
      abrir,
    }) as unknown as NoFalso;
    const [existe, , falta] = fragmento.filhos[0]!.filhos;
    expect(existe?.atributos).toEqual({ href: "#" });
    expect(falta?.atributos).toEqual({ href: "#", class: "sem-destino", title: "Nota ainda não criada" });
    const preventDefault = vi.fn();
    for (const link of [existe!, falta!]) link.ouvintes[0]!({ preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(2);
    expect(abrir.mock.calls).toEqual([["Existe"], ["Falta"]]);
  });
});

describe("leitura igual ao editor", () => {
  it("mostra inteiro o código que parece link", () => {
    expect(texto(nos("funcs[0](arg)"))).toBe("funcs[0](arg)");
  });

  it("quebra simples aparece como quebra, sem duplicar a forçada", () => {
    expect(nos("um\ndois\\\ntrês  \nquatro<br>\ncinco")[0]).toMatchObject({
      filhos: ["um", { tag: "br" }, "dois", { tag: "br" }, "três", { tag: "br" }, "quatro", { tag: "br" }, "cinco"],
    });
  });
});
