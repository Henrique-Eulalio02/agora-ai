import { criarDiagrama, formatoDaLinguagem } from "./diagrama.ts";
import { cssDaFonte, lerEstilo } from "./estilos.ts";
import type { ElementoMarkdown, LigacoesMarkdown, MontarMarkdown, NoMarkdown } from "./tipos.ts";

function ligarNota(elemento: HTMLElement, titulo: string, ligacoes: LigacoesMarkdown): void {
  elemento.setAttribute("href", "#");
  if (!ligacoes.existe(titulo)) {
    elemento.setAttribute("class", "sem-destino");
    elemento.setAttribute("title", "Nota ainda não criada");
  }
  elemento.addEventListener("click", (evento) => {
    evento.preventDefault();
    ligacoes.abrir(titulo);
  });
}

function aplicarEstilo(elemento: HTMLElement, declaracoes: string): void {
  const estilo = lerEstilo(declaracoes);
  if (estilo?.cor !== undefined) elemento.style.color = estilo.cor;
  if (estilo?.fonte !== undefined) elemento.style.fontFamily = cssDaFonte(estilo.fonte);
  if (estilo?.tamanho !== undefined) elemento.style.fontSize = `${estilo.tamanho}px`;
}

function desenharBloco(no: ElementoMarkdown, bloco: HTMLElement): HTMLElement {
  const formato = no.tag === "pre" ? formatoDaLinguagem(no.atributos["data-linguagem"]) : undefined;
  return formato ? criarDiagrama(formato, bloco.textContent, bloco) : bloco;
}

function montarNo(no: NoMarkdown, ligacoes: LigacoesMarkdown, comDiagramas: boolean): Node {
  if (typeof no === "string") return document.createTextNode(no);
  const elemento = document.createElement(no.tag);
  for (const [nome, valor] of Object.entries(no.atributos)) {
    if (nome === "style") aplicarEstilo(elemento, valor);
    else elemento.setAttribute(nome, valor);
  }
  if (no.notaLigada !== undefined) ligarNota(elemento, no.notaLigada, ligacoes);
  for (const filho of no.filhos) elemento.appendChild(montarNo(filho, ligacoes, comDiagramas));
  return comDiagramas ? desenharBloco(no, elemento) : elemento;
}

function montarNos(nos: NoMarkdown[], ligacoes: LigacoesMarkdown, comDiagramas: boolean): DocumentFragment {
  const fragmento = document.createDocumentFragment();
  for (const no of nos) fragmento.appendChild(montarNo(no, ligacoes, comDiagramas));
  return fragmento;
}

export const montarMarkdown: MontarMarkdown = (nos, ligacoes) => montarNos(nos, ligacoes, true);

export const montarMarkdownParcial: MontarMarkdown = (nos, ligacoes) => montarNos(nos, ligacoes, false);
