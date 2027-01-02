import { lexer } from "/vendor/marked.js";

export type Direcao = "subir" | "descer";

export interface Faixa {
  de: number;
  ate: number;
}

export interface TrocaNoTexto extends Faixa {
  novo: string;
  selecao: Faixa;
}

interface BlocoDoTexto extends Faixa {
  nivel: number;
  lista: boolean;
}

const SEPARACAO = "\n\n";

function proximoTitulo(niveis: readonly number[], inicio: number, nivelMaximo: number): number {
  const achado = niveis.findIndex((nivel, indice) => indice >= inicio && nivel > 0 && nivel <= nivelMaximo);
  return achado < 0 ? niveis.length : achado;
}

function tituloAnterior(niveis: readonly number[], limite: number, nivelMaximo: number): number | undefined {
  for (let indice = limite - 1; indice >= 0; indice -= 1) {
    const nivel = niveis[indice] ?? 0;
    if (nivel > 0 && nivel <= nivelMaximo) return indice;
  }
  return undefined;
}

export function faixaDosBlocos(niveis: readonly number[], primeiro: number, ultimo: number): Faixa {
  const nivel = niveis[primeiro] ?? 0;
  if (ultimo > primeiro || nivel === 0) return { de: primeiro, ate: ultimo + 1 };
  return { de: primeiro, ate: proximoTitulo(niveis, primeiro + 1, nivel) };
}

export function destinoDaFaixa(niveis: readonly number[], { de, ate }: Faixa, direcao: Direcao): number | undefined {
  const titulos = niveis.slice(de, ate).filter((nivel) => nivel > 0);
  const nivel = titulos.length === 0 ? 0 : Math.min(...titulos);
  if (direcao === "subir") return de === 0 ? undefined : (tituloAnterior(niveis, de, nivel) ?? de - 1);
  const seguinte = niveis[ate];
  if (seguinte === undefined) return undefined;
  if (seguinte === 0 || seguinte > nivel) return ate + 1;
  return proximoTitulo(niveis, ate + 1, seguinte === nivel ? nivel : Infinity);
}

export function faixaDepoisDeMover({ de, ate }: Faixa, destino: number): Faixa {
  const inicio = destino < de ? destino : destino - (ate - de);
  return { de: inicio, ate: inicio + ate - de };
}

function blocosDoTexto(texto: string): BlocoDoTexto[] {
  const blocos: BlocoDoTexto[] = [];
  let posicao = 0;
  for (const token of lexer(texto, { gfm: true })) {
    if (token.type !== "space") {
      blocos.push({
        de: posicao,
        ate: posicao + token.raw.trimEnd().length,
        nivel: token.type === "heading" ? Number(token["depth"]) : 0,
        lista: token.type === "list",
      });
    }
    posicao += token.raw.length;
  }
  return posicao === texto.length ? blocos : [];
}

function completarSeparacao(intervalo: string): string {
  return SEPARACAO.slice(intervalo.split("\n").length - 1);
}

const contarForaDeListas = (blocos: readonly BlocoDoTexto[]) => blocos.filter(({ lista }) => !lista).length;

function blocosDaSelecao(blocos: readonly BlocoDoTexto[], selecao: Faixa): Faixa {
  const achado = blocos.findIndex(({ ate }) => ate >= selecao.de);
  const primeiro = achado < 0 ? blocos.length - 1 : achado;
  const depois = blocos.findIndex(({ de }, indice) => indice > primeiro && de >= selecao.ate);
  const ultimo = (depois < 0 ? blocos.length : depois) - 1;
  return faixaDosBlocos(blocos.map(({ nivel }) => nivel), primeiro, ultimo);
}

export function moverNoTexto(texto: string, selecao: Faixa, direcao: Direcao): TrocaNoTexto | undefined {
  const blocos = blocosDoTexto(texto);
  if (blocos.length === 0) return undefined;
  const faixa = blocosDaSelecao(blocos, selecao);
  const destino = destinoDaFaixa(blocos.map(({ nivel }) => nivel), faixa, direcao);
  if (destino === undefined) return undefined;

  const primeiro = Math.min(faixa.de, destino);
  const fim = Math.max(faixa.ate, destino);
  const indices = blocos.map((_, indice) => indice);
  const movidos = indices.slice(faixa.de, faixa.ate);
  const ordem =
    direcao === "subir"
      ? [...movidos, ...indices.slice(primeiro, faixa.de)]
      : [...indices.slice(faixa.ate, fim), ...movidos];
  const de = blocos[primeiro]?.de ?? 0;
  const ate = blocos[fim - 1]?.ate ?? texto.length;
  const separacaoEntre = (anterior: number, atual: number) =>
    atual === anterior + 1 ? texto.slice(blocos[anterior]?.ate, blocos[atual]?.de) : SEPARACAO;

  let novo = primeiro === 0 ? "" : completarSeparacao(texto.slice(blocos[primeiro - 1]?.ate, de));
  const nova = { de: 0, ate: 0 };
  ordem.forEach((indice, posicao) => {
    if (posicao > 0) novo += separacaoEntre(ordem[posicao - 1] ?? indice, indice);
    if (indice === faixa.de) nova.de = de + novo.length;
    novo += texto.slice(blocos[indice]?.de, blocos[indice]?.ate);
    if (indice === faixa.ate - 1) nova.ate = de + novo.length;
  });
  if (fim < blocos.length) novo += completarSeparacao(texto.slice(ate, blocos[fim]?.de));

  const resultado = blocosDoTexto(texto.slice(0, de) + novo + texto.slice(ate));
  if (contarForaDeListas(resultado) !== contarForaDeListas(blocos)) return undefined;
  return { de, ate, novo, selecao: nova };
}
