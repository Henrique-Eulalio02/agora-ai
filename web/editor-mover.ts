import {
  Decoration,
  DecorationSet,
  NodeSelection,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  closeHistory,
} from "/vendor/prosemirror.js";
import type { Command, EditorState, Node as No, Transaction } from "/vendor/prosemirror.js";
import { esquema } from "./editor-esquema.ts";
import { destinoDaFaixa, faixaDepoisDeMover, faixaDosBlocos, type Direcao, type Faixa } from "./movimento.ts";

const chave = new PluginKey<Faixa | null>("blocos-marcados");

function niveisDe(documento: No): number[] {
  return documento.children.map((no) => (no.type === esquema.nodes.titulo ? Number(no.attrs["nivel"]) : 0));
}

function posicaoDoBloco(documento: No, indice: number): number {
  return documento.children.slice(0, indice).reduce((total, no) => total + no.nodeSize, 0);
}

export function faixaParaMover(state: EditorState): Faixa {
  const marcada = chave.getState(state);
  if (marcada) return marcada;
  const { $from, $to } = state.selection;
  const primeiro = $from.index(0);
  return faixaDosBlocos(niveisDe(state.doc), primeiro, Math.max(primeiro, $to.indexAfter(0) - 1));
}

function selecaoDeslocada({ selection }: EditorState, documento: No, distancia: number): Selection {
  if (selection instanceof NodeSelection) return NodeSelection.create(documento, selection.from + distancia);
  return TextSelection.create(documento, selection.anchor + distancia, selection.head + distancia);
}

export function moverBlocos(direcao: Direcao): Command {
  return (state, dispatch) => {
    const { doc } = state;
    const faixa = faixaParaMover(state);
    const destino = destinoDaFaixa(niveisDe(doc), faixa, direcao);
    if (destino === undefined) return false;
    if (!dispatch) return true;
    const inicio = posicaoDoBloco(doc, faixa.de);
    const fim = posicaoDoBloco(doc, faixa.ate);
    const tr = state.tr.delete(inicio, fim);
    const novoInicio = tr.mapping.map(posicaoDoBloco(doc, destino));
    tr.insert(novoInicio, doc.slice(inicio, fim).content);
    tr.setSelection(selecaoDeslocada(state, tr.doc, novoInicio - inicio));
    tr.setMeta(chave, faixaDepoisDeMover(faixa, destino));
    dispatch(closeHistory(tr).scrollIntoView());
    return true;
  };
}

export function marcarUltimosBlocos(state: EditorState, quantidade: number): Transaction {
  const faixa = { de: Math.max(0, state.doc.childCount - quantidade), ate: state.doc.childCount };
  const cursor = Selection.near(state.doc.resolve(posicaoDoBloco(state.doc, faixa.de)));
  return state.tr.setSelection(cursor).setMeta(chave, faixa);
}

export function blocosMarcados(): Plugin<Faixa | null> {
  return new Plugin<Faixa | null>({
    key: chave,
    state: {
      init: () => null,
      apply: (tr, marcada) => {
        const nova: Faixa | null | undefined = tr.getMeta(chave);
        if (nova !== undefined) return nova;
        return tr.docChanged || tr.selectionSet ? null : marcada;
      },
    },
    props: {
      decorations: (state) => {
        const marcada = chave.getState(state);
        if (!marcada) return null;
        let posicao = posicaoDoBloco(state.doc, marcada.de);
        const marcas = state.doc.children.slice(marcada.de, marcada.ate).map((no) => {
          const inicio = posicao;
          posicao += no.nodeSize;
          return Decoration.node(inicio, posicao, { class: "bloco-marcado" });
        });
        return DecorationSet.create(state.doc, marcas);
      },
      handleClick: (view) => {
        if (chave.getState(view.state)) view.dispatch(view.state.tr.setMeta(chave, null));
        return false;
      },
    },
  });
}
