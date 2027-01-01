import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { ErroAgora } from "../contratos.ts";
import type { InterpretarNota } from "../contratos.ts";
import { dividirEmSecoes } from "./secoes.ts";

const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

interface Registro {
  arquivo: string;
  mtime: string;
  tamanho: string;
}

function listarVault(vault: string) {
  try {
    return readdirSync(vault, { withFileTypes: true });
  } catch (erro) {
    const { code = "" } = erro as NodeJS.ErrnoException;
    if (!["EACCES", "EPERM"].includes(code)) throw erro;
    throw new ErroAgora(`Sem permissão para ler o vault em ${vault}.`, "ambiente");
  }
}

const sumiu = (erro: unknown) => (erro as NodeJS.ErrnoException).code === "ENOENT";
const motivoDe = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

function decodificar(bytes: Uint8Array): string {
  try {
    return UTF8.decode(bytes);
  } catch {
    throw new ErroAgora("O arquivo não é um texto UTF-8 válido.");
  }
}

export function sincronizar(db: DatabaseSync, vault: string, interpretar: InterpretarNota): void {
  const registros = db.prepare("SELECT arquivo, mtime, tamanho FROM arquivos").all() as unknown as Registro[];
  const anteriores = new Map(registros.map((r) => [r.arquivo, r]));

  const apagarSecoes = db.prepare("DELETE FROM secoes WHERE arquivo = ?");
  const apagarArquivo = db.prepare("DELETE FROM arquivos WHERE arquivo = ?");
  const gravarArquivo = db.prepare(
    "INSERT OR REPLACE INTO arquivos (arquivo, mtime, tamanho, erro) VALUES (?, ?, ?, ?)",
  );
  const inserirSecao = db.prepare(
    "INSERT INTO secoes (arquivo, id, ordem, titulo, secao, tags, corpo) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );

  for (const entrada of listarVault(vault)) {
    const arquivo = entrada.name;
    if (!entrada.isFile() || !arquivo.endsWith(".md")) continue;

    const anterior = anteriores.get(arquivo);
    let mtime = "";
    let tamanho = "";
    let bytes: Buffer;
    try {
      const caminho = join(vault, arquivo);
      const info = lstatSync(caminho, { bigint: true });
      if (!info.isFile()) continue;
      mtime = String(info.mtimeNs);
      tamanho = String(info.size);
      if (anterior && anterior.mtime === mtime && anterior.tamanho === tamanho) {
        anteriores.delete(arquivo);
        continue;
      }
      bytes = readFileSync(caminho);
    } catch (erro) {
      if (sumiu(erro)) continue;
      anteriores.delete(arquivo);
      if (anterior) apagarSecoes.run(arquivo);
      gravarArquivo.run(arquivo, "", "", motivoDe(erro));
      continue;
    }

    anteriores.delete(arquivo);
    if (anterior) apagarSecoes.run(arquivo);
    try {
      const nota = interpretar(decodificar(bytes));
      const tags = nota.tags.join(" ");
      dividirEmSecoes(nota.corpo).forEach((secao, ordem) => {
        inserirSecao.run(arquivo, nota.id, ordem, nota.titulo, secao.nome, tags, secao.texto);
      });
      gravarArquivo.run(arquivo, mtime, tamanho, null);
    } catch (erro) {
      if ((erro as NodeJS.ErrnoException).code === "ERR_SQLITE_ERROR") throw erro;
      apagarSecoes.run(arquivo);
      gravarArquivo.run(arquivo, mtime, tamanho, motivoDe(erro));
    }
  }

  for (const arquivo of anteriores.keys()) {
    apagarSecoes.run(arquivo);
    apagarArquivo.run(arquivo);
  }
}
