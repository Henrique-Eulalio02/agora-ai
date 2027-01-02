import { Fragment, Slice } from "/vendor/prosemirror.js";
import type { Attrs, Node as No } from "/vendor/prosemirror.js";
import { esquema } from "./editor-esquema.ts";

const MAIOR_INICIO = 999_999_999;
const ALINHAMENTOS = new Set(["left", "center", "right"]);

function inteiroEntre(valor: unknown, minimo: number, maximo: number): number {
  const numero = Number(valor);
  return Number.isInteger(numero) && numero >= minimo && numero <= maximo ? numero : 1;
}

function atributosValidos(no: No): Attrs | null {
  const { nivel, inicio, tarefa, linguagem, cabecalho, alinhamento } = no.attrs;
  switch (no.type.name) {
    case "titulo":
      return { nivel: inteiroEntre(nivel, 1, 6) };
    case "lista_numerada":
      return { inicio: inteiroEntre(inicio, 0, MAIOR_INICIO) };
    case "item":
      return { tarefa: typeof tarefa === "boolean" ? tarefa : null };
    case "bloco_de_codigo":
      return { linguagem: typeof linguagem === "string" ? linguagem : "" };
    case "celula":
      return { cabecalho: cabecalho === true, alinhamento: ALINHAMENTOS.has(alinhamento) ? alinhamento : null };
    default:
      return null;
  }
}

function comAtributosValidos(conteudo: Fragment): Fragment {
  const nos: No[] = [];
  conteudo.forEach((no) => {
    if (no.isText) nos.push(no);
    else nos.push(no.type.create(atributosValidos(no), comAtributosValidos(no.content), no.marks));
  });
  return Fragment.fromArray(nos);
}

function linhasDeCodigo(bloco: No): No[] {
  const codigo = esquema.mark("codigo");
  return bloco.textContent.split("\n").flatMap((linha, posicao) => [
    ...(posicao > 0 ? [esquema.node("quebra")] : []),
    ...(linha === "" ? [] : [esquema.text(linha, [codigo])]),
  ]);
}

function emUmaLinha(conteudo: Fragment): Fragment {
  const nos: No[] = [];
  let linhaAnterior: No | null = null;
  conteudo.descendants((no, _posicao, pai) => {
    if (no.isInline) {
      nos.push(no);
      return false;
    }
    if (!no.isTextblock) return true;
    const mesmaLinhaDaTabela = pai?.type.name === "linha" && pai === linhaAnterior;
    linhaAnterior = pai?.type.name === "linha" ? pai : null;
    if (nos.length > 0) nos.push(mesmaLinhaDaTabela ? esquema.text(" ") : esquema.node("quebra"));
    if (no.type.name === "bloco_de_codigo") nos.push(...linhasDeCodigo(no));
    else no.forEach((filho) => nos.push(filho));
    return false;
  });
  return Fragment.fromArray(nos);
}

export function prepararFatia(fatia: Slice, dentroDeCelula: boolean): Slice {
  if (dentroDeCelula) return new Slice(emUmaLinha(fatia.content), 0, 0);
  return new Slice(comAtributosValidos(fatia.content), fatia.openStart, fatia.openEnd);
}
