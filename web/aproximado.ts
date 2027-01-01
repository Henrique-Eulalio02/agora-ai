export interface Trecho {
  inicio: number;
  fim: number;
}

export interface Achado<T> {
  item: T;
  trechos: Trecho[];
}

interface Unidade extends Trecho {
  letra: string;
  inicioDePalavra: boolean;
}

interface Casamento {
  pontos: number;
  trechos: Trecho[];
}

const PONTOS_LETRA = 1;
const BONUS_INICIO_DO_TEXTO = 12;
const BONUS_INICIO_DE_PALAVRA = 8;
const BONUS_CONTIGUO = 6;
const CUSTO_DE_SALTO = 3;
const CUSTO_POR_LETRA_DO_TEXTO = 0.01;

const grafemas = new Intl.Segmenter("pt-BR", { granularity: "grapheme" });

function simplificar(texto: string): string {
  return texto.normalize("NFD").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function separar(texto: string): Unidade[] {
  const unidades: Unidade[] = [];
  let depoisDeSeparador = true;
  for (const { segment, index } of grafemas.segment(texto)) {
    const fim = index + segment.length;
    for (const letra of simplificar(segment)) {
      const alfanumerica = /[\p{L}\p{N}]/u.test(letra);
      unidades.push({ letra, inicio: index, fim, inicioDePalavra: alfanumerica && depoisDeSeparador });
      depoisDeSeparador = !alfanumerica;
    }
  }
  return unidades;
}

function bonusDaPosicao(unidade: Unidade, posicao: number): number {
  if (posicao === 0) return BONUS_INICIO_DO_TEXTO;
  return unidade.inicioDePalavra ? BONUS_INICIO_DE_PALAVRA : 0;
}

function juntar(unidades: Unidade[]): Trecho[] {
  const trechos: Trecho[] = [];
  for (const { inicio, fim } of unidades) {
    const ultimo = trechos.at(-1);
    if (ultimo && inicio <= ultimo.fim) ultimo.fim = Math.max(ultimo.fim, fim);
    else trechos.push({ inicio, fim });
  }
  return trechos;
}

function melhorCasamento(unidades: Unidade[], letras: string[]): Casamento | undefined {
  const anteriores: Int32Array[] = [];
  let linha: number[] = [];

  for (const [indice, letra] of letras.entries()) {
    const proxima = new Array<number>(unidades.length).fill(-Infinity);
    const origem = new Int32Array(unidades.length).fill(-1);
    let melhorDistante = -Infinity;
    let posicaoDistante = -1;

    for (const [posicao, unidade] of unidades.entries()) {
      const distante = posicao - 2;
      if (distante >= 0 && (linha[distante] ?? -Infinity) > melhorDistante) {
        melhorDistante = linha[distante] ?? -Infinity;
        posicaoDistante = distante;
      }
      if (unidade.letra !== letra) continue;

      const base = PONTOS_LETRA + bonusDaPosicao(unidade, posicao);
      if (indice === 0) {
        proxima[posicao] = base;
        continue;
      }
      const contiguo = (linha[posicao - 1] ?? -Infinity) + BONUS_CONTIGUO;
      const saltando = melhorDistante - CUSTO_DE_SALTO;
      proxima[posicao] = base + Math.max(contiguo, saltando);
      origem[posicao] = contiguo >= saltando ? posicao - 1 : posicaoDistante;
    }

    anteriores.push(origem);
    linha = proxima;
  }

  let pontos = -Infinity;
  let final = -1;
  for (const [posicao, valor] of linha.entries()) {
    if (valor > pontos) {
      pontos = valor;
      final = posicao;
    }
  }
  if (final < 0) return undefined;

  const escolhidas: Unidade[] = [];
  let posicao = final;
  for (let indice = letras.length - 1; indice >= 0; indice -= 1) {
    const unidade = unidades[posicao];
    if (unidade) escolhidas.push(unidade);
    posicao = anteriores[indice]?.[posicao] ?? -1;
  }

  return {
    pontos: pontos - unidades.length * CUSTO_POR_LETRA_DO_TEXTO,
    trechos: juntar(escolhidas.reverse()),
  };
}

export function filtrarAproximado<T>(
  itens: readonly T[],
  consulta: string,
  textoDe: (item: T) => string,
): Achado<T>[] {
  const letras = Array.from(simplificar(consulta).replace(/\s/gu, ""));
  if (letras.length === 0) return itens.map((item) => ({ item, trechos: [] }));

  return itens
    .flatMap((item) => {
      const casamento = melhorCasamento(separar(textoDe(item)), letras);
      return casamento ? [{ item, ...casamento }] : [];
    })
    .sort((a, b) => b.pontos - a.pontos)
    .map(({ item, trechos }) => ({ item, trechos }));
}
