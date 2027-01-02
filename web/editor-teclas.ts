import {
  InputRule,
  baseKeymap,
  chainCommands,
  inputRules,
  keymap,
  redo,
  textblockTypeInputRule,
  undo,
  undoInputRule,
  wrappingInputRule,
} from "/vendor/prosemirror.js";
import type { Command, EditorState, MarkType, Plugin, Transaction } from "/vendor/prosemirror.js";
import {
  abrirBlocoDeCodigo,
  alternarLista,
  alternarMarca,
  apagarNoInicio,
  definirEstilo,
  enterNaLista,
  enterNaTabela,
  profundidadeDe,
  quebrarLinha,
  recuar,
  sairDoCodigoNaLinhaVazia,
  sairNoFimDoDocumento,
  voltarRecuo,
} from "./editor-comandos.ts";
import { esquema } from "./editor-esquema.ts";
import { moverBlocos } from "./editor-mover.ts";

const { nodes, marks } = esquema;

function dentroDeLigacaoDeNota(state: EditorState, posicao: number): boolean {
  const $posicao = state.doc.resolve(posicao);
  const antes = $posicao.parent.textBetween(0, $posicao.parentOffset, undefined, " ");
  return antes.lastIndexOf("[[") > antes.lastIndexOf("]]");
}

function regraDeMarca(padrao: RegExp, tipo: MarkType): InputRule {
  return new InputRule(
    padrao,
    (state, achado, inicio, fim) => {
      const [inteiro, conteudo] = achado;
      if (conteudo === undefined || dentroDeLigacaoDeNota(state, inicio)) return null;
      if (!state.doc.resolve(inicio).parent.type.allowsMarkType(tipo)) return null;
      const abertura = inteiro.indexOf(conteudo);
      const digitado = inteiro.length - (fim - inicio);
      const fechamento = inteiro.length - abertura - conteudo.length;
      const tr = state.tr;
      if (digitado < fechamento) tr.delete(fim - (fechamento - digitado), fim);
      tr.delete(inicio, inicio + abertura);
      const final = inicio + conteudo.length;
      return tr.addMark(inicio, final, tipo.create()).removeStoredMark(tipo);
    },
    { inCodeMark: false },
  );
}

function regraDeTarefa(): InputRule {
  return new InputRule(/^\[([ xX]?)\]\s$/, (state, achado, inicio, fim): Transaction | null => {
    const tarefa = achado[1]?.toLowerCase() === "x";
    const tr = state.tr.delete(inicio, fim);
    const limpo = state.apply(tr);
    const item = profundidadeDe(limpo, (no) => no.type === nodes.item);
    if (item === undefined) {
      let criada = false;
      alternarLista("tarefas")(limpo, (parcial) => {
        for (const passo of parcial.steps) tr.step(passo);
        criada = true;
      });
      if (!criada) return null;
    }
    const $cursor = tr.doc.resolve(inicio + (item === undefined ? 2 : 0));
    for (let profundidade = $cursor.depth; profundidade > 0; profundidade -= 1) {
      if ($cursor.node(profundidade).type !== nodes.item) continue;
      return tr.setNodeMarkup($cursor.before(profundidade), undefined, { tarefa });
    }
    return null;
  });
}

function regraDeSeparador(): InputRule {
  return new InputRule(/^---$/, (state, _achado, inicio) => {
    const $inicio = state.doc.resolve(inicio);
    if ($inicio.parent.type !== nodes.paragrafo || $inicio.parent.content.size !== $inicio.parentOffset + 2) return null;
    const indice = $inicio.index(-1);
    if (!$inicio.node(-1).canReplaceWith(indice, indice + 1, nodes.regra)) return null;
    const antes = $inicio.before();
    return state.tr.replaceWith(antes, $inicio.after(), [nodes.regra.create(), nodes.paragrafo.create()]).scrollIntoView();
  });
}

export function regrasDeDigitacao(): Plugin {
  return inputRules({
    rules: [
      textblockTypeInputRule(/^(#{1,6})\s$/, nodes.titulo, (achado) => ({ nivel: achado[1]?.length })),
      wrappingInputRule(/^\s*>\s$/, nodes.citacao),
      wrappingInputRule(/^\s*[-*]\s$/, nodes.lista),
      wrappingInputRule(
        /^(\d{1,9})\.\s$/,
        nodes.lista_numerada,
        (achado) => ({ inicio: Number(achado[1]) }),
        (achado, lista) => lista.childCount + (lista.attrs["inicio"] as number) === Number(achado[1]),
      ),
      regraDeTarefa(),
      textblockTypeInputRule(/^```([\w+-]*)\s$/, nodes.bloco_de_codigo, (achado) => ({ linguagem: achado[1] })),
      regraDeSeparador(),
      regraDeMarca(/(?<![\p{L}\p{N}*])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/u, marks.negrito),
      regraDeMarca(/(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*$/, marks.italico),
      regraDeMarca(/(?<!`)`([^`]+)`$/, marks.codigo),
      regraDeMarca(/(?<![\p{L}\p{N}~])~~([^~\s](?:[^~]*[^~\s])?)~~$/u, marks.riscado),
      regraDeMarca(/(?<![\p{L}\p{N}=])==([^=\s](?:[^=]*[^=\s])?)==$/u, marks.realce),
    ],
  });
}

function consumir(comando: Command): Command {
  return (state, dispatch, view) => {
    comando(state, dispatch, view);
    return true;
  };
}

function comBase(tecla: string, ...comandos: Command[]): Command {
  const padrao = baseKeymap[tecla];
  return chainCommands(...comandos, ...(padrao ? [padrao] : []));
}

export function atalhosDoEditor(abrirLigacao: () => void): Plugin[] {
  const { "Mod-Enter": _salvar, ...base } = baseKeymap;
  return [
    keymap({
      "Mod-b": consumir(alternarMarca(marks.negrito)),
      "Mod-i": consumir(alternarMarca(marks.italico)),
      "Mod-u": consumir(alternarMarca(marks.sublinhado)),
      "Mod-Shift-x": consumir(alternarMarca(marks.riscado)),
      "Mod-Shift-h": consumir(alternarMarca(marks.realce)),
      "Mod-k": () => {
        abrirLigacao();
        return true;
      },
      "Mod-Alt-0": consumir(definirEstilo(0)),
      "Mod-Alt-1": consumir(definirEstilo(1)),
      "Mod-Alt-2": consumir(definirEstilo(2)),
      "Mod-Alt-3": consumir(definirEstilo(3)),
      "Mod-Shift-7": consumir(alternarLista("numerada")),
      "Mod-Shift-8": consumir(alternarLista("topicos")),
      "Mod-Shift-9": consumir(alternarLista("tarefas")),
      "Alt-Shift-ArrowUp": consumir(moverBlocos("subir")),
      "Alt-Shift-ArrowDown": consumir(moverBlocos("descer")),
      "Mod-z": consumir(undo),
      "Mod-Shift-z": consumir(redo),
      "Mod-y": consumir(redo),
      Enter: comBase("Enter", abrirBlocoDeCodigo, enterNaTabela, sairDoCodigoNaLinhaVazia, enterNaLista),
      "Shift-Enter": quebrarLinha,
      Backspace: comBase("Backspace", undoInputRule, apagarNoInicio),
      Tab: recuar,
      "Shift-Tab": voltarRecuo,
      ArrowDown: sairNoFimDoDocumento,
      ArrowRight: sairNoFimDoDocumento,
    }),
    keymap(base),
  ];
}
