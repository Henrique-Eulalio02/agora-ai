import { randomUUID } from "node:crypto";
import { linkSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  ErroAgora,
  type CriarNota,
  type LerNota,
  type ListarNotas,
  type Nota,
  type NotaSalva,
  type RespostaBusca,
} from "../contratos.ts";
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
    throw new ErroAgora(`Não foi possível gravar a nota em ${vault} (${codigo(erro) ?? String(erro)}).`, "ambiente");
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

function arquivosDoVault(vault: string): string[] {
  try {
    return readdirSync(vault, { withFileTypes: true })
      .filter((entrada) => entrada.isFile() && entrada.name.endsWith(".md"))
      .map((entrada) => entrada.name)
      .sort();
  } catch (erro) {
    if (codigo(erro) === "ENOENT") return [];
    throw new ErroAgora(`Não foi possível ler o vault ${vault} (${codigo(erro) ?? String(erro)}).`, "ambiente");
  }
}

type Leitura = NotaSalva | RespostaBusca["avisos"][number];

function* lerVault(vault: string): Generator<Leitura> {
  const decodificador = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  for (const arquivo of arquivosDoVault(vault)) {
    try {
      const nota = interpretarNota(decodificador.decode(readFileSync(join(vault, arquivo))));
      yield { nota, arquivo };
    } catch (erro) {
      yield { arquivo, motivo: motivoDaFalha(erro) };
    }
  }
}

function motivoDaFalha(erro: unknown): string {
  if (erro instanceof ErroAgora) return erro.message;
  if (codigo(erro) === "ERR_ENCODING_INVALID_ENCODED_DATA") return "O arquivo não é um texto UTF-8 válido.";
  return `Não foi possível ler o arquivo (${codigo(erro) ?? String(erro)}).`;
}

export const lerNota: LerNota = (vault, id) => {
  for (const leitura of lerVault(vault)) {
    if ("nota" in leitura && leitura.nota.id === id) return leitura;
  }
  return undefined;
};

const instante = (criado: string): number => Date.parse(criado) || 0;

function separarIdsRepetidos(leituras: Leitura[]): Leitura[] {
  const arquivoPorId = new Map<string, string>();
  return leituras.map((leitura) => {
    if (!("nota" in leitura)) return leitura;
    const { arquivo, nota } = leitura;
    const primeiro = arquivoPorId.get(nota.id);
    if (primeiro !== undefined) {
      return { arquivo, motivo: `Mesmo id de ${primeiro}; só ${primeiro} pode ser aberto.` };
    }
    arquivoPorId.set(nota.id, arquivo);
    return leitura;
  });
}

export const listarNotas: ListarNotas = (vault) => {
  const leituras = separarIdsRepetidos([...lerVault(vault)]);
  return {
    notas: leituras
      .flatMap((leitura) => ("nota" in leitura ? [leitura.nota] : []))
      .map(({ id, titulo, tags, criado }) => ({ id, titulo, tags, criado }))
      .sort((a, b) => instante(b.criado) - instante(a.criado)),
    avisos: leituras.flatMap((leitura) => ("motivo" in leitura ? [leitura] : [])),
  };
};
