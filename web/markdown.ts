import { Hooks, lexer } from "/vendor/marked.js";
import type { MarkedOptions, Token, Tokens } from "/vendor/marked.js";
import type {
  ContarPalavras,
  DocumentoMarkdown,
  ElementoMarkdown,
  InterpretarMarkdown,
  NoMarkdown,
  TextoVisivel,
  TituloSumario,
} from "./tipos.ts";
import { escreverEstilo, lerEstilo } from "./estilos.ts";

const TAMANHO_MAXIMO = 1_000_000;
const PROFUNDIDADE_MAXIMA = 100;
const PROTOCOLOS_PERMITIDOS = new Set(["http:", "https:", "mailto:"]);

const NOMES_LATIN1 = (
  "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 " +
  "acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml " +
  "Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde " +
  "Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig " +
  "ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide " +
  "oslash ugrave uacute ucirc uuml yacute thorn yuml"
).split(" ");

const OUTRAS_ENTIDADES =
  "amp & lt < gt > quot \" apos ' ndash – mdash — lsquo ‘ rsquo ’ sbquo ‚ ldquo “ rdquo ” bdquo „ " +
  "dagger † Dagger ‡ bull • hellip … permil ‰ prime ′ Prime ″ lsaquo ‹ rsaquo › euro € trade ™ " +
  "larr ← uarr ↑ rarr → darr ↓ harr ↔ lArr ⇐ uArr ⇑ rArr ⇒ dArr ⇓ hArr ⇔ " +
  "forall ∀ part ∂ exist ∃ empty ∅ nabla ∇ isin ∈ notin ∉ prod ∏ sum ∑ minus − lowast ∗ radic √ " +
  "prop ∝ infin ∞ and ∧ or ∨ cap ∩ cup ∪ int ∫ sim ∼ asymp ≈ ne ≠ equiv ≡ le ≤ ge ≥ sub ⊂ sup ⊃ " +
  "sube ⊆ supe ⊇ oplus ⊕ otimes ⊗ sdot ⋅ loz ◊ spades ♠ clubs ♣ hearts ♥ diams ♦ " +
  "Alpha Α Beta Β Gamma Γ Delta Δ Epsilon Ε Zeta Ζ Eta Η Theta Θ Iota Ι Kappa Κ Lambda Λ Mu Μ Nu Ν " +
  "Xi Ξ Omicron Ο Pi Π Rho Ρ Sigma Σ Tau Τ Upsilon Υ Phi Φ Chi Χ Psi Ψ Omega Ω " +
  "alpha α beta β gamma γ delta δ epsilon ε zeta ζ eta η theta θ iota ι kappa κ lambda λ mu μ nu ν " +
  "xi ξ omicron ο pi π rho ρ sigmaf ς sigma σ tau τ upsilon υ phi φ chi χ psi ψ omega ω";

function montarTabelaDeEntidades(): Map<string, string> {
  const tabela = new Map(NOMES_LATIN1.map((nome, posicao) => [nome, String.fromCodePoint(160 + posicao)]));
  const pares = OUTRAS_ENTIDADES.split(" ");
  for (let posicao = 0; posicao < pares.length; posicao += 2) {
    tabela.set(pares[posicao]!, pares[posicao + 1]!);
  }
  return tabela;
}

const ENTIDADES = montarTabelaDeEntidades();

function caractereDoCodigo(codigo: number): string {
  const substituto = codigo >= 0xd800 && codigo <= 0xdfff;
  if (codigo === 0 || codigo > 0x10ffff || substituto) return "\ufffd";
  return String.fromCodePoint(codigo);
}

function decodificarEntidades(texto: string): string {
  return texto.replace(
    /&(?:#[xX]([0-9a-fA-F]{1,6})|#([0-9]{1,7})|([a-zA-Z][a-zA-Z0-9]*));/g,
    (original: string, hexadecimal?: string, decimal?: string, nome?: string) => {
      if (hexadecimal) return caractereDoCodigo(Number.parseInt(hexadecimal, 16));
      if (decimal) return caractereDoCodigo(Number.parseInt(decimal, 10));
      return ENTIDADES.get(nome ?? "") ?? original;
    },
  );
}

const LIGACAO_NO_INICIO = /^\[\[([^[\]\n|]+?)(?:\\?\|([^[\]\n]*))?\]\]/;
const LIGACOES_NO_TEXTO = /\[\[([^[\]\n]+)\]\]/g;

const ALCANCE_DO_REALCE = 2000;
const LETRA_NUMERO_OU_IGUAL = /[\p{L}\p{N}=]/u;
const ESPACO_OU_IGUAL = /[\s=]/;

function fimDoCodigo(texto: string, inicio: number): number {
  let depois = inicio;
  while (texto[depois] === "`") depois++;
  const crases = depois - inicio;
  for (const achado of texto.slice(depois).matchAll(/`+/g)) {
    if (achado[0].length === crases) return depois + achado.index + crases;
  }
  return depois;
}

function fechoDoRealce(texto: string): number | undefined {
  const limite = Math.min(texto.length, ALCANCE_DO_REALCE);
  let posicao = 2;
  while (posicao < limite) {
    if (texto[posicao] === "\\") posicao += 2;
    else if (texto[posicao] === "`") posicao = fimDoCodigo(texto, posicao);
    else if (
      texto.startsWith("==", posicao) &&
      !ESPACO_OU_IGUAL.test(texto[posicao - 1]!) &&
      !LETRA_NUMERO_OU_IGUAL.test(texto[posicao + 2] ?? "")
    ) {
      return posicao;
    } else posicao++;
  }
  return undefined;
}

function lerRealce(
  this: { lexer: { inlineTokens: (texto: string) => Token[] } },
  texto: string,
  anteriores: Token[],
): Tokens.Generic | undefined {
  if (!texto.startsWith("==") || ESPACO_OU_IGUAL.test(texto[2] ?? " ")) return undefined;
  if (LETRA_NUMERO_OU_IGUAL.test(anteriores.at(-1)?.raw.at(-1) ?? "")) return undefined;
  const fecho = fechoDoRealce(texto);
  if (fecho === undefined) return undefined;
  const tokens = this.lexer.inlineTokens(texto.slice(2, fecho));
  return { type: "realce", raw: texto.slice(0, fecho + 2), tokens };
}

function opcoesDoLexer(): MarkedOptions {
  const hooks = new Hooks();
  hooks.emStrongMask = (texto) =>
    texto.replace(LIGACOES_NO_TEXTO, (_, conteudo: string) => `[[${"a".repeat(conteudo.length)}]]`);
  return {
    gfm: true,
    hooks,
    extensions: {
      renderers: {},
      childTokens: {},
      startInline: [(texto) => texto.indexOf("[["), (texto) => texto.indexOf("==")],
      inline: [
        lerRealce,
        (texto) => {
          const achado = LIGACAO_NO_INICIO.exec(texto);
          const titulo = decodificarEntidades(achado?.[1] ?? "").trim();
          if (!achado || !titulo) return undefined;
          const rotulo = decodificarEntidades(achado[2] ?? "").trim() || titulo;
          return { type: "ligacao", raw: achado[0], titulo, rotulo };
        },
      ],
    },
  };
}

interface Contexto {
  profundidade: number;
  dentroDeLink: boolean;
  paraEdicao: boolean;
}

function criarElemento(
  tag: string,
  filhos: NoMarkdown[] = [],
  atributos: Record<string, string> = {},
): ElementoMarkdown {
  return { tag, atributos, filhos };
}

function textoPlano(nos: NoMarkdown[]): string {
  return nos.map((no) => (typeof no === "string" ? no : textoPlano(no.filhos))).join("");
}

function juntarTextos(nos: NoMarkdown[]): NoMarkdown[] {
  const juntos: NoMarkdown[] = [];
  for (const no of nos) {
    if (no === "") continue;
    const ultimo = juntos.at(-1);
    if (typeof no === "string" && typeof ultimo === "string") juntos[juntos.length - 1] = ultimo + no;
    else juntos.push(no);
  }
  return juntos;
}

const ABERTURA = /^<(b|strong|i|em|s|strike|del|u|mark|span)(\s[^>]*)?>$/i;
const FECHAMENTO = /^<\/(b|strong|i|em|s|strike|del|u|mark|span)\s*>$/i;
const ESTILO_DO_SPAN = /^\s+style\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')\s*$/i;
const QUEBRA = /^<br\s*\/?>$/i;
const SO_QUEBRAS = /^(?:\s*<br\s*\/?>)+\s*$/i;
const TAG_EQUIVALENTE: Record<string, string> = { b: "strong", i: "em", s: "del", strike: "del" };

interface Par {
  fecho: number;
  tag: string;
  atributos: Record<string, string>;
}

interface Abertura {
  posicao: number;
  nome: string;
  atributos: Record<string, string> | undefined;
}

function atributosPermitidos(nome: string, resto: string): Record<string, string> | undefined {
  if (nome !== "span") return resto.trim() === "" ? {} : undefined;
  const declarado = ESTILO_DO_SPAN.exec(resto);
  const estilo = declarado && lerEstilo(decodificarEntidades(declarado[1] ?? declarado[2] ?? ""));
  return estilo ? { style: escreverEstilo(estilo) } : undefined;
}

function parearTags(tokens: Token[]): Map<number, Par> {
  const pares = new Map<number, Par>();
  const abertas: Abertura[] = [];
  const quantas = new Map<string, number>();
  tokens.forEach((token, posicao) => {
    if (token.type !== "html" || (token as Tokens.HTML).block) return;
    const abertura = ABERTURA.exec(token.raw);
    if (abertura) {
      if (token.raw.endsWith("/>")) return;
      const nome = abertura[1]!.toLowerCase();
      abertas.push({ posicao, nome, atributos: atributosPermitidos(nome, abertura[2] ?? "") });
      quantas.set(nome, (quantas.get(nome) ?? 0) + 1);
      return;
    }
    const nome = FECHAMENTO.exec(token.raw)?.[1]?.toLowerCase();
    if (nome === undefined || !quantas.get(nome)) return;
    let aberta: Abertura;
    do {
      aberta = abertas.pop()!;
      quantas.set(aberta.nome, quantas.get(aberta.nome)! - 1);
    } while (aberta.nome !== nome);
    if (aberta.atributos === undefined) return;
    const tag = TAG_EQUIVALENTE[nome] ?? nome;
    pares.set(aberta.posicao, { fecho: posicao, tag, atributos: aberta.atributos });
  });
  return pares;
}

function converterTrecho(
  tokens: Token[],
  pares: Map<number, Par>,
  inicio: number,
  fim: number,
  contexto: Contexto,
): NoMarkdown[] {
  if (contexto.profundidade > PROFUNDIDADE_MAXIMA) throw new RangeError("Aninhamento excessivo");
  const interno = { ...contexto, profundidade: contexto.profundidade + 1 };
  const nos: NoMarkdown[] = [];
  for (let posicao = inicio; posicao < fim; posicao++) {
    const par = pares.get(posicao);
    if (!par) {
      nos.push(...converterToken(tokens[posicao]!, interno));
      continue;
    }
    const filhos = converterTrecho(tokens, pares, posicao + 1, par.fecho, interno);
    nos.push(criarElemento(par.tag, filhos, { ...par.atributos }));
    posicao = par.fecho;
  }
  const juntos = juntarTextos(nos);
  return contexto.paraEdicao ? juntos : quebrarLinhas(juntos);
}

function converterTokens(tokens: Token[], contexto: Contexto): NoMarkdown[] {
  return converterTrecho(tokens, parearTags(tokens), 0, tokens.length, contexto);
}

function quebrarLinhas(nos: NoMarkdown[]): NoMarkdown[] {
  const quebrados = nos.flatMap((no, posicao) => {
    if (typeof no !== "string") return [no];
    const anterior = nos[posicao - 1];
    const aposQuebra = typeof anterior === "object" && anterior.tag === "br";
    const linhas = (aposQuebra ? no.replace(/^\n/, "") : no).split("\n");
    return linhas.flatMap((linha, indice) => (indice > 0 ? [criarElemento("br"), linha] : [linha]));
  });
  return juntarTextos(quebrados);
}

function enderecoPermitido(endereco: string): string | undefined {
  try {
    const url = new URL(decodificarEntidades(endereco));
    return PROTOCOLOS_PERMITIDOS.has(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function criarLink(endereco: string, filhos: NoMarkdown[], contexto: Contexto): NoMarkdown[] {
  const href = enderecoPermitido(endereco);
  if (!href || contexto.dentroDeLink) return filhos;
  return [criarElemento("a", filhos, { href, target: "_blank", rel: "noopener noreferrer" })];
}

function converterLink(token: Tokens.Link, contexto: Contexto): NoMarkdown[] {
  if (!enderecoPermitido(token.href)) return [token.raw];
  if (contexto.paraEdicao) {
    if (!/^[[<]/.test(token.raw)) return converterTokens(token.tokens, { ...contexto, dentroDeLink: true });
  }
  const filhos = converterTokens(token.tokens, { ...contexto, dentroDeLink: true });
  return criarLink(token.href, filhos, contexto);
}

function converterImagem(token: Tokens.Image, contexto: Contexto): NoMarkdown[] {
  if (contexto.paraEdicao) return [token.raw];
  const alternativo = token.tokens
    ? textoPlano(converterTokens(token.tokens, { ...contexto, dentroDeLink: true }))
    : decodificarEntidades(token.text);
  return criarLink(token.href, [alternativo || decodificarEntidades(token.href)], contexto);
}

function converterLigacao(token: Tokens.Generic, contexto: Contexto): NoMarkdown[] {
  if (contexto.paraEdicao) return [token.raw];
  const rotulo = String(token["rotulo"]);
  if (contexto.dentroDeLink) return [rotulo];
  return [{ ...criarElemento("a", [rotulo]), notaLigada: String(token["titulo"]) }];
}

function converterCodigo({ text, lang, codeBlockStyle }: Tokens.Code): ElementoMarkdown {
  const linguagem: Record<string, string> = lang ? { "data-linguagem": lang } : {};
  const conteudo = codeBlockStyle !== "indented" && text.endsWith("\n") ? text.slice(0, -1) : text;
  return criarElemento("pre", [criarElemento("code", [conteudo])], linguagem);
}

function converterItem(item: Tokens.ListItem, contexto: Contexto): ElementoMarkdown {
  const filhos = converterTokens(item.tokens, contexto);
  if (!item.task) return criarElemento("li", filhos);
  const marcada: Record<string, string> = item.checked ? { checked: "" } : {};
  const caixa = criarElemento("input", [], { type: "checkbox", disabled: "", ...marcada });
  return criarElemento("li", [caixa, ...filhos], { class: "tarefa" });
}

function converterLista(lista: Tokens.List, contexto: Contexto): ElementoMarkdown {
  const itens = lista.items.map((item) => converterItem(item, contexto));
  if (!lista.ordered) return criarElemento("ul", itens);
  const inicio: Record<string, string> =
    typeof lista.start === "number" && lista.start !== 1 ? { start: String(lista.start) } : {};
  return criarElemento("ol", itens, inicio);
}

function converterLinha(tag: "th" | "td", celulas: Tokens.TableCell[], contexto: Contexto): ElementoMarkdown {
  return criarElemento(
    "tr",
    celulas.map((celula) => {
      const alinhamento: Record<string, string> = celula.align ? { align: celula.align } : {};
      return criarElemento(tag, converterTokens(celula.tokens, contexto), alinhamento);
    }),
  );
}

function converterTabela(tabela: Tokens.Table, contexto: Contexto): ElementoMarkdown {
  const partes = [criarElemento("thead", [converterLinha("th", tabela.header, contexto)])];
  if (tabela.rows.length > 0) {
    const linhas = tabela.rows.map((linha) => converterLinha("td", linha, contexto));
    partes.push(criarElemento("tbody", linhas));
  }
  return criarElemento("div", [criarElemento("table", partes)], { class: "tabela" });
}

function converterToken(token: Token, contexto: Contexto): NoMarkdown[] {
  const filhos = () => converterTokens((token as Tokens.Generic).tokens ?? [], contexto);
  switch (token.type) {
    case "paragraph":
      return [criarElemento("p", filhos())];
    case "heading":
      return [criarElemento(`h${(token as Tokens.Heading).depth}`, filhos())];
    case "blockquote":
      return [criarElemento("blockquote", filhos())];
    case "strong":
    case "em":
    case "del":
      return [criarElemento(token.type, filhos())];
    case "realce":
      return [criarElemento("mark", filhos())];
    case "text":
      return (token as Tokens.Text).tokens ? filhos() : [decodificarEntidades((token as Tokens.Text).text)];
    case "escape":
      return [(token as Tokens.Escape).text];
    case "code":
      return [converterCodigo(token as Tokens.Code)];
    case "codespan":
      return [criarElemento("code", [(token as Tokens.Codespan).text])];
    case "html": {
      const html = token as Tokens.HTML;
      if (!html.block) return [QUEBRA.test(html.raw) ? criarElemento("br") : html.raw];
      if (!SO_QUEBRAS.test(html.raw)) return [criarElemento("pre", [html.raw.replace(/\n+$/, "")])];
      return [criarElemento("p", Array.from(html.raw.matchAll(/<br/gi), () => criarElemento("br")))];
    }
    case "br":
    case "hr":
      return [criarElemento(token.type)];
    case "list":
      return [converterLista(token as Tokens.List, contexto)];
    case "table":
      return [converterTabela(token as Tokens.Table, contexto)];
    case "link":
      return converterLink(token as Tokens.Link, contexto);
    case "image":
      return converterImagem(token as Tokens.Image, contexto);
    case "ligacao":
      return converterLigacao(token as Tokens.Generic, contexto);
    case "def":
      return contexto.paraEdicao ? [criarElemento("p", [token.raw.trim()])] : [];
    case "space":
    case "checkbox":
      return [];
    default:
      return [token.raw];
  }
}

function criarIdentificador(texto: string, proximos: Map<string, number>): string {
  const apelido = texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");
  const base = `secao-${apelido || "titulo"}`;
  let numero = proximos.get(base) ?? 1;
  let identificador = base;
  while (proximos.has(identificador)) identificador = `${base}-${++numero}`;
  proximos.set(base, numero);
  proximos.set(identificador, proximos.get(identificador) ?? 1);
  return identificador;
}

function converterDocumento(corpo: string, paraEdicao: boolean): DocumentoMarkdown {
  const nos: NoMarkdown[] = [];
  const titulos: TituloSumario[] = [];
  const proximos = new Map<string, number>();
  for (const token of lexer(corpo, opcoesDoLexer())) {
    const convertidos = converterTokens([token], { profundidade: 0, dentroDeLink: false, paraEdicao });
    const primeiro = convertidos[0];
    if (token.type === "heading" && typeof primeiro === "object") {
      const texto = textoPlano(primeiro.filhos).replace(/\s+/g, " ").trim();
      const id = criarIdentificador(texto, proximos);
      primeiro.atributos["id"] = id;
      titulos.push({ id, nivel: (token as Tokens.Heading).depth, texto });
    }
    nos.push(...convertidos);
  }
  return { nos: juntarTextos(nos), titulos };
}

function documentoSemFormatacao(corpo: string): DocumentoMarkdown {
  return { nos: [criarElemento("pre", [corpo])], titulos: [] };
}

function interpretar(corpo: string, paraEdicao: boolean): DocumentoMarkdown {
  if (corpo.length > TAMANHO_MAXIMO) return documentoSemFormatacao(corpo);
  try {
    return converterDocumento(corpo, paraEdicao);
  } catch {
    return documentoSemFormatacao(corpo);
  }
}

export const interpretarMarkdown: InterpretarMarkdown = (corpo) => interpretar(corpo, false);

export const interpretarParaEdicao: InterpretarMarkdown = (corpo) => interpretar(corpo, true);

const BLOCOS = new Set("p h1 h2 h3 h4 h5 h6 ul ol li blockquote pre div table thead tbody tr hr".split(" "));

function textoComQuebras(no: NoMarkdown): string {
  if (typeof no === "string") return no;
  if (no.tag === "br") return "\n";
  const conteudo = no.filhos.map(textoComQuebras).join("");
  if (no.tag === "th" || no.tag === "td") return `${conteudo} `;
  return BLOCOS.has(no.tag) ? `\n${conteudo}\n` : conteudo;
}

export const textoVisivel: TextoVisivel = (corpo) =>
  interpretarMarkdown(corpo)
    .nos.map(textoComQuebras)
    .join("")
    .replace(/[^\S\n]*\n\s*/g, "\n")
    .trim();

const PALAVRA = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’\-‐][\p{L}\p{N}][\p{L}\p{M}\p{N}]*)*/gu;

export const contarPalavras: ContarPalavras = (texto) => texto.match(PALAVRA)?.length ?? 0;
