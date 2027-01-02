import { lstatSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";
import { silenciarAvisoQueComeca } from "../comum/avisos.ts";

export interface Estatico {
  tipo: string;
  conteudo: string | Buffer;
  protecoes?: Record<string, string>;
}

const FIXOS: Record<string, { nome: string; tipo: string }> = {
  "/": { nome: "index.html", tipo: "text/html" },
  "/index.html": { nome: "index.html", tipo: "text/html" },
  "/diagrama.html": { nome: "diagrama.html", tipo: "text/html" },
  "/estilo.css": { nome: "estilo.css", tipo: "text/css" },
  "/assets/icone.png": { nome: "assets/icone.png", tipo: "image/png" },
  "/favicon.ico": { nome: "assets/icone.png", tipo: "image/png" },
  "/assets/icone.svg": { nome: "assets/icone.svg", tipo: "image/svg+xml" },
  "/assets/marca.svg": { nome: "assets/marca.svg", tipo: "image/svg+xml" },
  "/assets/logo.svg": { nome: "assets/logo.svg", tipo: "image/svg+xml" },
};

const MARKED = fileURLToPath(import.meta.resolve("marked"));
const MERMAID = fileURLToPath(import.meta.resolve("mermaid/dist/mermaid.min.js"));

const PROTECOES_DO_DIAGRAMA = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts",
  "X-Frame-Options": "SAMEORIGIN",
};

const pacotes = new Map<string, string>();

function empacotar(arquivo: string): string {
  const pronto = pacotes.get(arquivo);
  if (pronto !== undefined) return pronto;
  const [pacote] = buildSync({
    entryPoints: [fileURLToPath(new URL(arquivo, import.meta.url))],
    bundle: true,
    format: "esm",
    target: "es2022",
    minify: true,
    write: false,
    logLevel: "silent",
  }).outputFiles;
  const conteudo = pacote?.text ?? "";
  pacotes.set(arquivo, conteudo);
  return conteudo;
}

const BIBLIOTECAS: Record<string, () => string> = {
  "/vendor/marked.js": () => readFileSync(MARKED, "utf8"),
  "/vendor/mermaid.js": () => readFileSync(MERMAID, "utf8"),
  "/vendor/parse5.js": () => empacotar("./parse5.ts"),
  "/vendor/saxes.js": () => empacotar("./saxes.ts"),
  "/vendor/prosemirror.js": () => empacotar("./prosemirror.ts"),
};

const MODULO = /^\/([\w-][\w.-]*\.ts)$/;
const TESTE = /\.(test|spec)\.ts$/i;

function localizar(caminho: string): { nome: string; tipo: string } | undefined {
  if (Object.hasOwn(FIXOS, caminho)) return FIXOS[caminho];
  const nome = MODULO.exec(caminho)?.[1];
  if (nome === undefined || TESTE.test(nome)) return undefined;
  return { nome, tipo: "text/javascript" };
}

function removerTipos(codigo: string): string {
  const restaurar = silenciarAvisoQueComeca("stripTypeScriptTypes is an experimental feature");
  try {
    return stripTypeScriptTypes(codigo);
  } finally {
    restaurar();
  }
}

export function lerEstatico(raizWeb: string, caminho: string): Estatico | undefined {
  const biblioteca = Object.hasOwn(BIBLIOTECAS, caminho) ? BIBLIOTECAS[caminho] : undefined;
  if (biblioteca) return { tipo: "text/javascript; charset=utf-8", conteudo: biblioteca() };
  const alvo = localizar(caminho);
  if (!alvo) return undefined;
  const arquivo = join(raizWeb, alvo.nome);
  if (!lstatSync(arquivo, { throwIfNoEntry: false })?.isFile()) return undefined;
  if (alvo.tipo.startsWith("image/")) return { tipo: alvo.tipo, conteudo: readFileSync(arquivo) };
  const conteudo = readFileSync(arquivo, "utf8");
  return {
    tipo: `${alvo.tipo}; charset=utf-8`,
    conteudo: alvo.tipo === "text/javascript" ? removerTipos(conteudo) : conteudo,
    ...(alvo.nome === "diagrama.html" ? { protecoes: PROTECOES_DO_DIAGRAMA } : {}),
  };
}
