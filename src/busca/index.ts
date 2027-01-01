import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { ErroAgora } from "../contratos.ts";
import type { Buscar, ParteTrecho, RespostaBusca, ResultadoBusca } from "../contratos.ts";
import { comIndice } from "./indice.ts";
import { sincronizar } from "./sincronizacao.ts";

function montarConsulta(consulta: string): string {
  const termos = consulta.match(/[\p{L}\p{N}\p{Co}][\p{L}\p{N}\p{M}\p{Co}]*/gu);
  if (!termos) throw new ErroAgora("Digite ao menos uma palavra para buscar.");
  return termos.map((termo) => `"${termo}"*`).join(" ");
}

interface Linha {
  id: string;
  titulo: string;
  secao: string;
  arquivo: string;
  trechoMarcado: string;
  noConteudo: number;
}

interface Marcadores {
  abre: string;
  fecha: string;
}

function criarMarcadores(): Marcadores {
  const unico = randomUUID();
  return { abre: `\u0002${unico}\u0002`, fecha: `\u0003${unico}\u0003` };
}

function separarPartes(marcado: string, { abre, fecha }: Marcadores): ParteTrecho[] {
  const [inicio = "", ...destacados] = marcado.split(abre);
  const partes = [{ texto: inicio, destaque: false }];
  for (const pedaco of destacados) {
    const [termo = "", depois = ""] = pedaco.split(fecha);
    partes.push({ texto: termo, destaque: true }, { texto: depois, destaque: false });
  }
  return partes.filter((parte) => parte.texto !== "");
}

const CONSULTA = `
  SELECT id, titulo, secao, arquivo,
    CASE WHEN instr(highlight(secoes, 6, :abre, ''), :abre) > 0
      THEN snippet(secoes, 6, :abre, :fecha, '…', 16)
      ELSE snippet(secoes, -1, :abre, :fecha, '…', 16)
    END AS trechoMarcado,
    instr(highlight(secoes, 4, :abre, ''), :abre) > 0
      OR instr(highlight(secoes, 6, :abre, ''), :abre) > 0 AS noConteudo
  FROM secoes
  WHERE secoes MATCH :expressao
  ORDER BY bm25(secoes, 0, 0, 0, 10, 4, 4, 1), arquivo, ordem
`;

function consultar(db: DatabaseSync, expressao: string, limite: number): ResultadoBusca[] {
  const marcadores = criarMarcadores();
  const linhas = db.prepare(CONSULTA).all({ ...marcadores, expressao }) as unknown as Linha[];
  const listados = new Set(linhas.filter((l) => l.noConteudo).map((l) => l.arquivo));
  const resultados: ResultadoBusca[] = [];
  for (const { noConteudo, trechoMarcado, ...linha } of linhas) {
    if (resultados.length === limite) break;
    if (!noConteudo) {
      if (listados.has(linha.arquivo)) continue;
      listados.add(linha.arquivo);
    }
    const marcado = trechoMarcado.replace(/\s+/g, " ").trim();
    resultados.push({
      ...linha,
      secao: noConteudo ? linha.secao : "",
      trecho: marcado.replaceAll(marcadores.abre, "[").replaceAll(marcadores.fecha, "]"),
      partes: separarPartes(marcado, marcadores),
    });
  }
  return resultados;
}

export const buscar: Buscar = (vault, consulta, { interpretar, limite = 10 }) => {
  if (!Number.isInteger(limite) || limite <= 0) {
    throw new ErroAgora("O limite deve ser um número inteiro maior que zero.");
  }
  const expressao = montarConsulta(consulta);
  if (!statSync(vault, { throwIfNoEntry: false })) return { resultados: [], avisos: [] };

  return comIndice<RespostaBusca>(vault, (db) => {
    sincronizar(db, vault, interpretar);
    const avisos = db
      .prepare("SELECT arquivo, erro AS motivo FROM arquivos WHERE erro IS NOT NULL ORDER BY arquivo")
      .all() as unknown as RespostaBusca["avisos"];
    return {
      resultados: consultar(db, expressao, limite),
      avisos: avisos.map(({ arquivo, motivo }) => ({ arquivo, motivo })),
    };
  });
};
