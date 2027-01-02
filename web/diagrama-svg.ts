import { SaxesParser } from "/vendor/saxes.js";
import type { Tamanho } from "./diagrama.ts";

const ESPACO_SVG = "http://www.w3.org/2000/svg";
const TAMANHO_PADRAO: Tamanho = { largura: 300, altura: 150 };

interface Raiz {
  atributos: Map<string, string>;
  inicio: number;
  fim: number;
  fechadaNaAbertura: boolean;
}

function lerRaiz(codigo: string): Raiz | undefined {
  const leitor = new SaxesParser({ xmlns: true });
  let raiz: Raiz | undefined;
  let primeira = true;
  leitor.on("opentag", (elemento) => {
    if (primeira && elemento.local === "svg" && elemento.uri === ESPACO_SVG) {
      raiz = {
        atributos: new Map(Object.values(elemento.attributes).map(({ name, value }) => [name, value])),
        inicio: codigo.lastIndexOf("<", leitor.position - 1),
        fim: leitor.position,
        fechadaNaAbertura: elemento.isSelfClosing,
      };
    }
    primeira = false;
  });
  try {
    leitor.write(codigo).close();
  } catch {
    return undefined;
  }
  return raiz;
}

function escapar(valor: string): string {
  return valor
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;")
    .replaceAll("\t", "&#9;")
    .replaceAll("\n", "&#10;")
    .replaceAll("\r", "&#13;");
}

function reescreverRaiz(codigo: string, { atributos, inicio, fim, fechadaNaAbertura }: Raiz): string {
  const nome = /^<([^\s/>]+)/.exec(codigo.slice(inicio))?.[1] ?? "svg";
  const lista = Array.from(atributos, ([chave, valor]) => ` ${chave}="${escapar(valor)}"`).join("");
  return `${codigo.slice(0, inicio)}<${nome}${lista}${fechadaNaAbertura ? "/>" : ">"}${codigo.slice(fim)}`;
}

function medida(valor: string | undefined): number | undefined {
  const numero = /^\s*\d+(?:\.\d+)?(?:px)?\s*$/.test(valor ?? "") ? Number.parseFloat(valor ?? "") : 0;
  return numero > 0 ? numero : undefined;
}

function tamanhoDaCaixa(caixa: string | undefined): Tamanho | undefined {
  const [, , largura = 0, altura = 0] = (caixa ?? "").trim().split(/[\s,]+/).map(Number);
  return largura > 0 && altura > 0 ? { largura, altura } : undefined;
}

export function prepararSvg(codigo: string): { svg: string; tamanho: Tamanho } | undefined {
  const comEspaco = /<svg[^>]*\sxmlns\s*=/.test(codigo) ? codigo : codigo.replace(/<svg(?=[\s/>])/, `<svg xmlns="${ESPACO_SVG}"`);
  const texto = comEspaco.trim();
  const raiz = lerRaiz(texto);
  if (!raiz) return undefined;
  const { atributos } = raiz;
  const caixa = tamanhoDaCaixa(atributos.get("viewBox"));
  const largura = medida(atributos.get("width"));
  const altura = medida(atributos.get("height"));
  const tamanho = largura && altura ? { largura, altura } : (caixa ?? TAMANHO_PADRAO);
  if (!caixa) atributos.set("viewBox", `0 0 ${tamanho.largura} ${tamanho.altura}`);
  atributos.set("width", String(tamanho.largura));
  atributos.set("height", String(tamanho.altura));
  return { svg: reescreverRaiz(texto, raiz), tamanho };
}
