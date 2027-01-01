import { removerEstilos } from "./estilos.ts";

export interface Secao {
  nome: string;
  texto: string;
}

const HEADING = /^ {0,3}#{1,6}(?:[ \t]+(.*))?$/;
const CERCA = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const ITEM_COM_CERCA = /^([ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]{1,4})+)(`{3,}|~{3,})(.*)$/;
const CERCA_RECUADA = /^( {4,})(`{3,}|~{3,})(.*)$/;
const INICIO_DE_BLOCO = /^[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]|\|)/;

interface Cerca {
  marca: string;
  recuo: number;
}

function expandirTabs(texto: string): string {
  let coluna = 0;
  return texto.replace(/\t|[^\t]/g, (caractere) => {
    const trecho = caractere === "\t" ? " ".repeat(4 - (coluna % 4)) : caractere;
    coluna += trecho.length;
    return trecho;
  });
}

function abrirCerca(linha: string): Cerca | undefined {
  const item = ITEM_COM_CERCA.exec(linha) ?? CERCA_RECUADA.exec(expandirTabs(linha));
  const [, marca = "", resto = ""] = CERCA.exec(linha) ?? [];
  const aberta = item
    ? { marca: item[2] ?? "", recuo: expandirTabs(item[1] ?? "").length, resto: item[3] ?? "" }
    : { marca, recuo: 0, resto };
  if (aberta.marca === "" || (aberta.marca.startsWith("`") && aberta.resto.includes("`"))) return undefined;
  return { marca: aberta.marca, recuo: aberta.recuo };
}

export function dividirEmSecoes(corpo: string): Secao[] {
  const secoes: Secao[] = [];
  let nome = "";
  let linhas: string[] = [];
  let paragrafo: string[] = [];
  let cerca: Cerca | undefined;
  let temHeading = false;

  const fecharParagrafo = () => {
    if (paragrafo.length > 0) linhas.push(removerEstilos(paragrafo.join("\n")));
    paragrafo = [];
  };

  const fechar = () => {
    fecharParagrafo();
    const texto = linhas.join("\n").trim();
    if (temHeading || texto !== "") secoes.push({ nome, texto });
    linhas = [];
  };

  for (const linha of corpo.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const expandida = expandirTabs(linha);
    if (cerca && linha.trim() !== "" && expandida.search(/[^ ]/) < cerca.recuo) cerca = undefined;

    let ehCodigo = cerca !== undefined;
    if (cerca) {
      const [, marca = "", resto = ""] = CERCA.exec(expandida.slice(cerca.recuo)) ?? [];
      if (marca.startsWith(cerca.marca) && resto.trim() === "") cerca = undefined;
    } else {
      cerca = abrirCerca(linha);
      ehCodigo = cerca !== undefined;
      const heading = HEADING.exec(linha);
      if (heading) {
        fechar();
        temHeading = true;
        const escrito = (heading[1] ?? "").trim().replace(/(^|[ \t]+)#+$/, "");
        nome = removerEstilos(escrito).trim();
        continue;
      }
    }
    const vazia = linha.trim() === "";
    if (ehCodigo || vazia || INICIO_DE_BLOCO.test(linha)) fecharParagrafo();
    if (ehCodigo || vazia) linhas.push(linha);
    else paragrafo.push(linha);
  }
  fechar();

  return secoes.length > 0 ? secoes : [{ nome: "", texto: "" }];
}
