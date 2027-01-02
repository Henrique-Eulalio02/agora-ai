import type { ResumoNota } from "../src/contratos.ts";

export interface NoGrafo {
  id: string;
  tipo: "nota" | "tag";
  chave: string;
  rotulo: string;
  ligacoes: number;
}

export interface ArestaGrafo {
  origem: string;
  destino: string;
}

export interface Grafo {
  nos: NoGrafo[];
  arestas: ArestaGrafo[];
}

export interface Ponto {
  x: number;
  y: number;
}

export type Ligacao = readonly [number, number];

const DISTANCIA_IDEAL = 80;
const GRAVIDADE = 0.6;
const ANGULO_AUREO = Math.PI * (3 - Math.sqrt(5));
const MAXIMO_DE_ITERACOES = 300;
const MINIMO_DE_ITERACOES = 30;
const ORCAMENTO_DE_PARES = 30_000_000;
const DISTANCIA_MINIMA_AO_QUADRADO = 0.01;

export function montarGrafo(notas: readonly ResumoNota[]): Grafo {
  const nos = new Map<string, NoGrafo>();
  const arestas: ArestaGrafo[] = [];

  for (const nota of notas) {
    const id = `nota:${nota.id}`;
    if (nos.has(id)) continue;
    const noDaNota: NoGrafo = { id, tipo: "nota", chave: nota.id, rotulo: nota.titulo, ligacoes: 0 };
    nos.set(id, noDaNota);

    for (const tag of new Set(nota.tags)) {
      const idDaTag = `tag:${tag}`;
      const noDaTag: NoGrafo = nos.get(idDaTag) ?? {
        id: idDaTag,
        tipo: "tag",
        chave: tag,
        rotulo: `#${tag}`,
        ligacoes: 0,
      };
      nos.set(idDaTag, noDaTag);
      noDaNota.ligacoes += 1;
      noDaTag.ligacoes += 1;
      arestas.push({ origem: id, destino: idDaTag });
    }
  }

  return { nos: [...nos.values()], arestas };
}

function espiral(quantidade: number): Ponto[] {
  return Array.from({ length: quantidade }, (_, indice) => {
    const raio = DISTANCIA_IDEAL * Math.sqrt(indice + 0.5);
    return { x: raio * Math.cos(indice * ANGULO_AUREO), y: raio * Math.sin(indice * ANGULO_AUREO) };
  });
}

function iteracoesPara(quantidade: number): number {
  const pares = Math.max(1, (quantidade * (quantidade - 1)) / 2);
  const cabem = Math.floor(ORCAMENTO_DE_PARES / pares);
  return Math.min(MAXIMO_DE_ITERACOES, Math.max(MINIMO_DE_ITERACOES, cabem));
}

export function simular(iniciais: readonly Ponto[], ligacoes: readonly Ligacao[]): Ponto[] {
  const quantidade = iniciais.length;
  const x = Float64Array.from(iniciais, (ponto) => ponto.x);
  const y = Float64Array.from(iniciais, (ponto) => ponto.y);
  const forcaX = new Float64Array(quantidade);
  const forcaY = new Float64Array(quantidade);
  const iteracoes = iteracoesPara(quantidade);
  const repulsao = DISTANCIA_IDEAL * DISTANCIA_IDEAL;

  for (let passo = 0; passo < iteracoes; passo += 1) {
    forcaX.fill(0);
    forcaY.fill(0);

    for (let i = 0; i < quantidade; i += 1) {
      for (let j = i + 1; j < quantidade; j += 1) {
        let dx = x[i]! - x[j]!;
        let dy = y[i]! - y[j]!;
        let quadrado = dx * dx + dy * dy;
        if (quadrado < DISTANCIA_MINIMA_AO_QUADRADO) {
          const angulo = (i + j) * ANGULO_AUREO;
          dx = Math.cos(angulo);
          dy = Math.sin(angulo);
          quadrado = 1;
        }
        const fator = repulsao / quadrado;
        forcaX[i]! += dx * fator;
        forcaY[i]! += dy * fator;
        forcaX[j]! -= dx * fator;
        forcaY[j]! -= dy * fator;
      }
    }

    for (const [i, j] of ligacoes) {
      const dx = x[i]! - x[j]!;
      const dy = y[i]! - y[j]!;
      const fator = Math.hypot(dx, dy) / DISTANCIA_IDEAL;
      forcaX[i]! -= dx * fator;
      forcaY[i]! -= dy * fator;
      forcaX[j]! += dx * fator;
      forcaY[j]! += dy * fator;
    }

    const temperatura = DISTANCIA_IDEAL * (1 - passo / iteracoes) + 1;
    for (let i = 0; i < quantidade; i += 1) {
      const totalX = forcaX[i]! - x[i]! * GRAVIDADE;
      const totalY = forcaY[i]! - y[i]! * GRAVIDADE;
      const intensidade = Math.hypot(totalX, totalY);
      if (intensidade === 0) continue;
      const limite = Math.min(intensidade, temperatura) / intensidade;
      x[i]! += totalX * limite;
      y[i]! += totalY * limite;
    }
  }

  return Array.from({ length: quantidade }, (_, indice) => ({ x: x[indice]!, y: y[indice]! }));
}

export function calcularPosicoes({ nos, arestas }: Grafo): Map<string, Ponto> {
  const indices = new Map(nos.map((no, indice) => [no.id, indice]));
  const ligacoes = arestas.flatMap(({ origem, destino }): Ligacao[] => {
    const i = indices.get(origem);
    const j = indices.get(destino);
    return i === undefined || j === undefined ? [] : [[i, j]];
  });
  const pontos = simular(espiral(nos.length), ligacoes);
  return new Map(nos.map((no, indice) => [no.id, pontos[indice]!]));
}
