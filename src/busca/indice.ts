import { mkdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ErroAgora } from "../contratos.ts";

export const VERSAO_ESQUEMA = 3;

const ESQUEMA = `
  CREATE TABLE arquivos (arquivo TEXT PRIMARY KEY, mtime TEXT NOT NULL, tamanho TEXT NOT NULL, erro TEXT);
  CREATE VIRTUAL TABLE secoes USING fts5(
    arquivo UNINDEXED, id UNINDEXED, ordem UNINDEXED, titulo, secao, tags, corpo,
    tokenize = "unicode61 remove_diacritics 2"
  );
  PRAGMA user_version = ${VERSAO_ESQUEMA};
`;

const OCUPADO = [5, 6];
const CORROMPIDO = [11, 26];
const BANCO_MOVIDO = 1032;
const JOURNAL_SUMIU = 5898;
const TENTATIVAS = 5;
const SEM_ACESSO = [3, 8, 14];
const SEM_PERMISSAO = ["EACCES", "EPERM", "EROFS"];

class EsquemaInvalido extends Error {}

function semPermissao(pasta: string): ErroAgora {
  return new ErroAgora(`Sem permissão para criar ou abrir o índice em ${pasta}.`, "ambiente");
}

function noDisco<T>(vault: string, pasta: string, acao: () => T): T {
  try {
    return acao();
  } catch (erro) {
    const { code = "", errcode } = erro as { code?: string; errcode?: number };
    if (SEM_PERMISSAO.includes(code) || (errcode !== undefined && SEM_ACESSO.includes(errcode & 0xff))) {
      throw semPermissao(pasta);
    }
    if (code === "ENOTDIR" || code === "EEXIST") {
      const vaultEhPasta = statSync(vault, { throwIfNoEntry: false })?.isDirectory();
      throw new ErroAgora(
        vaultEhPasta ? `${pasta} existe e não é uma pasta.` : `O caminho do vault não é uma pasta: ${vault}`,
        "ambiente",
      );
    }
    throw erro;
  }
}

function inode(caminho: string): bigint | undefined {
  return statSync(caminho, { bigint: true, throwIfNoEntry: false })?.ino;
}

function descartar(caminho: string, invalido: bigint | undefined): void {
  const trava = new DatabaseSync(join(dirname(caminho), "trava.db"));
  try {
    trava.exec("PRAGMA busy_timeout = 5000");
    trava.exec("BEGIN EXCLUSIVE");
    if (inode(caminho) !== invalido) return;
    for (const sufixo of ["", "-wal", "-shm", "-journal"]) rmSync(caminho + sufixo, { force: true });
  } finally {
    trava.close();
  }
}

function prepararEsquema(db: DatabaseSync): void {
  const { user_version: versao } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  const tabelas = db.prepare("SELECT name FROM sqlite_schema").all().map((t) => t["name"]);
  if (versao === 0 && tabelas.length === 0) db.exec(ESQUEMA);
  else if (versao !== VERSAO_ESQUEMA || !tabelas.includes("arquivos") || !tabelas.includes("secoes")) {
    throw new EsquemaInvalido();
  }
}

export function comIndice<T>(vault: string, operacao: (db: DatabaseSync) => T): T {
  const pasta = join(vault, ".agora");
  noDisco(vault, pasta, () => mkdirSync(pasta, { recursive: true }));
  const caminho = join(pasta, "index.db");

  for (let tentativa = 1; ; tentativa++) {
    const antes = noDisco(vault, pasta, () => inode(caminho));
    let db: DatabaseSync | undefined;
    let refazer = false;
    try {
      db = new DatabaseSync(caminho);
      db.exec("PRAGMA busy_timeout = 5000");
      db.exec("BEGIN IMMEDIATE");
      prepararEsquema(db);
      const resultado = operacao(db);
      db.exec("COMMIT");
      return resultado;
    } catch (erro) {
      const codigo = (erro as { errcode?: number }).errcode;
      const primario = codigo === undefined ? undefined : codigo & 0xff;
      if (primario !== undefined && OCUPADO.includes(primario)) {
        throw new ErroAgora("O índice está ocupado por outro processo. Tente novamente.", "ocupado");
      }
      refazer = erro instanceof EsquemaInvalido || (primario !== undefined && CORROMPIDO.includes(primario));
      const transitorio = codigo === BANCO_MOVIDO || codigo === JOURNAL_SUMIU;
      if (tentativa >= TENTATIVAS || !(refazer || transitorio)) {
        if (!transitorio && primario !== undefined && SEM_ACESSO.includes(primario)) throw semPermissao(pasta);
        throw erro;
      }
    } finally {
      db?.close();
    }
    if (refazer) noDisco(vault, pasta, () => descartar(caminho, antes));
  }
}
