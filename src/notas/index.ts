import { randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ErroAgora, type CriarNota, type LerNota, type Nota } from "../contratos.ts";
import { slug } from "../slug.ts";
import { interpretarNota, serializarNota } from "./formato.ts";

export { interpretarNota };

const LIMITE_NOME = 80;

const codigo = (erro: unknown): string | undefined => (erro as NodeJS.ErrnoException).code;

export function validarTitulo(titulo: string): string {
  if (/[\r\n\u2028\u2029]/.test(titulo)) throw new ErroAgora("O título não pode ter quebra de linha.");
  const limpo = titulo.trim();
  if (limpo === "") throw new ErroAgora("O título não pode ficar em branco.");
  return limpo;
}

export const criarNota: CriarNota = (vault, entrada) => {
  const titulo = validarTitulo(entrada.titulo);
  if (entrada.corpo.trim() === "") throw new ErroAgora("O corpo da nota não pode ficar em branco.");
  const nota: Nota = {
    id: randomUUID(),
    titulo,
    tags: [...new Set((entrada.tags ?? []).map((tag) => tag.trim()).filter(Boolean))],
    criado: new Date().toISOString(),
    corpo: entrada.corpo,
  };
  try {
    return { nota, arquivo: gravar(vault, nota) };
  } catch (erro) {
    throw new ErroAgora(`Não foi possível gravar a nota em ${vault} (${codigo(erro) ?? String(erro)}).`);
  }
};

function gravar(vault: string, nota: Nota): string {
  mkdirSync(vault, { recursive: true });
  const base = slug(nota.titulo).slice(0, LIMITE_NOME).replace(/-+$/, "") || "nota";
  const temporario = join(vault, `.${nota.id}.tmp`);
  try {
    writeFileSync(temporario, serializarNota(nota), { flag: "wx" });
    for (let n = 1; ; n++) {
      const arquivo = n === 1 ? `${base}.md` : `${base}-${n}.md`;
      try {
        linkSync(temporario, join(vault, arquivo));
        return arquivo;
      } catch (erro) {
        if (codigo(erro) !== "EEXIST") throw erro;
      }
    }
  } finally {
    rmSync(temporario, { force: true });
  }
}

export const lerNota: LerNota = (vault, id) => {
  let entradas;
  try {
    entradas = readdirSync(vault, { withFileTypes: true });
  } catch (erro) {
    if (codigo(erro) === "ENOENT") return undefined;
    throw new ErroAgora(`Não foi possível ler o vault ${vault} (${codigo(erro) ?? String(erro)}).`);
  }
  const arquivos = entradas
    .filter((entrada) => entrada.isFile() && entrada.name.endsWith(".md"))
    .map((entrada) => entrada.name)
    .sort();
  const decodificador = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  for (const arquivo of arquivos) {
    try {
      const nota = interpretarNota(decodificador.decode(readFileSync(join(vault, arquivo))));
      if (nota.id === id) return { nota, arquivo };
    } catch {
    }
  }
  return undefined;
};
