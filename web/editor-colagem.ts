import { Fragment, Slice } from "/vendor/prosemirror.js";
import type { Mark, Node as No } from "/vendor/prosemirror.js";
import { esquema } from "./editor-esquema.ts";
import { markdownParaDocumento } from "./editor-markdown.ts";
import { fonteValida, TAMANHO_PADRAO, TAMANHOS } from "./estilos.ts";
import type { DeveColarComoTexto, FatiaDoMarkdown, PrepararHtmlColado } from "./tipos.ts";

const PROFUNDIDADE_MAXIMA = 150;
const COLUNAS_MAXIMAS = 200;
const CELULAS_ARTIFICIAIS_MAXIMAS = 20_000;
const FUNDO_DA_TELA = [26, 24, 31] as const;
const CONTRASTE_MINIMO = 4.5;
const SATURACAO_DE_TEXTO = 40;
const SATURACAO_DE_REALCE = 24;

const MARCA_DO_PROPRIO_EDITOR = "[data-pm-slice], [data-cor], [data-fonte], [data-tamanho]";
const DADOS_DE_ESTILO = ["data-cor", "data-fonte", "data-tamanho"];
const ATRIBUTOS_DO_PROPRIO_EDITOR: Record<string, string[]> = {
  ...Object.fromEntries(
    "p h1 h2 h3 h4 h5 h6 blockquote hr ul tbody table tr br strong em u s mark code".split(" ").map((tag) => [tag, []]),
  ),
  a: ["rel"],
  ol: ["start"],
  li: ["data-tarefa", "class"],
  pre: ["data-linguagem"],
  div: ["class"],
  th: ["align"],
  td: ["align"],
  span: [...DADOS_DE_ESTILO, "style"],
};
const CLASSES_DO_PROPRIO_EDITOR: Record<string, string> = { li: "tarefa", div: "tabela" };
const PERIGOSOS = "script, style, template, noscript, meta, link, iframe, object, embed";
const IGNORADOS = new Set(
  "script style template noscript head title meta link svg math iframe object embed button select textarea input colgroup col".split(
    " ",
  ),
);
const BLOCOS = new Set(
  (
    "html body p div section article aside header footer main nav figure figcaption address dl dt dd center " +
    "details summary form fieldset caption tbody thead tfoot tr td th"
  ).split(" "),
);
const PROTOCOLOS = new Set(["http:", "https:", "mailto:"]);
const CORES_DE_LINK = new Set(["#0000ee", "#0000ff", "#1155cc", "#0563c1", "#0066cc", "#0969da", "#551a8b"]);
const CORES_NOMEADAS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  red: "#ff0000",
  maroon: "#800000",
  green: "#008000",
  lime: "#00ff00",
  olive: "#808000",
  blue: "#0000ff",
  navy: "#000080",
  teal: "#008080",
  aqua: "#00ffff",
  cyan: "#00ffff",
  yellow: "#ffff00",
  orange: "#ffa500",
  purple: "#800080",
  fuchsia: "#ff00ff",
  magenta: "#ff00ff",
  pink: "#ffc0cb",
  brown: "#a52a2a",
};
const TAMANHOS_NOMEADOS: Record<string, number> = {
  "xx-small": 9,
  "x-small": 10,
  small: 13,
  medium: 16,
  large: 18,
  "x-large": 24,
  "xx-large": 32,
};
const TAMANHOS_DE_FONT = [10, 13, 16, 18, 24, 32, 48];

type Declaracoes = Map<string, string>;
type Regras = Map<string, Declaracoes>;

interface Estilo {
  negrito: boolean;
  italico: boolean;
  sublinhado: boolean;
  riscado: boolean;
  realce: boolean;
  codigo: boolean;
  preservar: boolean;
  cor?: string | undefined;
  fonte?: string | undefined;
  tamanho?: number | undefined;
  ligacao?: string | undefined;
}

interface Contexto {
  regras: Regras;
  orcamento: { celulas: number };
  estilo: Estilo;
  profundidade: number;
}

interface Entrada {
  nivel: number;
  numerada: boolean;
  inicio: number;
  tarefa: boolean | null;
  blocos: No[];
}

const ESTILO_INICIAL: Estilo = {
  negrito: false,
  italico: false,
  sublinhado: false,
  riscado: false,
  realce: false,
  codigo: false,
  preservar: false,
};

function lerDeclaracoes(texto: string, destino: Declaracoes = new Map()): Declaracoes {
  for (const declaracao of texto.split(";")) {
    const separador = declaracao.indexOf(":");
    if (separador < 0) continue;
    const propriedade = declaracao.slice(0, separador).trim().toLowerCase();
    const valor = declaracao.slice(separador + 1).replaceAll("!important", "").trim();
    if (propriedade === "font") lerFonteAbreviada(valor, destino);
    else destino.set(propriedade, valor);
  }
  return destino;
}

function lerFonteAbreviada(valor: string, destino: Declaracoes): void {
  const partes = /^(.*?)(\d*\.?\d+(?:px|pt|em|rem|%))(?:\s*\/\s*\S+)?\s+(.+)$/i.exec(valor);
  if (!partes) return;
  if (/\bbold\b|\b[6-9]00\b/i.test(partes[1]!)) destino.set("font-weight", "bold");
  if (/\bitalic\b/i.test(partes[1]!)) destino.set("font-style", "italic");
  destino.set("font-size", partes[2]!);
  destino.set("font-family", partes[3]!);
}

function semComentarios(css: string): string {
  const [primeiro, ...resto] = css.replaceAll("<!--", "").replaceAll("-->", "").split("/*");
  return primeiro + resto.map((parte) => parte.split("*/").slice(1).join("*/")).join("");
}

function lerRegras(documento: Document): Regras {
  const regras: Regras = new Map();
  for (const folha of Array.from(documento.querySelectorAll("style"))) {
    for (const regra of semComentarios(folha.textContent ?? "").split("}")) {
      const [seletores, declaracoes, sobra] = regra.split("{");
      if (declaracoes === undefined || sobra !== undefined) continue;
      for (const seletor of seletores!.split(",")) {
        const partes = /^([a-z][a-z0-9]*)?(\.[\w-]+)?$/i.exec(seletor.trim());
        const chave = `${partes?.[1]?.toLowerCase() ?? ""}${partes?.[2] ?? ""}`;
        if (chave !== "") regras.set(chave, lerDeclaracoes(declaracoes, new Map(regras.get(chave))));
      }
    }
  }
  return regras;
}

function declaracoesDe(elemento: Element, regras: Regras): Declaracoes {
  const tag = elemento.localName;
  const classes = (elemento.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
  const chaves = [tag, ...classes.map((classe) => `.${classe}`), ...classes.map((classe) => `${tag}.${classe}`)];
  const declaracoes: Declaracoes = new Map(chaves.flatMap((chave) => [...(regras.get(chave) ?? [])]));
  return lerDeclaracoes(elemento.getAttribute("style") ?? "", declaracoes);
}

type Cor = [number, number, number];

function lerCor(valor: string): Cor | undefined {
  const texto = valor.trim().toLowerCase();
  const nomeada = CORES_NOMEADAS[texto] ?? texto;
  const hexadecimal = /^#([0-9a-f]{3,8})$/.exec(nomeada)?.[1];
  if (hexadecimal) {
    const longo = hexadecimal.length < 6 ? hexadecimal.replace(/./g, "$&$&") : hexadecimal;
    if (longo.length === 8 && longo.endsWith("00")) return undefined;
    return [0, 2, 4].map((inicio) => Number.parseInt(longo.slice(inicio, inicio + 2), 16)) as Cor;
  }
  const funcao = /^(rgb|hsl)a?\(([^)]*)\)/.exec(nomeada);
  if (!funcao) return undefined;
  const partes = funcao[2]!.split(/[\s,/]+/).filter(Boolean);
  const [a, b, c] = partes.map((parte) => Number.parseFloat(parte));
  if (a === undefined || b === undefined || c === undefined) return undefined;
  if (partes[3] !== undefined && Number.parseFloat(partes[3]) === 0) return undefined;
  if (funcao[1] === "hsl") return deHsl(a, b / 100, c / 100);
  const escala = partes[0]!.endsWith("%") ? 2.55 : 1;
  return [a, b, c].map((canal) => Math.round(Math.min(255, canal * escala))) as Cor;
}

function deHsl(matiz: number, saturacao: number, luz: number): Cor {
  const canal = (deslocamento: number) => {
    const posicao = (deslocamento + matiz / 30) % 12;
    const amplitude = saturacao * Math.min(luz, 1 - luz);
    return Math.round(255 * (luz - amplitude * Math.max(-1, Math.min(posicao - 3, 9 - posicao, 1))));
  };
  return [canal(0), canal(8), canal(4)];
}

const saturacao = (cor: Cor) => Math.max(...cor) - Math.min(...cor);
const hexadecimal = (cor: Cor) => `#${cor.map((canal) => canal.toString(16).padStart(2, "0")).join("")}`;

function luminancia(cor: readonly number[]): number {
  const [r, g, b] = cor.map((canal) => {
    const fracao = canal / 255;
    return fracao <= 0.04045 ? fracao / 12.92 : ((fracao + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function legivel(cor: Cor): string {
  let atual = cor;
  const fundo = luminancia(FUNDO_DA_TELA) + 0.05;
  while ((luminancia(atual) + 0.05) / fundo < CONTRASTE_MINIMO) {
    atual = atual.map((canal) => Math.ceil(canal + (255 - canal) * 0.1)) as Cor;
  }
  return hexadecimal(atual);
}

function corDeTexto(valor: string, emLink: boolean): string | undefined {
  const cor = lerCor(valor);
  if (!cor || saturacao(cor) < SATURACAO_DE_TEXTO) return undefined;
  return emLink && CORES_DE_LINK.has(hexadecimal(cor)) ? undefined : legivel(cor);
}

function temRealce(fundo: string): boolean {
  const achada = /#[0-9a-f]{3,8}|(?:rgb|hsl)a?\([^)]*\)|[a-z]+/i.exec(fundo)?.[0] ?? "";
  const cor = lerCor(achada);
  return cor !== undefined && saturacao(cor) >= SATURACAO_DE_REALCE;
}

function emPixels(valor: string, herdado = TAMANHO_PADRAO): number | undefined {
  const texto = valor.trim().toLowerCase();
  if (texto === "smaller") return herdado / 1.2;
  if (texto === "larger") return herdado * 1.2;
  const medida = /^(\d*\.?\d+)(px|pt|em|rem|%)?$/.exec(texto);
  if (!medida) return TAMANHOS_NOMEADOS[texto];
  const numero = Number(medida[1]);
  const fatores: Record<string, number> = { px: 1, pt: 4 / 3, em: herdado, rem: TAMANHO_PADRAO, "%": herdado / 100 };
  const fator = fatores[medida[2] ?? ""];
  return fator === undefined || numero === 0 ? undefined : numero * fator;
}

function primeiraFamilia(valor: string): string | undefined {
  const nome = valor.split(",")[0]!.trim().replace(/^["']|["']$/g, "");
  return nome === "" || nome === "inherit" ? undefined : nome;
}

function enderecoPermitido(endereco: string): string | undefined {
  try {
    const url = new URL(endereco);
    return PROTOCOLOS.has(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function aplicarTag(elemento: Element, estilo: Estilo): void {
  const tag = elemento.localName;
  if (tag === "b" || tag === "strong") estilo.negrito = true;
  if (["i", "em", "cite", "var", "dfn"].includes(tag)) estilo.italico = true;
  if (tag === "u" || tag === "ins") estilo.sublinhado = true;
  if (["s", "strike", "del"].includes(tag)) estilo.riscado = true;
  if (tag === "mark") estilo.realce = true;
  if (["code", "kbd", "samp", "tt"].includes(tag)) estilo.codigo = true;
  if (tag === "a") estilo.ligacao = enderecoPermitido(elemento.getAttribute("href") ?? "") ?? estilo.ligacao;
  if (tag !== "font") return;
  const cor = elemento.getAttribute("color");
  const familia = elemento.getAttribute("face");
  const tamanho = Number(elemento.getAttribute("size"));
  if (cor) estilo.cor = corDeTexto(cor, estilo.ligacao !== undefined);
  if (familia) estilo.fonte = primeiraFamilia(familia);
  if (TAMANHOS_DE_FONT[tamanho - 1]) estilo.tamanho = TAMANHOS_DE_FONT[tamanho - 1];
}

function aplicarDeclaracoes(declaracoes: Declaracoes, estilo: Estilo, emBloco: boolean): void {
  const ler = (propriedade: string) => declaracoes.get(propriedade)?.toLowerCase();
  const peso = ler("font-weight");
  if (peso !== undefined) estilo.negrito = peso.startsWith("bold") || Number(peso) >= 600;
  const inclinacao = ler("font-style");
  if (inclinacao !== undefined) estilo.italico = /italic|oblique/.test(inclinacao);
  const decoracao = `${ler("text-decoration") ?? ""} ${ler("text-decoration-line") ?? ""}`;
  if (decoracao.includes("underline")) estilo.sublinhado = true;
  if (decoracao.includes("line-through")) estilo.riscado = true;
  const espacos = ler("white-space");
  if (espacos !== undefined) estilo.preservar = /^(pre|break-spaces)/.test(espacos);
  const cor = ler("color");
  if (cor !== undefined && cor !== "inherit") estilo.cor = corDeTexto(cor, estilo.ligacao !== undefined);
  const fundo = ler("background-color") ?? ler("background");
  if (fundo !== undefined && !emBloco && temRealce(fundo)) estilo.realce = true;
  const familia = declaracoes.get("font-family");
  if (familia !== undefined) estilo.fonte = primeiraFamilia(familia) ?? estilo.fonte;
  const tamanho = emPixels(ler("font-size") ?? "", estilo.tamanho);
  if (tamanho !== undefined) estilo.tamanho = tamanho;
}

function estaOculto(elemento: Element, declaracoes: Declaracoes): boolean {
  const ler = (propriedade: string) => declaracoes.get(propriedade)?.toLowerCase();
  return (
    elemento.hasAttribute("hidden") ||
    elemento.getAttribute("aria-hidden") === "true" ||
    ler("display") === "none" ||
    ler("visibility") === "hidden" ||
    ler("mso-hide") === "all" ||
    ler("mso-list") === "ignore" ||
    /^0(?:px|pt|em|%)?$/.test(ler("font-size") ?? "")
  );
}

function entrar(elemento: Element, contexto: Contexto): Contexto | undefined {
  const declaracoes = declaracoesDe(elemento, contexto.regras);
  if (estaOculto(elemento, declaracoes)) return undefined;
  const estilo = { ...contexto.estilo };
  const emBloco = BLOCOS.has(elemento.localName) || /^(h[1-6]|li|ul|ol|table|pre|blockquote)$/.test(elemento.localName);
  aplicarTag(elemento, estilo);
  aplicarDeclaracoes(declaracoes, estilo, emBloco);
  return { ...contexto, estilo, profundidade: contexto.profundidade + 1 };
}

function marcasDe(estilo: Estilo): Mark[] {
  const simples = (["negrito", "italico", "sublinhado", "riscado", "realce"] as const).filter((nome) => estilo[nome]);
  const marcas = simples.map((nome) => esquema.mark(nome));
  if (estilo.ligacao !== undefined) {
    marcas.push(esquema.mark("ligacao", { href: estilo.ligacao }));
    if (estilo.sublinhado) marcas.splice(marcas.findIndex((marca) => marca.type.name === "sublinhado"), 1);
  }
  if (estilo.codigo) marcas.push(esquema.mark("codigo"));
  else {
    if (estilo.cor !== undefined) marcas.push(esquema.mark("cor", { valor: estilo.cor }));
    if (estilo.fonte !== undefined) marcas.push(esquema.mark("fonte", { nome: estilo.fonte }));
    if (estilo.tamanho !== undefined) marcas.push(esquema.mark("tamanho", { valor: estilo.tamanho }));
  }
  return marcas.reduce<readonly Mark[]>((conjunto, marca) => marca.addToSet(conjunto), []) as Mark[];
}

const ehQuebra = (no: No | undefined) => no?.type.name === "quebra";

function apararLinha(linha: No[]): No[] {
  const aparada = [...linha];
  for (const [indice, espacos] of [
    [0, /^\s+/],
    [-1, /\s+$/],
  ] as const) {
    for (let no = aparada.at(indice); no; no = aparada.at(indice)) {
      const posicao = indice === 0 ? 0 : aparada.length - 1;
      const texto = no.text?.replace(espacos, "");
      if (texto === no.text && !ehQuebra(no)) break;
      if (texto) aparada[posicao] = esquema.text(texto, no.marks);
      else aparada.splice(posicao, 1);
    }
  }
  return aparada;
}

class Acumulador {
  blocos: No[] = [];
  private linha: No[] = [];
  private entradas: Entrada[] = [];

  escrever(texto: string, estilo: Estilo): void {
    this.fecharLista();
    const marcas = marcasDe(estilo);
    if (estilo.preservar) {
      texto
        .replaceAll("\u00a0", " ")
        .split(/\r\n?|\n/)
        .forEach((parte, posicao) => {
          if (posicao > 0) this.quebrar(marcas);
          if (parte !== "") this.linha.push(esquema.text(parte, marcas));
        });
      return;
    }
    let corrido = texto.replace(/[ \t\r\n\f\u00a0]+/g, " ");
    const anterior = this.linha.at(-1);
    if (!anterior || ehQuebra(anterior) || anterior.text?.endsWith(" ")) corrido = corrido.replace(/^ /, "");
    if (corrido !== "") this.linha.push(esquema.text(corrido, marcas));
  }

  quebrar(marcas: Mark[] = []): void {
    this.linha.push(esquema.node("quebra", null, undefined, marcas.filter((marca) => marca.type.name !== "codigo")));
  }

  fecharParagrafo(): void {
    let paragrafo: No[] = [];
    let quebras: No[] = [];
    const emitir = () => {
      const conteudo = apararLinha(paragrafo);
      if (conteudo.length > 0) this.blocos.push(esquema.node("paragrafo", null, conteudo));
      paragrafo = [];
    };
    for (const no of this.linha) {
      if (ehQuebra(no)) quebras.push(no);
      else if (quebras.length > 0 && no.text?.trim() === "") continue;
      else {
        if (quebras.length > 1) emitir();
        else paragrafo.push(...quebras);
        quebras = [];
        paragrafo.push(no);
      }
    }
    emitir();
    this.linha = [];
  }

  listar(entrada: Entrada): void {
    this.fecharParagrafo();
    this.entradas.push(entrada);
  }

  fecharLista(): void {
    if (this.entradas.length === 0) return;
    this.blocos.push(...montarListas(this.entradas));
    this.entradas = [];
  }

  adicionar(...blocos: No[]): void {
    this.fecharParagrafo();
    this.fecharLista();
    this.blocos.push(...blocos);
  }

  terminar(): No[] {
    this.adicionar();
    return this.blocos;
  }
}

function criarItem(entrada: Entrada, sublistas: No[]): No {
  const blocos = [...entrada.blocos, ...sublistas];
  if (blocos[0]?.type.name !== "paragrafo") blocos.unshift(esquema.node("paragrafo"));
  return esquema.node("item", { tarefa: entrada.tarefa }, blocos);
}

function montarListas(entradas: Entrada[]): No[] {
  const listas: No[] = [];
  let itens: No[] = [];
  let primeira = entradas[0]!;
  const base = primeira.nivel;
  const fechar = () => {
    const tipo = primeira.numerada ? "lista_numerada" : "lista";
    const atributos = primeira.numerada ? { inicio: primeira.inicio } : null;
    listas.push(esquema.node(tipo, atributos, itens));
    itens = [];
  };
  let posicao = 0;
  while (posicao < entradas.length) {
    const entrada = entradas[posicao]!;
    let fim = posicao + 1;
    while (fim < entradas.length && entradas[fim]!.nivel > Math.max(base, entrada.nivel)) fim++;
    if (entrada.numerada !== primeira.numerada) {
      fechar();
      primeira = entrada;
    }
    const filhas = entradas.slice(posicao + 1, fim);
    itens.push(criarItem(entrada, filhas.length > 0 ? montarListas(filhas) : []));
    posicao = fim;
  }
  fechar();
  return listas;
}

function lerBlocos(elemento: Element, contexto: Contexto): No[] {
  const acumulador = new Acumulador();
  lerFilhos(elemento, contexto, acumulador);
  return acumulador.terminar();
}

function emUmaLinha(blocos: No[]): No[] {
  const linha: No[] = [];
  const juntar = (no: No) => {
    if (!no.isTextblock) {
      no.forEach(juntar);
      return;
    }
    if (no.content.size === 0) return;
    if (linha.length > 0) linha.push(esquema.node("quebra"));
    if (no.type.name === "bloco_de_codigo") {
      no.textContent.split("\n").forEach((parte, posicao) => {
        if (posicao > 0) linha.push(esquema.node("quebra"));
        if (parte !== "") linha.push(esquema.text(parte, [esquema.mark("codigo")]));
      });
    } else no.forEach((filho) => linha.push(filho));
  };
  blocos.forEach(juntar);
  return linha;
}

function textoDeCodigo(elemento: Element, regras: Regras): string {
  let texto = "";
  const novaLinha = () => {
    if (texto !== "" && !texto.endsWith("\n")) texto += "\n";
  };
  const ler = (no: ChildNode, profundidade: number) => {
    if (no.nodeType === 3) texto += no.textContent;
    if (no.nodeType !== 1) return;
    const filho = no as Element;
    if (IGNORADOS.has(filho.localName) || estaOculto(filho, declaracoesDe(filho, regras))) return;
    if (filho.localName === "br") texto += "\n";
    const emBloco = /^(div|p|li|tr)$/.test(filho.localName);
    if (emBloco) novaLinha();
    if (profundidade > PROFUNDIDADE_MAXIMA) texto += filho.textContent;
    else for (const neto of Array.from(filho.childNodes)) ler(neto, profundidade + 1);
    if (emBloco) novaLinha();
  };
  for (const filho of Array.from(elemento.childNodes)) ler(filho, 0);
  return texto.replaceAll("\u00a0", " ").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
}

function lerCodigo(pre: Element, regras: Regras): No {
  const codigos = Array.from(pre.querySelectorAll("code"));
  const fontes = codigos.length > 0 ? codigos : [pre];
  const texto = fontes.map((fonte) => textoDeCodigo(fonte, regras)).join("\n");
  const classes = [pre, ...codigos].map((elemento) => elemento.getAttribute("class") ?? "").join(" ");
  const linguagem = pre.getAttribute("data-linguagem") ?? /\blang(?:uage)?-([\w+#.-]+)/.exec(classes)?.[1] ?? "";
  return esquema.node("bloco_de_codigo", { linguagem }, texto === "" ? [] : [esquema.text(texto)]);
}

function tarefaDoItem(item: Element): boolean | null {
  const declarada =
    item.getAttribute("aria-checked") ?? item.getAttribute("data-tarefa") ?? item.getAttribute("data-checked");
  if (declarada !== null) return declarada === "true";
  const caixa = Array.from(item.querySelectorAll('input[type="checkbox" i]')).find(
    (candidata) => candidata.closest("li") === item,
  );
  return caixa ? caixa.hasAttribute("checked") : null;
}

function coletarItens(lista: Element, contexto: Contexto, profundidade: number, entradas: Entrada[]): void {
  const numerada = lista.localName === "ol";
  const inicio = Number(lista.getAttribute("start") ?? 1);
  for (const filho of Array.from(lista.children)) {
    const interno = entrar(filho, contexto);
    if (!interno || interno.profundidade > PROFUNDIDADE_MAXIMA) continue;
    if (filho.localName === "ul" || filho.localName === "ol") {
      coletarItens(filho, interno, profundidade + 1, entradas);
      continue;
    }
    const tarefa = tarefaDoItem(filho);
    if (filho.getAttribute("role") === "checkbox") filho.querySelectorAll("img").forEach((imagem) => imagem.remove());
    const blocos = lerBlocos(filho, interno);
    if (blocos.length === 0 && tarefa === null) continue;
    const nivel = Number(filho.getAttribute("aria-level")) || profundidade;
    entradas.push({ nivel, numerada, inicio: Number.isInteger(inicio) ? inicio : 1, tarefa, blocos });
  }
}

const ehListaDoWord = (elemento: Element) => /mso-list\s*:[^;]*level\d/i.test(elemento.getAttribute("style") ?? "");

function entradaDoWord(elemento: Element, contexto: Contexto): Entrada {
  const nivel = Number(/level(\d+)/i.exec(elemento.getAttribute("style") ?? "")?.[1]);
  const marcador = Array.from(elemento.querySelectorAll("[style]")).find((candidato) =>
    /mso-list\s*:\s*ignore/i.test(candidato.getAttribute("style") ?? ""),
  );
  const ordem = /^[\s(]*(\d+|[a-hj-np-zA-HJ-NP-Z]|[ivxIVX]+)[.)]/.exec(marcador?.textContent ?? "")?.[1];
  const inicio = Number(ordem) || 1;
  return { nivel, numerada: ordem !== undefined, inicio, tarefa: null, blocos: lerBlocos(elemento, contexto) };
}

function medidaDaMescla(celula: Element, atributo: string, maximo: number): number {
  return Math.max(1, Math.min(maximo, Math.floor(Number(celula.getAttribute(atributo))) || 1));
}

function alinhamentoDaCelula(celula: Element, regras: Regras): string | null {
  const declarado = (
    declaracoesDe(celula, regras).get("text-align") ??
    celula.getAttribute("align") ??
    ""
  ).toLowerCase();
  return declarado === "center" || declarado === "right" ? declarado : null;
}

function montarGrade(linhas: Element[], contexto: Contexto): No[][] {
  const grade: (No | undefined)[][] = linhas.map(() => []);
  linhas.forEach((linha, y) => {
    let x = 0;
    for (const celula of Array.from(linha.children)) {
      const interno = entrar(celula, contexto);
      if (!interno) continue;
      while (grade[y]![x]) x++;
      let colunas = medidaDaMescla(celula, "colspan", Math.max(1, COLUNAS_MAXIMAS - x));
      let altura = medidaDaMescla(celula, "rowspan", linhas.length - y);
      if (colunas * altura - 1 > contexto.orcamento.celulas) colunas = altura = 1;
      contexto.orcamento.celulas -= colunas * altura - 1;
      const atributos = { cabecalho: y === 0, alinhamento: alinhamentoDaCelula(celula, contexto.regras) };
      const vazia = esquema.node("celula", atributos);
      for (let dy = 0; dy < altura; dy++) {
        for (let dx = 0; dx < colunas; dx++) grade[y + dy]![x + dx] = vazia;
      }
      grade[y]![x] = esquema.node("celula", atributos, emUmaLinha(lerBlocos(celula, interno)));
      x += colunas;
    }
  });
  return grade as No[][];
}

function completarGrade(grade: No[][], orcamento: Contexto["orcamento"]): No[] | undefined {
  const largura = grade.reduce((maior, linha) => Math.max(maior, linha.length), 0);
  const faltantes = grade.reduce((total, linha) => total + largura - linha.filter(Boolean).length, 0);
  if (faltantes > orcamento.celulas) return undefined;
  orcamento.celulas -= faltantes;
  if (largura === 0) return [];
  return grade.map((linha, y) =>
    esquema.node(
      "linha",
      null,
      Array.from({ length: largura }, (_, x) => linha[x] ?? esquema.node("celula", { cabecalho: y === 0 })),
    ),
  );
}

function paragrafosDasCelulas(grade: No[][]): No[] {
  const preenchidas = grade.flatMap((linha) => linha.filter((celula) => celula && celula.content.size > 0));
  return preenchidas.map((celula) => esquema.node("paragrafo", null, celula.content));
}

function lerTabela(tabela: Element, contexto: Contexto, acumulador: Acumulador): void {
  const poucasCelulas = tabela.querySelectorAll("td, th").length < 2 && !tabela.parentElement?.matches("div.tabela");
  const diagramacao = tabela.querySelector("table") !== null || poucasCelulas;
  if (diagramacao) {
    acumulador.adicionar();
    lerFilhos(tabela, contexto, acumulador);
    acumulador.adicionar();
    return;
  }
  for (const legenda of Array.from(tabela.children).filter((filho) => filho.localName === "caption")) {
    const interno = entrar(legenda, contexto);
    if (interno) acumulador.adicionar(...lerBlocos(legenda, interno));
  }
  const grade = montarGrade(Array.from(tabela.querySelectorAll("tr")), contexto);
  const linhas = completarGrade(grade, contexto.orcamento);
  if (!linhas) {
    for (const paragrafo of paragrafosDasCelulas(grade)) acumulador.adicionar(paragrafo);
  } else if (linhas.length > 0) acumulador.adicionar(esquema.node("tabela", null, linhas));
}

function lerElemento(elemento: Element, contexto: Contexto, acumulador: Acumulador): void {
  const tag = elemento.localName;
  if (IGNORADOS.has(tag)) return;
  const interno = entrar(elemento, contexto);
  if (!interno) return;
  if (interno.profundidade > PROFUNDIDADE_MAXIMA) {
    acumulador.escrever(elemento.textContent ?? "", interno.estilo);
    return;
  }
  const titulo = /^h([1-6])$/.exec(tag);
  if (ehListaDoWord(elemento)) acumulador.listar(entradaDoWord(elemento, interno));
  else if (titulo) {
    const conteudo = emUmaLinha(lerBlocos(elemento, interno));
    if (conteudo.length > 0) acumulador.adicionar(esquema.node("titulo", { nivel: Number(titulo[1]) }, conteudo));
  } else if (tag === "br") {
    if (!elemento.classList.contains("Apple-interchange-newline")) acumulador.quebrar(marcasDe(interno.estilo));
  } else if (tag === "img") {
    const alternativo = elemento.getAttribute("alt");
    if (alternativo) acumulador.escrever(alternativo, interno.estilo);
  } else if (tag === "ul" || tag === "ol" || tag === "menu") {
    const entradas: Entrada[] = [];
    coletarItens(elemento, interno, 1, entradas);
    if (entradas.length > 0) acumulador.adicionar(...montarListas(entradas));
  } else if (tag === "li") {
    const blocos = lerBlocos(elemento, interno);
    acumulador.listar({ nivel: 1, numerada: false, inicio: 1, tarefa: tarefaDoItem(elemento), blocos });
  } else if (tag === "blockquote") {
    const blocos = lerBlocos(elemento, interno);
    if (blocos.length > 0) acumulador.adicionar(esquema.node("citacao", null, blocos));
  } else if (tag === "pre") acumulador.adicionar(lerCodigo(elemento, interno.regras));
  else if (tag === "hr") acumulador.adicionar(esquema.node("regra"));
  else if (tag === "table") lerTabela(elemento, interno, acumulador);
  else if (BLOCOS.has(tag)) {
    acumulador.fecharParagrafo();
    lerFilhos(elemento, interno, acumulador);
    acumulador.fecharParagrafo();
  } else lerFilhos(elemento, interno, acumulador);
}

function lerFilhos(elemento: Element, contexto: Contexto, acumulador: Acumulador): void {
  for (const filho of Array.from(elemento.childNodes)) {
    if (filho.nodeType === 1) lerElemento(filho as Element, contexto, acumulador);
    if (filho.nodeType !== 3) continue;
    const texto = filho.textContent ?? "";
    if (contexto.estilo.preservar || texto.trim() !== "" || !/[\r\n]/.test(texto)) {
      acumulador.escrever(texto, contexto.estilo);
    }
  }
}

function maisUsado<Valor>(pesos: Map<Valor, number>): Valor | undefined {
  return [...pesos].sort((a, b) => b[1] - a[1])[0]?.[0];
}

function valorDaMarca(no: No, nome: string, atributo: string): unknown {
  return no.marks.find((marca) => marca.type.name === nome)?.attrs[atributo];
}

function padronizar(documento: No): No {
  const fontes = new Map<string | undefined, number>();
  const tamanhos = new Map<number | undefined, number>();
  const somar = <Chave>(pesos: Map<Chave, number>, chave: Chave, peso: number) =>
    pesos.set(chave, (pesos.get(chave) ?? 0) + peso);
  documento.descendants((no, _, pai) => {
    if (!no.isText || pai?.type.name === "titulo" || pai?.type.name === "bloco_de_codigo") return;
    if (no.marks.some((marca) => marca.type.name === "codigo")) return;
    somar(fontes, (valorDaMarca(no, "fonte", "nome") as string | undefined)?.toLowerCase(), no.text!.length);
    const tamanho = valorDaMarca(no, "tamanho", "valor") as number | undefined;
    somar(tamanhos, tamanho === undefined ? undefined : Math.round(tamanho * 10) / 10, no.text!.length);
  });
  const fontePadrao = maisUsado(fontes);
  const base = maisUsado(tamanhos) ?? TAMANHO_PADRAO;
  const ajustar = (marca: Mark, emTitulo: boolean): Mark | undefined => {
    const nome = marca.type.name;
    if (emTitulo && (nome === "tamanho" || nome === "negrito" || nome === "fonte")) return undefined;
    if (nome === "fonte") {
      const fonte = String(marca.attrs["nome"]);
      const valida = fonteValida(fonte);
      return fonte.toLowerCase() === fontePadrao || !valida ? undefined : esquema.mark("fonte", { nome: valida });
    }
    if (nome !== "tamanho") return marca;
    const proporcional = (Number(marca.attrs["valor"]) / base) * TAMANHO_PADRAO;
    const valor = [...TAMANHOS].sort((a, b) => Math.abs(a - proporcional) - Math.abs(b - proporcional))[0]!;
    return valor === TAMANHO_PADRAO ? undefined : esquema.mark("tamanho", { valor });
  };
  const refazer = (no: No, emTitulo: boolean): No => {
    const marcas = no.marks.flatMap((marca) => ajustar(marca, emTitulo) ?? []);
    if (no.isText) return no.mark(marcas);
    const filhos: No[] = [];
    no.forEach((filho) => filhos.push(refazer(filho, no.type.name === "titulo")));
    return no.type.create(no.attrs, Fragment.fromArray(filhos), marcas);
  };
  return refazer(documento, false);
}

const ENVELOPE_DE_ESTILO_DO_TEX = /^\{\\(?:display|text)style\s*([\s\S]*)\}$/;
const VISUAL_DO_MATHJAX =
  ".MathJax_Preview, .MathJax, .MathJax_Display, .MathJax_SVG, .MathJax_SVG_Display, .MathJax_CHTML, .mjx-chtml";
const IMAGEM_DE_FORMULA = 'img[alt^="{\\\\displaystyle"], img[alt^="{\\\\textstyle"]';
const FORMULAS_DA_MAIS_EXTERNA_A_MAIS_INTERNA = [
  ".mwe-math-element",
  'script[type^="math/tex"]',
  "mjx-container",
  ".katex",
  "math",
  IMAGEM_DE_FORMULA,
];

function limparTex(tex: string | null | undefined): string {
  const corrido = (tex ?? "").replace(/\s+/g, " ").trim();
  return (ENVELOPE_DE_ESTILO_DO_TEX.exec(corrido)?.[1] ?? corrido).trim();
}

function texDe(elemento: Element): string {
  const anotacao = elemento.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
  const comAtributo = elemento.matches("[alttext], [data-latex], [data-tex], img")
    ? elemento
    : elemento.querySelector("[alttext], [data-latex], [data-tex], img[alt]");
  const atributo = ["alttext", "data-latex", "data-tex", "alt"]
    .map((nome) => comAtributo?.getAttribute(nome))
    .find(Boolean);
  return limparTex(anotacao ?? atributo);
}

function linearizarMathml(no: Node): string {
  if (no.nodeType === 3) return (no.textContent ?? "").trim();
  if (no.nodeType !== 1) return "";
  const elemento = no as Element;
  if (["annotation", "annotation-xml"].includes(elemento.localName)) return "";
  const partes = Array.from(elemento.childNodes)
    .filter((filho) => filho.nodeType === 1 || filho.textContent?.trim())
    .map(linearizarMathml);
  const [base = "", primeiro = "", segundo = ""] = partes;
  switch (elemento.localName) {
    case "msup":
      return base + elevar(primeiro);
    case "msub":
      return base + rebaixar(primeiro);
    case "msubsup":
      return base + rebaixar(primeiro) + elevar(segundo);
    case "mfrac":
      return `(${base})/(${primeiro})`;
    case "msqrt":
      return `√(${partes.join("")})`;
    case "mroot":
      return `${elevar(primeiro)}√(${base})`;
    case "mtr":
      return `${partes.join(" ")}; `;
    default:
      return partes.join("");
  }
}

function textoVisivelDaFormula(elemento: Element): string {
  const mathml = elemento.localName === "math" ? elemento : elemento.querySelector("math");
  return (mathml && linearizarMathml(mathml)) || (elemento.textContent ?? "").trim();
}

function formulaEmBloco(elemento: Element): boolean {
  return (
    elemento.closest(".katex-display, [display='true']") !== null ||
    elemento.matches('[type*="mode=display"]') ||
    elemento.querySelector('math[display="block"], .mwe-math-fallback-image-display') !== null ||
    elemento.matches('math[display="block"], .mwe-math-fallback-image-display')
  );
}

function removerVisualDoMathjax(script: Element): void {
  while (script.previousElementSibling?.matches(VISUAL_DO_MATHJAX)) script.previousElementSibling.remove();
}

function substituirFormulas(pagina: Document): boolean {
  let achou = false;
  for (const seletor of FORMULAS_DA_MAIS_EXTERNA_A_MAIS_INTERNA) {
    for (const elemento of Array.from(pagina.body.querySelectorAll(seletor))) {
      if (!pagina.body.contains(elemento)) continue;
      const ehScript = elemento.localName === "script";
      const tex = ehScript ? limparTex(elemento.textContent) : texDe(elemento);
      const emBloco = formulaEmBloco(elemento);
      const cerca = emBloco ? "$$" : "$";
      const texto = tex ? `${cerca}${tex}${cerca}` : textoVisivelDaFormula(elemento);
      if (!texto) continue;
      if (ehScript) removerVisualDoMathjax(elemento);
      const novo = pagina.createElement(emBloco ? "div" : "span");
      novo.textContent = texto;
      elemento.replaceWith(novo);
      achou = true;
    }
  }
  return achou;
}

function alfabeto(normais: string, convertidos: string): Map<string, string> {
  const destinos = Array.from(convertidos);
  return new Map(Array.from(normais, (normal, posicao) => [normal, destinos[posicao]!]));
}

const SOBRESCRITOS = alfabeto(
  "0123456789+-−=()abcdefghijklmnoprstuvwxyzABDEGHIJKLMNOPRTUVW ",
  "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂ ",
);
const SUBSCRITOS = alfabeto("0123456789+-−=()aehijklmnoprstuvx ", "₀₁₂₃₄₅₆₇₈₉₊₋₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ ");
const JA_ELEVADO = /^[ºª°™®©¹²³\u2070-\u209f]+$/;

function ficaComoEsta(texto: string): boolean {
  return texto === "" || /^\[.*\]$/.test(texto) || JA_ELEVADO.test(texto);
}

function converter(texto: string, mapa: Map<string, string>, prefixo: string): string {
  const aparado = texto.trim();
  if (ficaComoEsta(aparado)) return texto;
  const caracteres = Array.from(aparado);
  if (caracteres.every((caractere) => mapa.has(caractere))) {
    return caracteres.map((caractere) => mapa.get(caractere)).join("");
  }
  return /[\p{L}\p{N}]/u.test(aparado) ? `${prefixo}(${aparado})` : texto;
}

const elevar = (texto: string) => converter(texto, SOBRESCRITOS, "^");
const rebaixar = (texto: string) => converter(texto, SUBSCRITOS, "_");

function textosDe(no: Node): Node[] {
  return no.nodeType === 3 ? [no] : Array.from(no.childNodes).flatMap(textosDe);
}

function converterElemento(elemento: Element, mapa: Map<string, string>, prefixo: string): void {
  const aparado = (elemento.textContent ?? "").trim();
  if (ficaComoEsta(aparado)) return;
  if (Array.from(aparado).every((caractere) => mapa.has(caractere))) {
    for (const no of textosDe(elemento)) {
      no.textContent = Array.from(no.textContent ?? "", (caractere) => mapa.get(caractere) ?? caractere).join("");
    }
    (elemento as HTMLElement).style?.removeProperty("font-size");
  } else if (/[\p{L}\p{N}]/u.test(aparado)) {
    elemento.prepend(`${prefixo}(`);
    elemento.append(")");
  }
}

function posicaoVertical(elemento: Element, regras: Regras): "super" | "sub" | undefined {
  if (elemento.localName === "sup") return "super";
  if (elemento.localName === "sub") return "sub";
  if (!["span", "font", "a"].includes(elemento.localName) || elemento.closest("sup, sub")) return undefined;
  const alinhamento = declaracoesDe(elemento, regras).get("vertical-align")?.toLowerCase();
  return alinhamento === "super" || alinhamento === "sub" ? alinhamento : undefined;
}

function converterSobrescritos(pagina: Document, regras: Regras): void {
  for (const elemento of Array.from(pagina.body.querySelectorAll("sup, sub, span, font, a")).reverse()) {
    const posicao = posicaoVertical(elemento, regras);
    if (posicao === "super") converterElemento(elemento, SOBRESCRITOS, "^");
    if (posicao === "sub") converterElemento(elemento, SUBSCRITOS, "_");
  }
}

function lerDocumento(pagina: Document): No | undefined {
  const regras = lerRegras(pagina);
  substituirFormulas(pagina);
  converterSobrescritos(pagina, regras);
  const orcamento = { celulas: CELULAS_ARTIFICIAIS_MAXIMAS };
  const contexto: Contexto = { regras, orcamento, estilo: ESTILO_INICIAL, profundidade: 0 };
  const acumulador = new Acumulador();
  lerElemento(pagina.body, contexto, acumulador);
  const blocos = acumulador.terminar();
  return blocos.length > 0 ? padronizar(esquema.node("doc", null, blocos)) : undefined;
}

function escaparHtml(texto: string): string {
  return texto.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function elementoHtml(tag: string, conteudo: string, atributos: Record<string, unknown> = {}): string {
  const escritos = Object.entries(atributos)
    .filter(([, valor]) => valor !== null && valor !== undefined && valor !== "")
    .map(([nome, valor]) => ` ${nome}="${escaparHtml(String(valor))}"`)
    .join("");
  return `<${tag}${escritos}>${conteudo}</${tag}>`;
}

const ELEMENTO_DA_MARCA: Record<string, (marca: Mark) => [string, Record<string, unknown>?]> = {
  ligacao: (marca) => ["a", { href: marca.attrs["href"] }],
  cor: (marca) => ["span", { "data-cor": marca.attrs["valor"] }],
  fonte: (marca) => ["span", { "data-fonte": marca.attrs["nome"] }],
  tamanho: (marca) => ["span", { "data-tamanho": marca.attrs["valor"] }],
  realce: () => ["mark"],
  negrito: () => ["strong"],
  italico: () => ["em"],
  sublinhado: () => ["u"],
  riscado: () => ["s"],
  codigo: () => ["code"],
};

function escreverHtml(no: No): string {
  if (no.isText || no.type.name === "quebra") {
    return no.marks.reduceRight(
      (interior, marca) => {
        const [tag, atributos] = ELEMENTO_DA_MARCA[marca.type.name]!(marca);
        return elementoHtml(tag, interior, atributos);
      },
      no.isText ? escaparHtml(no.text!) : "<br>",
    );
  }
  let filhos = "";
  no.forEach((filho) => (filhos += escreverHtml(filho)));
  switch (no.type.name) {
    case "paragrafo":
      return elementoHtml("p", filhos);
    case "titulo":
      return elementoHtml(`h${no.attrs["nivel"]}`, filhos);
    case "citacao":
      return elementoHtml("blockquote", filhos);
    case "bloco_de_codigo":
      return elementoHtml("pre", elementoHtml("code", filhos), { "data-linguagem": no.attrs["linguagem"] });
    case "regra":
      return "<hr>";
    case "lista":
      return elementoHtml("ul", filhos);
    case "lista_numerada":
      return elementoHtml("ol", filhos, { start: no.attrs["inicio"] === 1 ? null : no.attrs["inicio"] });
    case "item":
      return elementoHtml("li", filhos, { "data-tarefa": no.attrs["tarefa"] });
    case "tabela":
      return elementoHtml("table", elementoHtml("tbody", filhos));
    case "linha":
      return elementoHtml("tr", filhos);
    case "celula":
      return elementoHtml(no.attrs["cabecalho"] ? "th" : "td", filhos, { align: no.attrs["alinhamento"] });
    default:
      return filhos;
  }
}

const interpretarHtml = (html: string) => new DOMParser().parseFromString(prepararHtml(html), "text/html");

function atributoDoProprioEditor(elemento: Element, nome: string): boolean {
  if (nome === "data-pm-slice" || nome === "href" || nome === "src" || nome === "srcset") return true;
  if (nome.startsWith("on")) return true;
  if (!ATRIBUTOS_DO_PROPRIO_EDITOR[elemento.localName]?.includes(nome)) return false;
  const valor = elemento.getAttribute(nome);
  if (nome === "class") return valor === CLASSES_DO_PROPRIO_EDITOR[elemento.localName];
  if (nome === "rel") return valor === "noopener noreferrer";
  if (nome === "style") return DADOS_DE_ESTILO.some((dado) => elemento.hasAttribute(dado));
  return true;
}

function elementoDoProprioEditor(elemento: Element): boolean {
  if (elemento.matches(PERIGOSOS)) return true;
  const atributos = Array.from(elemento.attributes);
  const conhecido = ATRIBUTOS_DO_PROPRIO_EDITOR[elemento.localName] !== undefined;
  const temDado = elemento.localName !== "span" || DADOS_DE_ESTILO.some((dado) => elemento.hasAttribute(dado));
  return conhecido && temDado && atributos.every(({ name }) => atributoDoProprioEditor(elemento, name));
}

const veioDoProprioEditor = (pagina: Document) =>
  pagina.querySelector(MARCA_DO_PROPRIO_EDITOR) !== null &&
  Array.from(pagina.body.querySelectorAll("*")).every(elementoDoProprioEditor);

function limparHtmlProprio(pagina: Document): string {
  pagina.body.querySelectorAll(PERIGOSOS).forEach((elemento) => elemento.remove());
  for (const elemento of Array.from(pagina.body.querySelectorAll("*"))) {
    for (const { name } of Array.from(elemento.attributes)) {
      const proibido = name.startsWith("on") || name === "src" || name === "srcset";
      const destinoProibido = name === "href" && !enderecoPermitido(elemento.getAttribute(name) ?? "");
      if (proibido || destinoProibido) elemento.removeAttribute(name);
    }
  }
  return pagina.body.innerHTML;
}

export const prepararHtml: PrepararHtmlColado = (html) => {
  const pagina = interpretarHtml(html);
  if (veioDoProprioEditor(pagina)) return limparHtmlProprio(pagina);
  const documento = lerDocumento(pagina);
  return documento ? escreverHtml(documento) : "";
};

const FONTE_MONOESPACADA = /mono|consolas|menlo|monaco|courier|source code|fira code/i;
const BLOCO_DE_MARKDOWN = /^(?:#{1,6}\s|\s*[-*+]\s|\s*\d{1,9}[.)]\s|>\s?|```|~~~|\|.*\|\s*$)/m;
const MARKDOWN_EM_LINHA =
  /\*\*[^\s*][^*\n]*\*\*|\[[^\]\n]+\]\([^)\s]+\)|\[\[[^\]\n]+\]\]|`[^`\n]+`|==[^\s=][^=\n]*==|~~[^~\n]+~~|(?<![\p{L}\p{N}*])\*[^\s*][^*\n]*\*(?![\p{L}\p{N}*])/u;

function ehCodigoColorido(pagina: Document): boolean {
  const [raiz, outra] = Array.from(pagina.body.children).filter((filho) => !["meta", "br"].includes(filho.localName));
  if (!raiz || outra || raiz.localName !== "div") return false;
  const declaracoes = lerDeclaracoes(raiz.getAttribute("style") ?? "");
  return (
    FONTE_MONOESPACADA.test(declaracoes.get("font-family") ?? "") &&
    (declaracoes.get("white-space") ?? "").startsWith("pre") &&
    Array.from(raiz.querySelectorAll("*")).every((filho) => ["div", "span", "br"].includes(filho.localName))
  );
}

function semFormatacao(documento: No): boolean {
  let simples = true;
  documento.descendants((no) => {
    if (!["paragrafo", "text", "quebra"].includes(no.type.name) || no.marks.length > 0) simples = false;
    return simples;
  });
  return simples;
}

export const deveColarComoTexto: DeveColarComoTexto = (html, texto, tipos) => {
  if (texto !== "" && tipos.includes("vscode-editor-data")) return true;
  if (html.trim() === "") return true;
  const pagina = interpretarHtml(html);
  if (veioDoProprioEditor(pagina)) return false;
  if (texto === "") return false;
  if (ehCodigoColorido(pagina)) return true;
  if (substituirFormulas(pagina)) return false;
  const documento = lerDocumento(pagina);
  if (!documento) return true;
  return semFormatacao(documento) && (BLOCO_DE_MARKDOWN.test(texto) || MARKDOWN_EM_LINHA.test(texto));
};

export const fatiaDoMarkdown: FatiaDoMarkdown = (texto) => {
  const normalizado = texto.replace(/\r\n?/g, "\n");
  const documento = markdownParaDocumento(normalizado);
  const primeiro = documento.firstChild!;
  if (documento.childCount > 1 || primeiro.type.name !== "paragrafo") return new Slice(documento.content, 0, 0);
  const antes = /^[ \t]*/.exec(normalizado)![0];
  const resto = normalizado.slice(antes.length);
  const depois = /[ \t]*$/.exec(resto)![0];
  const miolo = markdownParaDocumento(resto.slice(0, resto.length - depois.length)).firstChild!;
  const bordas = [antes, depois].map((espacos) => (espacos ? Fragment.from(esquema.text(espacos)) : Fragment.empty));
  const conteudo = bordas[0]!.append(miolo.content).append(bordas[1]!);
  return new Slice(Fragment.from(miolo.copy(conteudo)), 1, 1);
};

const CERCA = /^ {0,3}(?:```|~~~)/m;
const SINAIS_CLAROS_DE_MARKDOWN = [
  CERCA,
  /^#{1,6}[ \t]+\S/m,
  /^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+\S/m,
  /^\|?[ \t]*:?-{3,}:?[ \t]*\|[ \t|:-]*$/m,
  /\[[^\]\n]+\]\((?:https?:|mailto:)[^)\s]*\)|\[\[[^\]\n]+\]\]/,
  /\*\*(?=[^\s*])[^*\n]*(?<=[^\s*])\*\*/,
];
const TRECHOS_DE_CODIGO = /^ {0,3}(```|~~~)[\s\S]*?(?:^ {0,3}\1.*$|(?![\s\S]))|`[^`\n]*`/gm;
const ESCAPE_OU_ENTIDADE = /\\[!-/:-@[-`{-~]|&#?\w+;/;
const ABERTURAS_DE_CODIGO = [
  /^\s*(?:async\s+)?def\s+\w+\s*\(/,
  /^\s*class\s+\w+\s*(?:[({].*)?[:{]\s*$/,
  /^\s*from\s+[\w.]+\s+import\s/,
  /^\s*import\s+(?:[\w.]+(?:\s+as\s+\w+)?;?\s*$|.*\sfrom\s+["']|["'{*])/,
  /^\s*(?:export\s+)?(?:const|let|var)\s+[\w{[].*=/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\b.*\(|interface\s+\w+.*\{|type\s+\w+.*=)/,
  /^\s*(?:pub\s+)?(?:fn|func)\s.*\(/,
  /^\s*(?:public|private|protected)\s+[\w<>[\]]+.*[({;=]/,
  /^\s*#(?:include\b|!\/)/,
  /^\s*(?:if|for|while|switch)\s*\(.*\)\s*\{?\s*$/,
  /^\s*(?:SELECT\s.+|INSERT INTO\s|UPDATE\s+\w+\s+SET\s|CREATE TABLE\s)/,
  /^\s*(?:\$\s|sudo\s|(?:npm|npx|pnpm|yarn|pip|docker|git)\s+(?:install|i|run|clone|commit|push|pull|checkout|add)\b)/,
  /^\s*<\/?[a-z][\w-]*(?:\s[^<>]*)?\/?>\s*$/,
];
const LINHAS_DE_CODIGO = [
  /[{}]\s*$/,
  /[=()[\]].*;\s*$/,
  /^\s*[}\])]+[;,]?\s*$/,
  /^\s*[\w.[\]]+\s*[-+*/]?=\s*\S/,
  /^(?: {2,}|\t)(?![-*+]\s|\d+[.)]\s)\S/,
];
const PROPORCAO_MINIMA_DE_CODIGO = 0.25;

function ehJson(texto: string): boolean {
  if (!/^\s*[{[]/.test(texto)) return false;
  try {
    JSON.parse(texto);
    return true;
  } catch {
    return false;
  }
}

function pareceCodigo(texto: string): boolean {
  if (CERCA.test(texto)) return false;
  if (ehJson(texto)) return true;
  const linhas = texto.split("\n").filter((linha) => linha.trim() !== "");
  const aberturas = linhas.filter((linha) => ABERTURAS_DE_CODIGO.some((padrao) => padrao.test(linha)));
  const deCodigo = linhas.filter((linha) =>
    [...ABERTURAS_DE_CODIGO, ...LINHAS_DE_CODIGO].some((padrao) => padrao.test(linha)),
  );
  const proporcao = deCodigo.length / linhas.length;
  return proporcao >= PROPORCAO_MINIMA_DE_CODIGO && (aberturas.length > 0 || (deCodigo.length > 1 && proporcao >= 0.5));
}

function pareceMarkdown(texto: string): boolean {
  if (!SINAIS_CLAROS_DE_MARKDOWN.some((sinal) => sinal.test(texto))) return false;
  return !ESCAPE_OU_ENTIDADE.test(texto.replace(TRECHOS_DE_CODIGO, ""));
}

function fatiaLiteral(texto: string): Slice {
  if (texto === "") return Slice.empty;
  const blocos = texto.split(/\n(?:[ \t]*\n)+/).filter((bloco) => bloco.trim() !== "");
  const paragrafos = (blocos.length > 0 ? blocos : [texto]).map((bloco) => {
    const linhas = bloco.replace(/^\n+|\n+$/g, "").split("\n");
    const conteudo = linhas.flatMap((linha, posicao) => [
      ...(posicao > 0 ? [esquema.node("quebra")] : []),
      ...(linha === "" ? [] : [esquema.text(linha)]),
    ]);
    return esquema.node("paragrafo", null, conteudo);
  });
  return new Slice(Fragment.fromArray(paragrafos), 1, 1);
}

function fatiaDeCodigo(texto: string, linguagem: string): Slice {
  const bloco = esquema.node("bloco_de_codigo", { linguagem }, [esquema.text(texto)]);
  return new Slice(Fragment.from(bloco), 0, 0);
}

function modoDoEditor(dadosDoEditor: string): string {
  try {
    const modo: unknown = JSON.parse(dadosDoEditor)?.mode;
    return typeof modo === "string" && modo !== "plaintext" ? modo : "";
  } catch {
    return "";
  }
}

export function fatiaDoTextoColado({
  html,
  texto,
  dadosDoEditor,
}: {
  html: string;
  texto: string;
  dadosDoEditor: string;
}): Slice {
  const normalizado = texto.replace(/\r\n?/g, "\n");
  const variasLinhas = normalizado.includes("\n");
  const deEditorDeCodigo = dadosDoEditor !== "" || (html.trim() !== "" && ehCodigoColorido(interpretarHtml(html)));
  if (deEditorDeCodigo) {
    const modo = modoDoEditor(dadosDoEditor);
    if (modo === "markdown") return fatiaDoMarkdown(normalizado);
    return variasLinhas ? fatiaDeCodigo(normalizado, modo) : fatiaLiteral(normalizado);
  }
  if (variasLinhas && pareceCodigo(normalizado)) return fatiaDeCodigo(normalizado, "");
  return pareceMarkdown(normalizado) ? fatiaDoMarkdown(normalizado) : fatiaLiteral(normalizado);
}
