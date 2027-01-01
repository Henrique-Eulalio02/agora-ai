import {
  Fragment,
  Selection,
  TextSelection,
  liftListItem,
  newlineInCode,
  setBlockType,
  sinkListItem,
  splitListItem,
  toggleMark,
} from "/vendor/prosemirror.js";
import type { Command, EditorState, Mark, MarkType, Node as No, Transaction } from "/vendor/prosemirror.js";
import { esquema } from "./editor-esquema.ts";

const { nodes, marks } = esquema;

export type TipoDeLista = "topicos" | "numerada" | "tarefas";

export interface Trecho {
  de: number;
  ate: number;
  href: string;
}

function ehLista(no: No): boolean {
  return no.type === nodes.lista || no.type === nodes.lista_numerada;
}

export function profundidadeDe(state: EditorState, aceita: (no: No) => boolean): number | undefined {
  const { $from } = state.selection;
  for (let profundidade = $from.depth; profundidade > 0; profundidade -= 1) {
    if (aceita($from.node(profundidade))) return profundidade;
  }
  return undefined;
}

export function estaEmBlocoDeCodigo(state: EditorState): boolean {
  return state.selection.$from.parent.type === nodes.bloco_de_codigo;
}

export function estaEmTabela(state: EditorState): boolean {
  return profundidadeDe(state, (no) => no.type === nodes.tabela) !== undefined;
}

export function estaEmCitacao(state: EditorState): boolean {
  return profundidadeDe(state, (no) => no.type === nodes.citacao) !== undefined;
}

export function documentoVazio(documento: No): boolean {
  const primeiro = documento.firstChild;
  return documento.childCount === 1 && primeiro?.type === nodes.paragrafo && primeiro.content.size === 0;
}

export function valorDaMarca(state: EditorState, tipo: MarkType): Mark | undefined | null {
  const { selection } = state;
  if (selection.empty) return tipo.isInSet(state.storedMarks ?? selection.$from.marks());
  const encontradas: (Mark | undefined)[] = [];
  state.doc.nodesBetween(selection.from, selection.to, (no, _posicao, pai) => {
    if (no.isText && pai?.type.allowsMarkType(tipo)) encontradas.push(tipo.isInSet(no.marks));
  });
  const [primeira] = encontradas;
  const uniforme = encontradas.every((marca) =>
    marca === undefined || primeira === undefined ? marca === primeira : marca.eq(primeira),
  );
  return uniforme ? primeira : null;
}

export function marcaAtiva(state: EditorState, tipo: MarkType): boolean {
  return Boolean(valorDaMarca(state, tipo));
}

export function permiteMarca(state: EditorState, tipo: MarkType): boolean {
  return toggleMark(tipo, tipo === marks.ligacao ? { href: "" } : atributosDeExemplo(tipo))(state);
}

function atributosDeExemplo(tipo: MarkType): Record<string, unknown> | null {
  if (tipo === marks.cor) return { valor: "#000000" };
  if (tipo === marks.fonte) return { nome: "Arial" };
  return tipo === marks.tamanho ? { valor: 16 } : null;
}

export function alternarMarca(tipo: MarkType): Command {
  return toggleMark(tipo, null, { removeWhenPresent: false });
}

export function definirMarca(tipo: MarkType, atributos: Record<string, unknown> | null): Command {
  return (state, dispatch) => {
    const { selection } = state;
    const marca = atributos === null ? undefined : tipo.create(atributos);
    const tr = state.tr;
    if (selection.empty) {
      if (marca) tr.addStoredMark(marca);
      else tr.removeStoredMark(tipo);
    } else {
      tr.removeMark(selection.from, selection.to, tipo);
      if (marca) tr.addMark(selection.from, selection.to, marca);
    }
    dispatch?.(tr);
    return true;
  };
}

function encadear(state: EditorState, comandos: readonly Command[]): Transaction {
  const tr = state.tr;
  let atual = state;
  for (const comando of comandos) {
    comando(atual, (parcial) => {
      for (const passo of parcial.steps) tr.step(passo);
      atual = atual.apply(parcial);
    });
  }
  return tr.setSelection(Selection.fromJSON(tr.doc, atual.selection.toJSON()));
}

const sairDasListas: Command = (state, dispatch) => {
  let atual = state;
  const tr = state.tr;
  while (profundidadeDe(atual, ehLista) !== undefined) {
    const antes = atual;
    liftListItem(nodes.item)(atual, (parcial) => {
      for (const passo of parcial.steps) tr.step(passo);
      atual = atual.apply(parcial);
    });
    if (atual === antes) break;
  }
  if (atual === state) return false;
  dispatch?.(tr.setSelection(Selection.fromJSON(tr.doc, atual.selection.toJSON())));
  return true;
};

export function estiloDoBloco(state: EditorState): number | null {
  const niveis = new Set<number | null>();
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (no) => {
    if (!no.isTextblock) return true;
    if (no.type === nodes.paragrafo) niveis.add(0);
    else niveis.add(no.type === nodes.titulo ? (no.attrs["nivel"] as number) : null);
    return false;
  });
  const [primeiro] = niveis;
  return niveis.size === 1 ? (primeiro ?? null) : null;
}

export function definirEstilo(nivel: number): Command {
  return (state, dispatch) => {
    if (estaEmTabela(state)) return false;
    const mudarTipo =
      nivel === 0 ? setBlockType(nodes.paragrafo) : setBlockType(nodes.titulo, { nivel });
    const tr = encadear(state, nivel === 0 ? [mudarTipo] : [sairDasListas, mudarTipo]);
    if (!tr.docChanged) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

export function tipoDeLista(state: EditorState): TipoDeLista | null {
  const profundidade = profundidadeDe(state, (no) => no.type === nodes.item);
  if (profundidade === undefined) return null;
  const { $from } = state.selection;
  if ($from.node(profundidade).attrs["tarefa"] !== null) return "tarefas";
  return $from.node(profundidade - 1).type === nodes.lista_numerada ? "numerada" : "topicos";
}

function itemComoTipo(item: No, tipo: TipoDeLista): No {
  const tarefa = tipo === "tarefas" ? ((item.attrs["tarefa"] as boolean | null) ?? false) : null;
  return nodes.item.create({ tarefa }, item.content);
}

function tipoDoNo(tipo: TipoDeLista) {
  return tipo === "numerada" ? nodes.lista_numerada : nodes.lista;
}

function juntarListas(tr: Transaction, posicao: number): void {
  const $posicao = tr.doc.resolve(posicao);
  const anterior = $posicao.nodeBefore;
  const seguinte = $posicao.nodeAfter;
  if (anterior && seguinte && ehLista(anterior) && anterior.type === seguinte.type) {
    tr.join(posicao);
  }
}

function converterItens(tipo: TipoDeLista): Command {
  return (state, dispatch) => {
    const { $from, $to, anchor, head } = state.selection;
    const faixa = $from.blockRange($to, ehLista);
    if (!faixa) return false;
    const lista = faixa.parent;
    const itens = lista.children;
    const anteriores = itens.slice(0, faixa.startIndex);
    const escolhidos = itens.slice(faixa.startIndex, faixa.endIndex).map((item) => itemComoTipo(item, tipo));
    const posteriores = itens.slice(faixa.endIndex);
    const partes: No[] = [];
    if (anteriores.length > 0) partes.push(lista.copy(Fragment.from(anteriores)));
    partes.push(tipoDoNo(tipo).create(null, escolhidos));
    if (posteriores.length > 0) {
      const atributos =
        lista.type === nodes.lista_numerada
          ? { inicio: (lista.attrs["inicio"] as number) + faixa.endIndex }
          : lista.attrs;
      partes.push(lista.type.create(atributos, posteriores));
    }
    const inicio = $from.before(faixa.depth);
    const tr = state.tr.replaceWith(inicio, inicio + lista.nodeSize, partes);
    const deslocamento = anteriores.length > 0 ? 2 : 0;
    tr.setSelection(TextSelection.create(tr.doc, anchor + deslocamento, head + deslocamento));
    const divisas = partes.reduce<number[]>((lidas, parte) => [...lidas, (lidas.at(-1) ?? inicio) + parte.nodeSize], [
      inicio,
    ]);
    for (const divisa of divisas.reverse()) juntarListas(tr, divisa);
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

function criarLista(tipo: TipoDeLista): Command {
  return (state, dispatch) => {
    const { $from, $to, empty } = state.selection;
    const faixa = $from.blockRange($to);
    if (!faixa) return false;
    const blocos = faixa.parent.children.slice(faixa.startIndex, faixa.endIndex);
    const aceitos = blocos.every(
      (bloco) => bloco.type === nodes.paragrafo || bloco.type === nodes.titulo || ehLista(bloco),
    );
    if (!aceitos) return false;
    const itens = blocos.flatMap((bloco) =>
      ehLista(bloco)
        ? bloco.children.map((item) => itemComoTipo(item, tipo))
        : [nodes.item.create({ tarefa: tipo === "tarefas" ? false : null }, nodes.paragrafo.create(null, bloco.content))],
    );
    const lista = tipoDoNo(tipo).create(null, itens);
    if (!faixa.parent.canReplaceWith(faixa.startIndex, faixa.endIndex, lista.type)) return false;
    const tr = state.tr.replaceWith(faixa.start, faixa.end, lista);
    const inicioDoTexto = faixa.start + 3;
    const selecao = empty
      ? TextSelection.create(tr.doc, inicioDoTexto + $from.parentOffset)
      : TextSelection.between(tr.doc.resolve(inicioDoTexto), tr.doc.resolve(faixa.start + lista.nodeSize - 3));
    tr.setSelection(selecao);
    juntarListas(tr, faixa.start + lista.nodeSize);
    juntarListas(tr, faixa.start);
    if (empty) tr.setStoredMarks(state.storedMarks);
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

export function alternarLista(tipo: TipoDeLista): Command {
  return (state, dispatch, view) => {
    const { $from, $to } = state.selection;
    if (!$from.blockRange($to, ehLista)) return criarLista(tipo)(state, dispatch, view);
    if (tipoDeLista(state) === tipo) return sairDasListas(state, dispatch, view);
    return converterItens(tipo)(state, dispatch, view);
  };
}

export const alternarCitacao: Command = (state, dispatch) => {
  const { $from, $to } = state.selection;
  if (estaEmCitacao(state)) {
    const faixa = $from.blockRange($to, (no) => no.type === nodes.citacao);
    if (!faixa) return false;
    dispatch?.(state.tr.lift(faixa, faixa.depth - 1).scrollIntoView());
    return true;
  }
  const faixa = $from.blockRange($to, (no) => no.type === nodes.doc);
  if (!faixa?.parent.canReplaceWith(faixa.startIndex, faixa.endIndex, nodes.citacao)) return false;
  dispatch?.(state.tr.wrap(faixa, [{ type: nodes.citacao }]).scrollIntoView());
  return true;
};

export const alternarBlocoDeCodigo: Command = (state, dispatch, view) => {
  if (estaEmBlocoDeCodigo(state)) return setBlockType(nodes.paragrafo)(state, dispatch, view);
  const { $from, $to } = state.selection;
  const faixa = $from.blockRange($to);
  if (!faixa) return false;
  const blocos = faixa.parent.children.slice(faixa.startIndex, faixa.endIndex);
  if (!blocos.every((bloco) => bloco.isTextblock)) return false;
  if (!faixa.parent.canReplaceWith(faixa.startIndex, faixa.endIndex, nodes.bloco_de_codigo)) return false;
  const texto = state.doc.textBetween(faixa.start, faixa.end, "\n", "\n");
  const bloco = nodes.bloco_de_codigo.create(null, texto === "" ? null : esquema.text(texto));
  const tr = state.tr.replaceWith(faixa.start, faixa.end, bloco);
  tr.setSelection(TextSelection.create(tr.doc, faixa.start + bloco.nodeSize - 1));
  dispatch?.(tr.scrollIntoView());
  return true;
};

export const limparFormatacao: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  const tr = state.tr;
  if (!empty) {
    for (const tipo of Object.values(marks)) {
      if (tipo !== marks.ligacao) tr.removeMark(from, to, tipo);
    }
  }
  state.doc.nodesBetween(from, to, (no, posicao) => {
    if (no.type === nodes.titulo) tr.setNodeMarkup(posicao, nodes.paragrafo);
  });
  if (empty) tr.setStoredMarks([]);
  dispatch?.(tr);
  return true;
};

export function ligacaoNoCursor(state: EditorState): Trecho | undefined {
  const { $from } = state.selection;
  const vizinhos = [$from.nodeAfter, $from.nodeBefore];
  const marca = vizinhos.map((no) => no && marks.ligacao.isInSet(no.marks)).find(Boolean);
  if (!marca) return undefined;
  let posicao = $from.start();
  let inicio: number | undefined;
  for (const no of $from.parent.children) {
    const fim = posicao + no.nodeSize;
    if (marca.isInSet(no.marks)) inicio ??= posicao;
    else if (inicio !== undefined && posicao >= $from.pos) {
      return { de: inicio, ate: posicao, href: marca.attrs["href"] as string };
    } else inicio = undefined;
    posicao = fim;
  }
  return inicio === undefined ? undefined : { de: inicio, ate: posicao, href: marca.attrs["href"] as string };
}

const PROTOCOLOS_ACEITOS = /^(https?:|mailto:)/i;
const OUTRO_PROTOCOLO = /^([a-z][a-z0-9+.-]*:\/\/|(javascript|data|vbscript|file|tel):)/i;
const EMAIL = /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/;

function comProtocolo(endereco: string): string | undefined {
  if (PROTOCOLOS_ACEITOS.test(endereco)) return endereco;
  if (endereco === "" || /^[#/]/.test(endereco) || OUTRO_PROTOCOLO.test(endereco)) return undefined;
  return EMAIL.test(endereco) ? `mailto:${endereco}` : `https://${endereco}`;
}

export function normalizarEndereco(texto: string): string | undefined {
  const endereco = comProtocolo(texto.trim());
  if (endereco === undefined) return undefined;
  return URL.canParse(endereco) ? new URL(endereco).href : undefined;
}

export function enderecoQueAbre(href: string): boolean {
  return PROTOCOLOS_ACEITOS.test(href);
}

export function aplicarLigacao(endereco: string): Command {
  return (state, dispatch) => {
    const href = normalizarEndereco(endereco);
    if (href === undefined || !permiteMarca(state, marks.ligacao)) return false;
    const marca = marks.ligacao.create({ href });
    const { from, to, empty } = state.selection;
    const alvo = empty ? ligacaoNoCursor(state) : { de: from, ate: to };
    const tr = state.tr;
    if (alvo) tr.removeMark(alvo.de, alvo.ate, marks.ligacao).addMark(alvo.de, alvo.ate, marca);
    else {
      const marcas = marca.addToSet(state.storedMarks ?? state.selection.$from.marks());
      tr.replaceSelectionWith(esquema.text(endereco.trim(), marcas), false);
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

export const removerLigacao: Command = (state, dispatch) => {
  const { from, to, empty } = state.selection;
  const alvo = empty ? ligacaoNoCursor(state) : { de: from, ate: to };
  if (!alvo) return false;
  dispatch?.(state.tr.removeMark(alvo.de, alvo.ate, marks.ligacao));
  return true;
};

export const quebrarLinha: Command = (state, dispatch, view) => {
  if (estaEmBlocoDeCodigo(state)) return newlineInCode(state, dispatch, view);
  dispatch?.(state.tr.replaceSelectionWith(nodes.quebra.create(), true).scrollIntoView());
  return true;
};

function sairDepoisDe(state: EditorState, profundidade: number, tr: Transaction): Transaction {
  const posicao = tr.mapping.map(state.selection.$from.after(profundidade));
  if (!tr.doc.resolve(posicao).nodeAfter) tr.insert(posicao, nodes.paragrafo.create());
  return tr.setSelection(Selection.near(tr.doc.resolve(posicao), 1)).scrollIntoView();
}

function ehBlocoQuePrende(no: No): boolean {
  return no.type === nodes.bloco_de_codigo || no.type === nodes.tabela || no.type === nodes.citacao;
}

export const sairNoFimDoDocumento: Command = (state, dispatch) => {
  const { selection, doc } = state;
  if (!selection.empty || selection.from !== Selection.atEnd(doc).from) return false;
  const { $from } = selection;
  for (let profundidade = 1; profundidade <= $from.depth; profundidade += 1) {
    if (!ehBlocoQuePrende($from.node(profundidade))) continue;
    dispatch?.(sairDepoisDe(state, profundidade, state.tr));
    return true;
  }
  return false;
};

export const sairDoCodigoNaLinhaVazia: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const bloco = $from.parent;
  if (!empty || !estaEmBlocoDeCodigo(state)) return false;
  if ($from.parentOffset !== bloco.content.size || !bloco.textContent.endsWith("\n\n")) return false;
  dispatch?.(sairDepoisDe(state, $from.depth, state.tr.delete($from.pos - 2, $from.pos)));
  return true;
};

export const abrirBlocoDeCodigo: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type !== nodes.paragrafo || $from.parentOffset !== $from.parent.content.size) return false;
  const linguagem = /^```([\w+-]*)$/.exec($from.parent.textContent)?.[1];
  if (linguagem === undefined) return false;
  const indice = $from.index(-1);
  if (!$from.node(-1).canReplaceWith(indice, indice + 1, nodes.bloco_de_codigo)) return false;
  const tr = state.tr.delete($from.start(), $from.pos);
  tr.setBlockType($from.start(), $from.start(), nodes.bloco_de_codigo, { linguagem });
  dispatch?.(tr.scrollIntoView());
  return true;
};

export const enterNaLista: Command = (state, dispatch, view) => {
  const profundidade = profundidadeDe(state, (no) => no.type === nodes.item);
  if (profundidade === undefined) return false;
  const { $from, empty } = state.selection;
  const item = $from.node(profundidade);
  const itemVazio = empty && item.childCount === 1 && $from.parent.content.size === 0;
  const ehTarefa = item.attrs["tarefa"] !== null;
  const noInicio = $from.parentOffset === 0 && $from.parent.content.size > 0;
  const dividir = splitListItem(nodes.item, ehTarefa && !noInicio ? { tarefa: false } : undefined);
  const dividiu = dividir(
    state,
    dispatch &&
      ((tr) => {
        if (ehTarefa && noInicio) tr.setNodeMarkup($from.before(profundidade), undefined, { tarefa: false });
        dispatch(tr);
      }),
  );
  return dividiu || (itemVazio && liftListItem(nodes.item)(state, dispatch, view));
};

export const apagarNoInicio: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 0) return false;
  const item = profundidadeDe(state, (no) => no.type === nodes.item);
  if (item !== undefined && $from.index(item) === 0) return liftListItem(nodes.item)(state, dispatch, view);
  const ehTitulo = $from.parent.type === nodes.titulo;
  const codigoVazio = estaEmBlocoDeCodigo(state) && $from.parent.content.size === 0;
  if (ehTitulo || codigoVazio) return setBlockType(nodes.paragrafo)(state, dispatch, view);
  const citacao = profundidadeDe(state, (no) => no.type === nodes.citacao);
  if (citacao !== undefined && $from.index(citacao) === 0 && $from.depth === citacao + 1) {
    return alternarCitacao(state, dispatch, view);
  }
  return false;
};

interface Celula {
  posicao: number;
  linha: number;
  coluna: number;
  no: No;
}

function celulasDaTabela(state: EditorState): { celulas: Celula[]; atual: number; profundidade: number } | undefined {
  const profundidade = profundidadeDe(state, (no) => no.type === nodes.tabela);
  if (profundidade === undefined) return undefined;
  const { $from } = state.selection;
  const inicio = $from.start(profundidade);
  const celulas: Celula[] = [];
  $from.node(profundidade).forEach((linha, deslocamentoDaLinha, indiceDaLinha) => {
    linha.forEach((no, deslocamento, coluna) => {
      celulas.push({ posicao: inicio + deslocamentoDaLinha + 1 + deslocamento, linha: indiceDaLinha, coluna, no });
    });
  });
  const atual = celulas.findIndex(({ posicao, no }) => $from.pos > posicao && $from.pos < posicao + no.nodeSize);
  return { celulas, atual, profundidade };
}

function irParaCelula(state: EditorState, celula: Celula): Transaction {
  const fim = celula.posicao + celula.no.nodeSize - 1;
  return state.tr.setSelection(TextSelection.create(state.doc, fim)).scrollIntoView();
}

export function celulaVizinha(passo: 1 | -1): Command {
  return (state, dispatch) => {
    const tabela = celulasDaTabela(state);
    if (!tabela) return false;
    const destino = tabela.celulas[tabela.atual + passo];
    if (destino) dispatch?.(irParaCelula(state, destino));
    else if (passo === 1) dispatch?.(sairDepoisDe(state, tabela.profundidade, state.tr));
    else return false;
    return true;
  };
}

export const enterNaTabela: Command = (state, dispatch) => {
  const tabela = celulasDaTabela(state);
  if (!tabela) return false;
  const atual = tabela.celulas[tabela.atual];
  const abaixo = tabela.celulas.find(
    (celula) => atual && celula.linha === atual.linha + 1 && celula.coluna === atual.coluna,
  );
  dispatch?.(abaixo ? irParaCelula(state, abaixo) : sairDepoisDe(state, tabela.profundidade, state.tr));
  return true;
};

export const recuar: Command = (state, dispatch, view) => {
  if (profundidadeDe(state, (no) => no.type === nodes.item) !== undefined) {
    sinkListItem(nodes.item)(state, dispatch, view);
    return true;
  }
  return celulaVizinha(1)(state, dispatch, view);
};

export const voltarRecuo: Command = (state, dispatch, view) => {
  if (profundidadeDe(state, (no) => no.type === nodes.item) !== undefined) {
    liftListItem(nodes.item)(state, dispatch, view);
    return true;
  }
  return celulaVizinha(-1)(state, dispatch, view);
};
