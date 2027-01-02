import { isMap, isNode, isScalar, parse, parseDocument, stringify } from "yaml";
import { ErroAgora, type InterpretarNota, type Nota } from "../contratos.ts";

const FRONTMATTER = /^---\r?\n([\s\S]*?)(?<=\n)---(?:\r?\n|$)/;

export function serializarNota({ id, titulo, tags, criado, corpo }: Nota): string {
  const cabecalho = stringify({ id, titulo, tags, criado }, { lineWidth: 0 });
  return `---\n${cabecalho}---\n${corpo}`;
}

function trechoDoCampo(cabecalho: string, nome: string): [number, number] {
  const { contents } = parseDocument(cabecalho, { logLevel: "error" });
  if (!isMap(contents) || contents.flow) throw new ErroAgora("formato não reconhecido");
  const campo = contents.items.find(({ key }) => isScalar(key) && key.value === nome);
  if (!campo) return [cabecalho.length, cabecalho.length];
  const inicio = isNode(campo.key) ? campo.key.range?.[0] : undefined;
  const fim = isNode(campo.value) ? campo.value.range?.[1] : undefined;
  if (inicio === undefined || fim === undefined) throw new ErroAgora(`campo "${nome}" sem posição conhecida`);
  return [inicio, fim];
}

function trocarCampo(cabecalho: string, nome: string, valor: unknown): string {
  const [inicio, fim] = trechoDoCampo(cabecalho, nome);
  const terminaEmQuebra = inicio === fim || cabecalho.slice(inicio, fim).endsWith("\n");
  const novo = stringify({ [nome]: valor }, { lineWidth: 0 }).trimEnd() + (terminaEmQuebra ? "\n" : "");
  const comQuebras = cabecalho.includes("\r\n") ? novo.replaceAll("\n", "\r\n") : novo;
  return cabecalho.slice(0, inicio) + comQuebras + cabecalho.slice(fim);
}

export function reescreverNota(conteudo: string, atual: Nota, { titulo, tags, corpo }: Nota): string {
  const marca = conteudo.startsWith("\uFEFF") ? "\uFEFF" : "";
  const partes = FRONTMATTER.exec(conteudo.slice(marca.length));
  const [delimitado = "", cabecalho = ""] = partes ?? [];
  const comTitulo = titulo === atual.titulo ? cabecalho : trocarCampo(cabecalho, "titulo", titulo);
  const novoCabecalho =
    JSON.stringify(tags) === JSON.stringify(atual.tags) ? comTitulo : trocarCampo(comTitulo, "tags", tags);
  const inicio = delimitado.indexOf("\n") + 1;
  const fim = delimitado.slice(inicio + cabecalho.length);
  const quebra = corpo === "" || fim.endsWith("\n") ? "" : "\n";
  return `${marca}${delimitado.slice(0, inicio)}${novoCabecalho}${fim}${quebra}${corpo}`;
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
