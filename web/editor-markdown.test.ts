import { describe, expect, it } from "vitest";
import type { Mark, Node as No } from "/vendor/prosemirror.js";
import { esquema } from "./editor-esquema.ts";
import { documentoParaMarkdown, markdownParaDocumento } from "./editor-markdown.ts";
import { interpretarMarkdown, textoVisivel } from "./markdown.ts";

const doc = (...blocos: No[]) => esquema.node("doc", null, blocos);
const p = (...partes: (No | string)[]) =>
  esquema.node(
    "paragrafo",
    null,
    partes.map((parte) => (typeof parte === "string" ? esquema.text(parte) : parte)),
  );
const t = (texto: string, ...marcas: Mark[]) => esquema.text(texto, marcas);
const m = (nome: string, atributos?: Record<string, unknown>) => esquema.mark(nome, atributos);
const br = () => esquema.node("quebra");
const titulo = (nivel: number, ...partes: No[]) => esquema.node("titulo", { nivel }, partes);
const item = (tarefa: boolean | null, ...blocos: No[]) => esquema.node("item", { tarefa }, blocos);
const lista = (...itens: No[]) => esquema.node("lista", null, itens);
const numerada = (inicio: number, ...itens: No[]) => esquema.node("lista_numerada", { inicio }, itens);
const codigo = (texto: string, linguagem = "") =>
  esquema.node("bloco_de_codigo", { linguagem }, texto ? [esquema.text(texto)] : []);
const citacao = (...blocos: No[]) => esquema.node("citacao", null, blocos);
const celula = (partes: No[], cabecalho = false, alinhamento: string | null = null) =>
  esquema.node("celula", { cabecalho, alinhamento }, partes);
const linha = (...celulas: No[]) => esquema.node("linha", null, celulas);
const tabela = (...linhas: No[]) => esquema.node("tabela", null, linhas);

function esperarIdaEVolta(documento: No): string {
  documento.check();
  const markdown = documentoParaMarkdown(documento);
  const relido = markdownParaDocumento(markdown);
  expect(relido.toJSON(), markdown).toEqual(documento.toJSON());
  return markdown;
}

const ARMADILHAS = [
  "*a*",
  "_a_",
  "a_b_c",
  "**",
  "# a",
  "###### a",
  "1. a",
  "1999) a",
  "- a",
  "+ a",
  "* a",
  "> a",
  "---",
  "===",
  "```",
  "~~~",
  "`a`",
  "<b>a</b>",
  "<u>",
  "</span>",
  '<span style="color:#ff0000">a</span>',
  "<!-- a -->",
  "<script>alert(1)</script>",
  "&amp;",
  "&copy;",
  "&#233;",
  "==a==",
  "a == b",
  "a==b",
  "~~a~~",
  "~a~",
  "a+b",
  "a|b",
  "| a |",
  "[a](http://a.com)",
  "[a](/relativo)",
  "[a]: http://a.com",
  "[^1]",
  "[ ] a",
  "[x] a",
  "![a](http://a.com/i.png)",
  "http://a.com",
  "https://a.com/a_b_c?d=1&e=2",
  "veja http://a.com/x.",
  "www.a.com",
  "a@b.com",
  "<http://a.com>",
  "[[Título]]",
  "[[Título|texto]]",
  "[[a_b*c]]",
  "\\",
  "\\*",
  "a\\",
  "a #",
  "#",
  "#tag",
  "!",
  "-",
  "1.",
  "a\u00a0b",
  "\u00a0a\u00a0",
  "a  b",
  "a\tb",
];

describe("ida e volta", () => {
  it.each(ARMADILHAS)("preserva %j em todos os lugares", (texto) => {
    const frase = () => t(texto);
    esperarIdaEVolta(doc(p(frase())));
    esperarIdaEVolta(doc(p("antes ", texto, " depois")));
    esperarIdaEVolta(doc(p(br(), frase(), br(), frase(), br())));
    esperarIdaEVolta(doc(titulo(2, frase())));
    esperarIdaEVolta(doc(lista(item(null, p(frase()), p(frase())), item(true, p(frase())))));
    esperarIdaEVolta(doc(citacao(p(frase()))));
    esperarIdaEVolta(doc(tabela(linha(celula([frase()], true)), linha(celula([frase()])))));
    esperarIdaEVolta(doc(p(t(texto, m("negrito")), "x")));
    esperarIdaEVolta(doc(p(t(texto, m("codigo")))));
    esperarIdaEVolta(doc(codigo(texto)));
  });

  it("não escapa texto comum, ligações nem endereços", () => {
    const texto = "Ver [[Minha nota|aqui]] em http://a.com/a_b, item 2. de a == b e c_d.";
    expect(esperarIdaEVolta(doc(p(texto)))).toBe(texto);
  });

  it("usa a marcação do markdown quando ela funciona", () => {
    const documento = doc(
      p(t("a", m("negrito")), " ", t("b", m("italico")), " ", t("c", m("riscado")), " ", t("d", m("realce"))),
      p(t("e", m("sublinhado")), " ", t("f", m("cor", { valor: "#ff8087" }), m("tamanho", { valor: 20 }))),
    );
    expect(esperarIdaEVolta(documento)).toBe(
      '**a** *b* ~~c~~ ==d==\n\n<u>e</u> <span style="color:#ff8087;font-size:20px">f</span>',
    );
  });

  it.each([
    ["negrito", "foo:", "<strong>foo:</strong>bar"],
    ["italico", "foo ", "<em>foo </em>bar"],
    ["riscado", "(a)", "<del>(a)</del>bar"],
    ["realce", "a", "<mark>a</mark>bar"],
  ])("usa a tag quando o delimitador de %s não funciona", (marca, texto, markdown) => {
    expect(esperarIdaEVolta(doc(p(t(texto, m(marca)), "bar")))).toBe(markdown);
  });

  it("combina estilos em título, lista e tabela", () => {
    const tudo = ["negrito", "italico", "riscado", "realce", "sublinhado"].map((nome) => m(nome));
    const estilos = [m("fonte", { nome: "Times New Roman" }), m("ligacao", { href: "https://a.com/x(1)" })];
    const rico = () => [t("um ", ...tudo), t("dois", ...tudo, ...estilos), t(" três", m("italico")), t("x", m("codigo"))];
    esperarIdaEVolta(
      doc(titulo(1, ...rico()), lista(item(null, p(...rico()))), tabela(linha(celula(rico(), true)))),
    );
  });

  it("mantém código com outros estilos", () => {
    const documento = doc(
      p(t("use ", m("negrito")), t("npm", m("negrito"), m("codigo")), t(" já", m("negrito"))),
      p(t("npm", m("codigo"), m("ligacao", { href: "https://npmjs.com/" }))),
    );
    expect(esperarIdaEVolta(documento)).toBe("**use `npm` já**\n\n[`npm`](https://npmjs.com/)");
  });

  it("mantém o texto quando o markdown não comporta a formatação", () => {
    const ligacao = m("ligacao", { href: "http://a.com/" });
    const documento = doc(p(t("a`b", m("codigo"), ligacao), t(" c", m("negrito"))));
    const relido = markdownParaDocumento(documentoParaMarkdown(documento));
    expect(relido.textContent).toBe("a`b c");
  });

  it("mantém listas aninhadas, vizinhas, numeradas e tarefas", () => {
    esperarIdaEVolta(
      doc(
        lista(item(null, p("a"), lista(item(false, p("b"), numerada(4, item(null, p("c")))))), item(true, p())),
        lista(item(null, p("d"))),
        lista(item(null, p())),
        numerada(1, item(null, p("e"))),
        numerada(7, item(null, p("f"), codigo("g\n\nh", "sh"), citacao(p("i")))),
        lista(item(null, p(), lista(item(null, p("j")))), item(null, p(), codigo("k"))),
      ),
    );
  });

  it("não junta listas separadas por parágrafo vazio", () => {
    const tres = () => [lista(item(null, p("a"))), p(), lista(item(null, p("b"))), p(), lista(item(null, p("c")))];
    const relido = markdownParaDocumento(documentoParaMarkdown(doc(...tres())));
    expect(relido.toJSON()).toEqual(doc(...tres().filter((no) => no.type.name === "lista")).toJSON());
  });

  it.each(["", "a", "a\n", "a\n\n", "\n\na", "```\n````\n~~~", "  a\n\tb  "])("mantém o código %j", (conteudo) => {
    esperarIdaEVolta(doc(codigo(conteudo)));
    esperarIdaEVolta(doc(lista(item(null, p("x"), codigo(conteudo))), citacao(codigo(conteudo))));
  });

  it.each(["ts", "c++", "ts título", "a`b", "a\\*b", "&amp;"])("mantém a linguagem %j", (linguagem) => {
    esperarIdaEVolta(doc(codigo("x", linguagem)));
  });

  it("mantém tabela com alinhamento e quebra na célula", () => {
    const documento = doc(
      tabela(
        linha(celula([t("a")], true, "left"), celula([], true, "center"), celula([t("c|d")], true, "right")),
        linha(celula([t("e"), br(), t("f")], false, "left"), celula([], false, "center"), celula([], false, "right")),
      ),
    );
    expect(esperarIdaEVolta(documento)).toBe("| a |  | c\\|d |\n| :-- | :-: | --: |\n| e<br>f |  |  |");
  });

  it("ignora só o que o markdown não representa", () => {
    const documento = doc(p(), p("  a  "), p("   "), p());
    expect(documentoParaMarkdown(documento)).toBe("a");
  });

  it("não perde o que a tela de leitura esconde", () => {
    const corpo = "![i](http://a.com/i.png) [r](/rel) [[x|x]]";
    expect(documentoParaMarkdown(markdownParaDocumento(corpo))).toBe(corpo);
    const comDefinicao = markdownParaDocumento("[ref]: http://a.com");
    expect(comDefinicao.textContent).toBe("[ref]: http://a.com");
    esperarIdaEVolta(comDefinicao);
  });

  it("mostra o HTML em bloco não permitido como o mesmo texto", () => {
    const corpo = '<div onclick="x">\n  a\n</div>';
    expect(markdownParaDocumento(corpo).textContent).toBe(corpo);
    esperarIdaEVolta(markdownParaDocumento(corpo));
  });

  it("trata quebra simples como quebra de linha", () => {
    expect(markdownParaDocumento("a\nb").toJSON()).toEqual(doc(p("a", br(), "b")).toJSON());
  });
});

const ALFABETO = [
  ..."aabcde é1.2) ",
  ..."*_`~=#>-+|[]()<>\\&!:;\"'/$%^{}@,",
  " ",
  " ",
  "**",
  "==",
  "~~",
  "[[",
  "]]",
  "<u>",
  "</u>",
  "<br>",
  "&lt;",
  "http://a.co",
  "www.",
  "\u00a0",
  "```",
];

function criarSorteio(semente: number) {
  let estado = semente;
  const proximo = () => {
    estado = (Math.imul(estado, 1664525) + 1013904223) >>> 0;
    return estado / 2 ** 32;
  };
  const inteiro = (ate: number) => Math.floor(proximo() * ate);
  const um = <T>(opcoes: T[]): T => opcoes[inteiro(opcoes.length)]!;
  const varios = <T>(minimo: number, maximo: number, criar: () => T) =>
    Array.from({ length: minimo + inteiro(maximo - minimo + 1) }, criar);
  return { proximo, inteiro, um, varios };
}

function criarGerador(semente: number) {
  const { proximo, inteiro, um, varios } = criarSorteio(semente);
  const frase = () => varios(1, 8, () => um(ALFABETO)).join("");
  const marcas = (): Mark[] => {
    if (proximo() < 0.55) return [];
    const sorteadas = [
      m("negrito"),
      m("italico"),
      m("riscado"),
      m("realce"),
      m("sublinhado"),
      m("cor", { valor: um(["#ff8087", "#79b8ff"]) }),
      m("fonte", { nome: um(["Arial", "Courier New"]) }),
      m("tamanho", { valor: um([12, 30]) }),
      m("ligacao", { href: um(["http://a.com/", "https://b.com/c_d?e=1&f=(2)", "mailto:a@b.com"]) }),
      m("codigo"),
    ].filter(() => proximo() < 0.18);
    return sorteadas.reduce<readonly Mark[]>((conjunto, marca) => marca.addToSet(conjunto), []) as Mark[];
  };
  const trecho = () => {
    const texto = frase();
    const sorteadas = marcas();
    const semLugarNoMarkdown =
      texto.includes("\\|") || (/[`[\]]|^\s+$/.test(texto) && sorteadas.some((marca) => marca.type.name === "ligacao"));
    return esquema.text(texto, sorteadas.filter((marca) => !semLugarNoMarkdown || marca.type.name !== "codigo"));
  };
  const emLinha = () => varios(0, 5, () => (proximo() < 0.12 ? br() : trecho()));
  const paragrafo = () => esquema.node("paragrafo", null, emLinha());
  const blocoDeLista = (nivel: number) => {
    const itens = varios(1, 3, () =>
      item(um([null, null, true, false]), paragrafo(), ...(nivel < 2 ? varios(0, 1, () => bloco(nivel + 1)) : [])),
    );
    return proximo() < 0.5 ? lista(...itens) : numerada(um([1, 1, 0, 3, 12]), ...itens);
  };
  const blocoDeTabela = () => {
    const alinhamentos = varios(1, 3, () => um([null, "left", "center", "right"]));
    const fazerLinha = (cabecalho: boolean) =>
      linha(...alinhamentos.map((alinhamento) => celula(emLinha(), cabecalho, alinhamento)));
    return tabela(fazerLinha(true), ...varios(0, 2, () => fazerLinha(false)));
  };
  const bloco = (nivel: number): No => {
    const escolha = inteiro(nivel < 2 ? 12 : 8);
    if (escolha === 0) return titulo(1 + inteiro(6), ...emLinha());
    if (escolha === 1) return codigo(varios(0, 4, () => (proximo() < 0.3 ? "\n" : frase())).join(""), um(["", "ts"]));
    if (escolha === 2) return esquema.node("regra");
    if (escolha === 3) return blocoDeTabela();
    if (escolha < 8) return paragrafo();
    if (escolha === 8) return citacao(...varios(1, 2, () => bloco(nivel + 1)));
    return blocoDeLista(nivel);
  };
  return () => doc(...varios(1, 4, () => bloco(0)));
}

function normalizar(no: No): No | undefined {
  if (no.type.name === "bloco_de_codigo" || no.isText) return no;
  if (no.isTextblock) return aparar(no);
  const filhos: No[] = [];
  no.forEach((filho) => {
    const normalizado = normalizar(filho);
    if (normalizado) filhos.push(normalizado);
  });
  const tarefaSemTexto = no.type.name === "item" && no.attrs["tarefa"] !== null && !aparar(no.firstChild!);
  if (no.type.name === "item" && (tarefaSemTexto || filhos[0]?.type.name !== "paragrafo")) filhos.unshift(p());
  if (no.type.name === "citacao" && filhos.length === 0) filhos.push(p());
  if (no.type.name === "doc" && filhos.length === 0) filhos.push(p());
  return no.type.create(no.attrs, filhos);
}

function aparar(no: No): No | undefined {
  const partes: No[] = [];
  no.forEach((parte) => partes.push(parte.type.name === "quebra" ? parte.mark(semCodigo(parte)) : parte));
  for (const [posicao, espacos] of [
    [0, /^ +/],
    [-1, / +$/],
  ] as const) {
    for (let parte = partes.at(posicao); parte?.isText; parte = partes.at(posicao)) {
      const texto = parte.text!.replace(espacos, "");
      if (texto === parte.text) break;
      const indice = posicao === 0 ? 0 : partes.length - 1;
      if (texto) partes[indice] = esquema.text(texto, parte.marks);
      else partes.splice(indice, 1);
    }
  }
  const vazioDescartavel = partes.length === 0 && no.type.name === "paragrafo";
  return vazioDescartavel ? undefined : no.type.create(no.attrs, partes);
}

const semCodigo = (no: No) => no.marks.filter((marca) => marca.type.name !== "codigo");

describe("documentos aleatórios", () => {
  it("voltam iguais", () => {
    for (let semente = 1; semente <= 600; semente++) {
      const documento = criarGerador(semente)();
      const markdown = documentoParaMarkdown(documento);
      const relido = markdownParaDocumento(markdown);
      expect(relido.toJSON(), `semente ${semente}\n${markdown}`).toEqual(normalizar(documento)!.toJSON());
    }
  }, 30_000);
});

describe("textoVisivel", () => {
  it("tira a marcação e separa os blocos", () => {
    const corpo = '# A\n\n**b** ==c== <span style="color:#ff0000">d</span> [[e|f]]\n\n- g\n- h\n\n|i|j|\n|-|-|\n|k<br>l|m|';
    expect(textoVisivel(corpo)).toBe("A\nb c d f\ng\nh\ni j\nk\nl m");
  });

  it("não muda a leitura de texto comum", () => {
    expect(interpretarMarkdown("a == b").nos).toEqual([{ tag: "p", atributos: {}, filhos: ["a == b"] }]);
  });
});
