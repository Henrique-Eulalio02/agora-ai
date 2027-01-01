export interface EstiloDeTexto {
  cor?: string;
  fonte?: string;
  tamanho?: number;
}

export const CORES = [
  { nome: "Vermelho", valor: "#ff8087" },
  { nome: "Laranja", valor: "#ffa657" },
  { nome: "Amarelo", valor: "#f2cc60" },
  { nome: "Verde", valor: "#6fdd8b" },
  { nome: "Ciano", valor: "#5ed4d8" },
  { nome: "Azul", valor: "#79b8ff" },
  { nome: "Roxo", valor: "#b49dfb" },
  { nome: "Rosa", valor: "#f692ce" },
  { nome: "Cinza", valor: "#a8a2b5" },
] as const;

export const FONTES = [
  { nome: "Arial", css: "Arial, Helvetica, sans-serif" },
  { nome: "Verdana", css: "Verdana, Geneva, sans-serif" },
  { nome: "Georgia", css: "Georgia, serif" },
  { nome: "Times New Roman", css: '"Times New Roman", Times, serif' },
  { nome: "Courier New", css: '"Courier New", Courier, monospace' },
] as const;

export const TAMANHO_PADRAO = 16;
export const TAMANHOS = [12, 14, 16, 18, 20, 24, 30, 36] as const;

const COR = /^#[0-9a-f]{6}$/i;
const TAMANHO = /^(\d{1,3})px$/;
const TAMANHO_MINIMO = 8;
const TAMANHO_MAXIMO = 96;

export function corValida(valor: string): string | undefined {
  return COR.test(valor) ? valor.toLowerCase() : undefined;
}

export function fonteValida(nome: string): string | undefined {
  return FONTES.find((fonte) => fonte.nome.toLowerCase() === nome.trim().toLowerCase())?.nome;
}

export function tamanhoValido(valor: string): number | undefined {
  const tamanho = Number(TAMANHO.exec(valor)?.[1]);
  return tamanho >= TAMANHO_MINIMO && tamanho <= TAMANHO_MAXIMO ? tamanho : undefined;
}

export function cssDaFonte(nome: string): string {
  return FONTES.find((fonte) => fonte.nome === nome)?.css ?? "inherit";
}

export function lerEstilo(declaracoes: string): EstiloDeTexto | undefined {
  const estilo: EstiloDeTexto = {};
  for (const declaracao of declaracoes.split(";")) {
    if (declaracao.trim() === "") continue;
    const separador = declaracao.indexOf(":");
    const propriedade = declaracao.slice(0, separador).trim().toLowerCase();
    const valor = declaracao.slice(separador + 1).trim();
    const cor = propriedade === "color" ? corValida(valor) : undefined;
    const fonte = propriedade === "font-family" ? fonteValida(valor) : undefined;
    const tamanho = propriedade === "font-size" ? tamanhoValido(valor) : undefined;
    if (cor === undefined && fonte === undefined && tamanho === undefined) return undefined;
    if (cor !== undefined) estilo.cor = cor;
    if (fonte !== undefined) estilo.fonte = fonte;
    if (tamanho !== undefined) estilo.tamanho = tamanho;
  }
  return Object.keys(estilo).length > 0 ? estilo : undefined;
}

export function escreverEstilo({ cor, fonte, tamanho }: EstiloDeTexto): string {
  return [
    cor === undefined ? "" : `color:${cor}`,
    fonte === undefined ? "" : `font-family:${fonte}`,
    tamanho === undefined ? "" : `font-size:${tamanho}px`,
  ]
    .filter((parte) => parte !== "")
    .join(";");
}
