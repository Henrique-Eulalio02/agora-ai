import { EditorState, EditorView, closeHistory, history } from "/vendor/prosemirror.js";
import { criarBarra } from "./editor-barra.ts";
import { deveColarComoTexto, fatiaDoTextoColado, prepararHtml } from "./editor-colagem.ts";
import {
  documentoVazio,
  enderecoQueAbre,
  estaEmBlocoDeCodigo,
  normalizarEndereco,
  permiteMarca,
} from "./editor-comandos.ts";
import { esquema } from "./editor-esquema.ts";
import { prepararFatia } from "./editor-fatia.ts";
import { documentoParaMarkdown, markdownParaDocumento } from "./editor-markdown.ts";
import { blocosMarcados, marcarUltimosBlocos, moverBlocos } from "./editor-mover.ts";
import { atalhosDoEditor, regrasDeDigitacao } from "./editor-teclas.ts";
import { criar } from "./dom.ts";
import { moverNoTexto, type Direcao } from "./movimento.ts";
import type { CriarEditorDeTexto } from "./tipos.ts";

const DICA = "Comece a escrever, ou cole um texto formatado.";
const ENDERECO_COLADO = /^(https?:\/\/|mailto:)\S+$/i;
const FOLGA_DA_ROLAGEM_PX = 24;
const PRENDEM_O_FIM = [esquema.nodes.bloco_de_codigo, esquema.nodes.tabela, esquema.nodes.citacao, esquema.nodes.regra];

function htmlParaColar(html: string): string {
  const pagina = new DOMParser().parseFromString(prepararHtml(html), "text/html");
  for (const elemento of pagina.body.querySelectorAll("[style]")) elemento.removeAttribute("style");
  return pagina.body.innerHTML;
}

function estaEmCelula(view: EditorView): boolean {
  return view.state.selection.$from.parent.type === esquema.nodes.celula;
}

function temConteudoUtil(html: string): boolean {
  const { body } = new DOMParser().parseFromString(prepararHtml(html), "text/html");
  return body.textContent.trim() !== "" || body.querySelector("hr, table, li, pre") !== null;
}

function colar(view: EditorView, evento: ClipboardEvent, literal: boolean): boolean {
  const dados = evento.clipboardData;
  if (!dados) return false;
  const texto = dados.getData("text/plain");
  const html = dados.getData("text/html");
  const { state } = view;
  const semTexto = texto.trim() === "";
  if (semTexto && (estaEmBlocoDeCodigo(state) || !temConteudoUtil(html))) return texto === "";
  if (estaEmBlocoDeCodigo(state)) {
    view.dispatch(state.tr.insertText(texto.replaceAll("\r\n", "\n")).scrollIntoView());
    return true;
  }
  if (literal) return false;
  const colado = texto.trim();
  const endereco = ENDERECO_COLADO.test(colado) ? normalizarEndereco(colado) : undefined;
  const { from, to, empty, $from, $to } = state.selection;
  if (!empty && $from.sameParent($to) && endereco !== undefined && permiteMarca(state, esquema.marks.ligacao)) {
    view.dispatch(state.tr.addMark(from, to, esquema.marks.ligacao.create({ href: endereco })));
    return true;
  }
  if (!deveColarComoTexto(html, texto, dados.types)) return false;
  const fatia = fatiaDoTextoColado({ html, texto, dadosDoEditor: dados.getData("vscode-editor-data") });
  view.dispatch(state.tr.replaceSelection(prepararFatia(fatia, estaEmCelula(view))).scrollIntoView());
  return true;
}

function abrirAbaixoDoFim(view: EditorView, evento: MouseEvent): void {
  if (evento.target !== view.dom || !view.editable) return;
  const ultimo = view.state.doc.lastChild;
  const caixa = view.dom.lastElementChild?.getBoundingClientRect();
  if (!ultimo || !caixa || evento.clientY <= caixa.bottom || !PRENDEM_O_FIM.includes(ultimo.type)) return;
  view.dispatch(view.state.tr.insert(view.state.doc.content.size, esquema.nodes.paragrafo.create()));
}

function marcarTarefa(view: EditorView, evento: MouseEvent): boolean {
  const alvo = evento.target;
  if (!(alvo instanceof HTMLLIElement) || !alvo.classList.contains("tarefa") || evento.button !== 0) return false;
  if (evento.clientX >= alvo.getBoundingClientRect().left) return false;
  evento.preventDefault();
  if (!view.editable) return true;
  const posicao = view.posAtDOM(alvo, 0) - 1;
  const item = view.state.doc.nodeAt(posicao);
  if (item) view.dispatch(view.state.tr.setNodeMarkup(posicao, undefined, { tarefa: !item.attrs["tarefa"] }));
  return true;
}

export const criarEditorDeTexto: CriarEditorDeTexto = ({ inicial, emFonte: comecarEmFonte = false, aoMudar }) => {
  const area = criar("div");
  const fonte = criar("textarea", "", "editor-corpo codigo-fonte");
  fonte.setAttribute("aria-label", "Texto da nota");
  fonte.placeholder = DICA;
  let corpo = inicial;
  let corpoNoEditor = inicial;
  let emFonte = false;
  let somenteLeitura = false;
  let shiftPressionado = false;
  const barra = criarBarra(() => view, mover);

  function estadoDe(markdown: string): EditorState {
    return EditorState.create({
      doc: markdownParaDocumento(markdown),
      plugins: [regrasDeDigitacao(), ...atalhosDoEditor(() => barra.abrirLigacao()), history(), blocosMarcados()],
    });
  }

  function mudar(markdown: string): void {
    corpo = markdown;
    aoMudar(corpo);
  }

  function moverNaFonte(direcao: Direcao): void {
    const selecao = { de: fonte.selectionStart, ate: fonte.selectionEnd };
    const troca = moverNoTexto(fonte.value, selecao, direcao);
    fonte.focus();
    if (!troca) return;
    fonte.setSelectionRange(troca.de, troca.ate);
    if (!document.execCommand("insertText", false, troca.novo)) {
      fonte.setRangeText(troca.novo, troca.de, troca.ate);
      mudar(fonte.value);
    }
    fonte.setSelectionRange(troca.selecao.de, troca.selecao.ate);
  }

  function mover(direcao: Direcao): void {
    if (somenteLeitura) return;
    if (emFonte) {
      moverNaFonte(direcao);
      return;
    }
    moverBlocos(direcao)(view.state, view.dispatch, view);
    view.focus();
  }

  const margemDaRolagem = {
    get top() {
      return barra.elemento.offsetHeight + FOLGA_DA_ROLAGEM_PX;
    },
    right: 0,
    bottom: FOLGA_DA_ROLAGEM_PX,
    left: 0,
  };

  const view: EditorView = new EditorView(area, {
    state: estadoDe(inicial),
    scrollMargin: margemDaRolagem,
    scrollThreshold: margemDaRolagem,
    editable: () => !somenteLeitura,
    attributes: (state) => ({
      class: documentoVazio(state.doc) ? "markdown editor-corpo vazio-com-dica" : "markdown editor-corpo",
      "data-dica": DICA,
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": "Texto da nota",
    }),
    dispatchTransaction: (tr) => {
      view.updateState(view.state.apply(tr));
      barra.atualizar(view.state);
      if (tr.docChanged) mudar(documentoVazio(view.state.doc) ? "" : documentoParaMarkdown(view.state.doc));
    },
    transformPastedHTML: htmlParaColar,
    transformPasted: (fatia, alvo) => prepararFatia(fatia, estaEmCelula(alvo)),
    handlePaste: (alvo, evento) => colar(alvo, evento, shiftPressionado),
    handleDOMEvents: {
      keydown: (_view, evento) => {
        shiftPressionado = evento.shiftKey;
        return false;
      },
      keyup: (_view, evento) => {
        shiftPressionado = evento.shiftKey;
        return false;
      },
      mousedown: (alvo, evento) => {
        if (marcarTarefa(alvo, evento)) return true;
        abrirAbaixoDoFim(alvo, evento);
        return false;
      },
      click: (_view, evento) => {
        const ligacao = evento.target instanceof Element ? evento.target.closest("a[href]") : null;
        if (!ligacao) return false;
        evento.preventDefault();
        const href = ligacao.getAttribute("href") ?? "";
        if ((evento.ctrlKey || evento.metaKey) && enderecoQueAbre(href)) {
          window.open(href, "_blank", "noopener,noreferrer");
        }
        return false;
      },
    },
  });
  barra.atualizar(view.state);

  function trocarDocumento(markdown: string): void {
    const { doc, tr } = view.state;
    const novo = markdownParaDocumento(markdown);
    view.updateState(view.state.apply(closeHistory(tr.replaceWith(0, doc.content.size, novo.content))));
  }

  fonte.addEventListener("input", () => mudar(fonte.value));
  fonte.addEventListener("keydown", (evento) => {
    const direcao = ({ ArrowUp: "subir", ArrowDown: "descer" } as const)[evento.key];
    if (!direcao || !evento.altKey || !evento.shiftKey || evento.ctrlKey || evento.metaKey) return;
    evento.preventDefault();
    mover(direcao);
  });

  function alternarFonte(): void {
    emFonte = !emFonte;
    if (emFonte) {
      fonte.value = corpo;
      corpoNoEditor = corpo;
      area.replaceChildren(fonte);
    } else {
      if (corpo !== corpoNoEditor) trocarDocumento(corpo);
      area.replaceChildren(view.dom);
    }
    barra.definirUso({ somenteLeitura, emFonte });
  }

  if (comecarEmFonte) alternarFonte();

  return {
    barra: barra.elemento,
    area,
    focar: () => {
      if (emFonte) fonte.focus();
      else view.focus();
    },
    definirSomenteLeitura: (ativo) => {
      if (view.isDestroyed) return;
      somenteLeitura = ativo;
      fonte.readOnly = ativo;
      view.setProps({});
      barra.definirUso({ somenteLeitura, emFonte });
    },
    emFonte: () => emFonte,
    alternarFonte,
    definirTexto: (novo) => {
      if (emFonte) fonte.value = novo;
      else trocarDocumento(novo);
      mudar(novo);
    },
    marcarFim: (trecho) => {
      const acrescentado = trecho.trim();
      if (emFonte) fonte.setSelectionRange(fonte.value.length - acrescentado.length, fonte.value.length);
      else view.dispatch(marcarUltimosBlocos(view.state, markdownParaDocumento(acrescentado).childCount));
    },
    destruir: () => {
      barra.fecharBalao();
      view.destroy();
    },
  };
};
