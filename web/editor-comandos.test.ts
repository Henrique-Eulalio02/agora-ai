import { EditorState, TextSelection } from "/vendor/prosemirror.js";
import type { Command, Node as No } from "/vendor/prosemirror.js";
import { describe, expect, it } from "vitest";
import {
  abrirBlocoDeCodigo,
  alternarBlocoDeCodigo,
  alternarCitacao,
  alternarLista,
  alternarMarca,
  apagarNoInicio,
  aplicarLigacao,
  celulaVizinha,
  definirEstilo,
  definirMarca,
  enterNaLista,
  enterNaTabela,
  estiloDoBloco,
  limparFormatacao,
  normalizarEndereco,
  removerLigacao,
  sairDoCodigoNaLinhaVazia,
  sairNoFimDoDocumento,
  tipoDeLista,
  valorDaMarca,
} from "./editor-comandos.ts";
import { esquema } from "./editor-esquema.ts";

const { nodes, marks } = esquema;

const p = (texto = "") => nodes.paragrafo.create(null, texto ? esquema.text(texto) : null);
const titulo = (nivel: number, texto: string) => nodes.titulo.create({ nivel }, esquema.text(texto));
const item = (texto: string, tarefa: boolean | null = null) => nodes.item.create({ tarefa }, p(texto));
const lista = (...itens: No[]) => nodes.lista.create(null, itens);
const numerada = (...itens: No[]) => nodes.lista_numerada.create(null, itens);
const doc = (...blocos: No[]) => nodes.doc.create(null, blocos);

function posicaoDe(documento: No, trecho: string): number {
  let achada: number | undefined;
  documento.descendants((no, posicao) => {
    const indice = no.text?.indexOf(trecho) ?? -1;
    if (indice >= 0) achada ??= posicao + indice;
  });
  if (achada === undefined) throw new Error(`Trecho ausente: ${trecho}`);
  return achada;
}

function estado(documento: No, de: string | number, ate?: string | number): EditorState {
  const inicio = typeof de === "number" ? de : posicaoDe(documento, de);
  const fim = ate === undefined ? inicio : typeof ate === "number" ? ate : posicaoDe(documento, ate) + ate.length;
  return EditorState.create({ doc: documento, selection: TextSelection.create(documento, inicio, fim) });
}

function aplicar(state: EditorState, comando: Command): EditorState {
  let novo = state;
  comando(state, (tr) => {
    novo = state.apply(tr);
  });
  novo.doc.check();
  return novo;
}

const forma = (state: EditorState): string => state.doc.toString();

describe("listas", () => {
  it("cria uma lista com os parágrafos selecionados e desfaz ao repetir", () => {
    const criada = aplicar(estado(doc(p("um"), p("dois")), "um", "dois"), alternarLista("topicos"));
    expect(forma(criada)).toBe('doc(lista(item(paragrafo("um")), item(paragrafo("dois"))))');
    expect(tipoDeLista(criada)).toBe("topicos");
    expect(forma(aplicar(criada, alternarLista("topicos")))).toBe('doc(paragrafo("um"), paragrafo("dois"))');
  });

  it("converte só os itens selecionados e mantém o cursor", () => {
    const inicial = estado(doc(lista(item("um"), item("dois"), item("tres"))), "dois");
    const convertida = aplicar(inicial, alternarLista("numerada"));
    expect(forma(convertida)).toBe(
      'doc(lista(item(paragrafo("um"))), lista_numerada(item(paragrafo("dois"))), lista(item(paragrafo("tres"))))',
    );
    expect(convertida.selection.$from.parent.textContent).toBe("dois");
    expect(forma(aplicar(convertida, alternarLista("topicos")))).toBe(forma(inicial));
  });

  it("alterna entre tarefas e numerada", () => {
    const tarefas = aplicar(estado(doc(numerada(item("um"))), "um"), alternarLista("tarefas"));
    expect(tarefas.doc.firstChild?.type).toBe(nodes.lista);
    expect(tipoDeLista(tarefas)).toBe("tarefas");
    expect(tipoDeLista(aplicar(tarefas, alternarLista("numerada")))).toBe("numerada");
  });

  it("transforma um título em item e um item em título", () => {
    const emLista = aplicar(estado(doc(titulo(2, "um")), "um"), alternarLista("tarefas"));
    expect(tipoDeLista(emLista)).toBe("tarefas");
    const emTitulo = aplicar(emLista, definirEstilo(1));
    expect(forma(emTitulo)).toBe('doc(titulo("um"))');
    expect(estiloDoBloco(emTitulo)).toBe(1);
  });

  it("Enter em item vazio sai da lista e a tarefa nova nasce aberta", () => {
    const vazia = estado(doc(lista(item("um"), item(""))), 9);
    expect(forma(aplicar(vazia, enterNaLista))).toBe('doc(lista(item(paragrafo("um"))), paragrafo)');
    const nova = aplicar(estado(doc(lista(item("um", true))), 5), enterNaLista);
    expect(nova.doc.firstChild?.child(0).attrs["tarefa"]).toBe(true);
    expect(nova.doc.firstChild?.child(1).attrs["tarefa"]).toBe(false);
  });
});

describe("blocos", () => {
  it("Backspace no início desfaz lista, título e citação", () => {
    for (const bloco of [lista(item("um")), titulo(1, "um"), nodes.citacao.create(null, p("um"))]) {
      expect(forma(aplicar(estado(doc(bloco), "um"), apagarNoInicio))).toBe('doc(paragrafo("um"))');
    }
  });

  it("alterna citação, inclusive em volta de lista", () => {
    const citada = aplicar(estado(doc(lista(item("um"))), "um"), alternarCitacao);
    expect(forma(citada)).toBe('doc(citacao(lista(item(paragrafo("um")))))');
    expect(forma(aplicar(citada, alternarCitacao))).toBe('doc(lista(item(paragrafo("um"))))');
  });

  it("junta parágrafos em um bloco de código e volta", () => {
    const codigo = aplicar(estado(doc(p("um"), p("dois")), "um", "dois"), alternarBlocoDeCodigo);
    expect(forma(codigo)).toBe('doc(bloco_de_codigo("um\\ndois"))');
    expect(forma(aplicar(codigo, alternarBlocoDeCodigo))).toBe('doc(paragrafo("um", quebra, "dois"))');
  });

  it("abre bloco de código com ``` e sai no terceiro Enter", () => {
    const aberto = aplicar(estado(doc(p("```ts")), 6), abrirBlocoDeCodigo);
    expect(aberto.doc.firstChild?.attrs["linguagem"]).toBe("ts");
    const codigo = nodes.bloco_de_codigo.create(null, esquema.text("a\n\n"));
    const fora = aplicar(estado(doc(codigo), 4), sairDoCodigoNaLinhaVazia);
    expect(forma(fora)).toBe('doc(bloco_de_codigo("a"), paragrafo)');
  });

  it("sai de código e citação no fim do documento", () => {
    for (const bloco of [nodes.bloco_de_codigo.create(null, esquema.text("a")), nodes.citacao.create(null, p("a"))]) {
      const final = estado(doc(bloco), TextSelection.atEnd(doc(bloco)).from);
      expect(aplicar(final, sairNoFimDoDocumento).doc.lastChild?.type).toBe(nodes.paragrafo);
    }
  });

  it("anda pelas células e sai da tabela no fim", () => {
    const celula = (texto: string) => nodes.celula.create(null, esquema.text(texto));
    const tabela = nodes.tabela.create(null, [
      nodes.linha.create(null, [celula("a"), celula("b")]),
      nodes.linha.create(null, [celula("c"), celula("d")]),
    ]);
    const inicial = estado(doc(tabela), "a");
    expect(aplicar(inicial, celulaVizinha(1)).selection.$from.parent.textContent).toBe("b");
    expect(aplicar(inicial, enterNaTabela).selection.$from.parent.textContent).toBe("c");
    const fora = aplicar(estado(doc(tabela), "d"), celulaVizinha(1));
    expect(fora.doc.lastChild?.type).toBe(nodes.paragrafo);
    expect(fora.selection.$from.parent.type).toBe(nodes.paragrafo);
  });
});

describe("marcas", () => {
  it("aplica o negrito a todo o trecho antes de retirar", () => {
    const misto = doc(
      nodes.paragrafo.create(null, [esquema.text("um ", [marks.negrito.create()]), esquema.text("dois")]),
    );
    const todo = aplicar(estado(misto, 1, 8), alternarMarca(marks.negrito));
    expect(valorDaMarca(todo, marks.negrito)).toBeTruthy();
    expect(valorDaMarca(aplicar(todo, alternarMarca(marks.negrito)), marks.negrito)).toBeUndefined();
  });

  it("guarda a cor para o que for digitado e informa seleção mista", () => {
    const vazio = aplicar(estado(doc(p("um")), 3), definirMarca(marks.cor, { valor: "#ff8087" }));
    expect(valorDaMarca(vazio, marks.cor)).toMatchObject({ attrs: { valor: "#ff8087" } });
    const parte = aplicar(estado(doc(p("um dois")), "um", "um"), definirMarca(marks.cor, { valor: "#ff8087" }));
    expect(valorDaMarca(estado(parte.doc, 1, 8), marks.cor)).toBeNull();
    expect(valorDaMarca(aplicar(estado(parte.doc, 1, 3), definirMarca(marks.cor, null)), marks.cor)).toBeUndefined();
  });

  it("limpa marcas e títulos sem apagar o link", () => {
    const marcado = doc(
      nodes.titulo.create({ nivel: 1 }, [
        esquema.text("um", [marks.ligacao.create({ href: "https://a.b" }), marks.negrito.create()]),
      ]),
    );
    const limpo = aplicar(estado(marcado, 1, 3), limparFormatacao);
    expect(forma(limpo)).toBe('doc(paragrafo(ligacao("um")))');
  });
});

describe("links", () => {
  it("completa o protocolo e recusa endereços perigosos", () => {
    expect(normalizarEndereco("exemplo.com")).toBe("https://exemplo.com/");
    expect(normalizarEndereco("localhost:3000")).toBe("https://localhost:3000/");
    expect(normalizarEndereco("ana@exemplo.com")).toBe("mailto:ana@exemplo.com");
    expect(normalizarEndereco("javascript:alert(1)")).toBeUndefined();
    expect(normalizarEndereco("ftp://exemplo.com")).toBeUndefined();
  });

  it("insere o endereço sem seleção, troca e remove o link sob o cursor", () => {
    const inserido = aplicar(estado(doc(p()), 1), aplicarLigacao("exemplo.com"));
    expect(forma(inserido)).toBe('doc(paragrafo(ligacao("exemplo.com")))');
    const trocado = aplicar(estado(inserido.doc, 3), aplicarLigacao("outro.com"));
    expect(trocado.doc.firstChild?.firstChild?.marks[0]?.attrs["href"]).toBe("https://outro.com/");
    expect(forma(aplicar(estado(trocado.doc, 3), removerLigacao))).toBe('doc(paragrafo("exemplo.com"))');
  });
});
