import { documentoParaMarkdown, markdownParaDocumento } from "./editor-markdown.ts";
import { interpretarMarkdown } from "./markdown.ts";
import type { CamposDaNota } from "./tipos.ts";

const SO_FAZ_SENTIDO_NA_FONTE = /^\s*\$\$|^\s*>\s*\[![^\]]+\]/m;
const ESCAPE = /\\[!-/:-@[-`{-~]/g;
const PALAVRA = /[\p{L}\p{N}]+/gu;

const contarEscapes = (texto: string) => texto.match(ESCAPE)?.length ?? 0;
const palavrasDe = (texto: string) => (texto.match(PALAVRA) ?? []).join(" ");
const aparenciaDe = (texto: string) => JSON.stringify(interpretarMarkdown(texto.trim()).nos);

export function conversaoPreserva(corpo: string): boolean {
  const original = corpo.replaceAll("\r\n", "\n");
  if (SO_FAZ_SENTIDO_NA_FONTE.test(original)) return false;
  const convertido = documentoParaMarkdown(markdownParaDocumento(original));
  return (
    palavrasDe(convertido) === palavrasDe(original) &&
    contarEscapes(convertido) === contarEscapes(original) &&
    aparenciaDe(convertido) === aparenciaDe(original)
  );
}

export function separarTags(tags: string): string[] {
  return tags
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "");
}

interface Linha {
  texto: string;
  quebra: string;
}

function linhasDe(texto: string, quebraPadrao: string): Linha[] {
  const partes = texto.split("\n");
  return partes.map((parte, indice) => {
    if (indice === partes.length - 1) return { texto: parte, quebra: quebraPadrao };
    return parte.endsWith("\r") ? { texto: parte.slice(0, -1), quebra: "\r\n" } : { texto: parte, quebra: "\n" };
  });
}

function contarIguais(a: readonly string[], b: readonly Linha[], limite: number, doFim: boolean): number {
  let iguais = 0;
  const posicao = (total: number) => (doFim ? total - 1 - iguais : iguais);
  while (iguais < limite && a[posicao(a.length)] === b[posicao(b.length)]?.texto) iguais += 1;
  return iguais;
}

function comQuebrasDoOriginal(editado: string, original: string): string {
  const quebrasWindows = original.split("\r\n").length - 1;
  const quebraPadrao = quebrasWindows * 2 >= original.split("\n").length - 1 ? "\r\n" : "\n";
  const antes = linhasDe(original, quebraPadrao);
  const depois = editado.replaceAll("\r\n", "\n").split("\n");
  const menor = Math.min(antes.length, depois.length);
  const noInicio = contarIguais(depois, antes, menor, false);
  const noFim = contarIguais(depois, antes, menor - noInicio, true);
  const mesmoTotal = antes.length === depois.length;
  const quebraDa = (indice: number): string => {
    if (indice < noInicio || mesmoTotal) return antes[indice]?.quebra ?? quebraPadrao;
    const aoFim = depois.length - indice;
    return aoFim <= noFim ? (antes[antes.length - aoFim]?.quebra ?? quebraPadrao) : quebraPadrao;
  };
  return depois.map((linha, indice) => (indice === depois.length - 1 ? linha : linha + quebraDa(indice))).join("");
}

export function corpoParaGravar(editado: string, original: string): string {
  if (editado === original) return original;
  const fimOriginal = original.endsWith("\n") && !editado.endsWith("\n") ? "\n" : "";
  const completo = `${editado}${fimOriginal}`;
  return original.includes("\r\n") ? comQuebrasDoOriginal(completo, original) : completo;
}

export function acrescentarAoCorpo(corpo: string, texto: string): string {
  const base = corpo.trimEnd();
  return base === "" ? texto.trim() : `${base}\n\n${texto.trim()}`;
}

export function camposDaNota({ titulo, tags, corpo }: { titulo: string; tags: string[]; corpo: string }): CamposDaNota {
  return { titulo, tags: tags.join(", "), corpo };
}
