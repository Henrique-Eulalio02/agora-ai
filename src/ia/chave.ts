import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { ErroAgora } from "../contratos.ts";

const NOME = "OPENAI_API_KEY";
const ARQUIVO_ENV = fileURLToPath(new URL("../../.env", import.meta.url));

function lerDoArquivo(arquivo: string): string | undefined {
  try {
    return parseEnv(readFileSync(arquivo, "utf8"))[NOME];
  } catch (erro) {
    if ((erro as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new ErroAgora("Não foi possível ler o arquivo .env.", "ambiente");
  }
}

export function lerChave(ambiente: NodeJS.ProcessEnv = process.env, arquivo = ARQUIVO_ENV): string {
  const chave = (ambiente[NOME] ?? lerDoArquivo(arquivo) ?? "").trim();
  if (chave === "") {
    throw new ErroAgora(`Falta a chave da OpenAI. Preencha ${NOME} no arquivo .env do projeto.`, "ambiente");
  }
  if (!/^[\x21-\x7e]+$/.test(chave)) {
    throw new ErroAgora(`A chave em ${NOME} tem caracteres inválidos. Copie-a de novo.`, "ambiente");
  }
  return chave;
}
