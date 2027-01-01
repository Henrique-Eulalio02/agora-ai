import { statSync } from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import { ErroAgora } from "../contratos.ts";
import type { Buscar, RespostaBusca, ResultadoBusca } from "../contratos.ts";
import { comIndice } from "./indice.ts";
import { sincronizar } from "./sincronizacao.ts";

function montarConsulta(consulta: string): string {
  const termos = consulta.match(/[\p{L}\p{N}\p{Co}][\p{L}\p{N}\p{M}\p{Co}]*/gu);
  if (!termos) throw new ErroAgora("Digite ao menos uma palavra para buscar.");
  return termos.map((termo) => `"${termo}"*`).join(" ");
}

interface Linha extends ResultadoBusca {
  noConteudo: number;
}

const CONSULTA = `
  SELECT id, titulo, secao, arquivo,
    CASE WHEN instr(highlight(secoes, 6, char(1), ''), char(1)) > 0
      THEN snippet(secoes, 6, '[', ']', '…', 16)
      ELSE snippet(secoes, -1, '[', ']', '…', 16)
    END AS trecho,
    instr(highlight(secoes, 4, char(1), ''), char(1)) > 0
      OR instr(highlight(secoes, 6, char(1), ''), char(1)) > 0 AS noConteudo
  FROM secoes
  WHERE secoes MATCH ?
  ORDER BY bm25(secoes, 0, 0, 0, 10, 4, 4, 1), arquivo, ordem
`;

function consultar(db: DatabaseSync, expressao: string, limite: number): ResultadoBusca[] {
  const linhas = db.prepare(CONSULTA).all(expressao) as unknown as Linha[];
  const listados = new Set(linhas.filter((l) => l.noConteudo).map((l) => l.arquivo));
  const resultados: ResultadoBusca[] = [];
  for (const { noConteudo, trecho, ...linha } of linhas) {
    if (resultados.length === limite) break;
    if (!noConteudo) {
      if (listados.has(linha.arquivo)) continue;
      listados.add(linha.arquivo);
    }
    resultados.push({ ...linha, secao: noConteudo ? linha.secao : "", trecho: trecho.replace(/\s+/g, " ").trim() });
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
