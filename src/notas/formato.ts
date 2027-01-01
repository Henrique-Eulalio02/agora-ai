import { parse, stringify } from "yaml";
import { ErroAgora, type InterpretarNota, type Nota } from "../contratos.ts";

const FRONTMATTER = /^---\r?\n([\s\S]*?)(?<=\n)---(?:\r?\n|$)/;

export function serializarNota({ id, titulo, tags, criado, corpo }: Nota): string {
  const cabecalho = stringify({ id, titulo, tags, criado }, { lineWidth: 0 });
  return `---\n${cabecalho}---\n${corpo}`;
}

export const interpretarNota: InterpretarNota = (conteudo) => {
  const texto = conteudo.startsWith("\uFEFF") ? conteudo.slice(1) : conteudo;
  const partes = FRONTMATTER.exec(texto);
  if (!partes) throw new ErroAgora("Nota sem frontmatter delimitado por `---`.");

  let dados: unknown;
  try {
    dados = parse(partes[1] ?? "", { logLevel: "error" });
  } catch {
    throw new ErroAgora("O frontmatter da nota não é um YAML válido.");
  }
  if (typeof dados !== "object" || dados === null || Array.isArray(dados)) {
    throw new ErroAgora("O frontmatter da nota deve ser uma lista de campos.");
  }
  const campos = dados as Record<string, unknown>;

  const textoObrigatorio = (nome: string): string => {
    const valor = campos[nome];
    if (valor === undefined || valor === null) {
      throw new ErroAgora(`Campo "${nome}" ausente no frontmatter.`);
    }
    if (typeof valor !== "string" || valor.trim() === "") {
      throw new ErroAgora(`Campo "${nome}" do frontmatter deve ser um texto não vazio.`);
    }
    return valor;
  };

  const tags: unknown = campos["tags"] ?? [];
  if (!Array.isArray(tags) || !tags.every((tag): tag is string => typeof tag === "string")) {
    throw new ErroAgora('Campo "tags" do frontmatter deve ser uma lista de textos.');
  }

  return {
    id: textoObrigatorio("id"),
    titulo: textoObrigatorio("titulo"),
    tags,
    criado: textoObrigatorio("criado"),
    corpo: texto.slice(partes[0].length),
  };
};
