import { lexer } from "/vendor/marked.js";
import { Fragment } from "/vendor/prosemirror.js";
import type { Mark, Node as No } from "/vendor/prosemirror.js";
import { esquema } from "./editor-esquema.ts";
import { escreverEstilo, lerEstilo } from "./estilos.ts";
import { interpretarParaEdicao } from "./markdown.ts";
import type { DocumentoParaMarkdown, ElementoMarkdown, MarkdownParaDocumento, NoMarkdown } from "./tipos.ts";

const MARCA_DA_TAG: Record<string, string> = {
  strong: "negrito",
  em: "italico",
  del: "riscado",
  u: "sublinhado",
  mark: "realce",
  code: "codigo",
};
const TAGS_DE_BLOCO = new Set("p h1 h2 h3 h4 h5 h6 ul ol blockquote pre hr div".split(" "));
const PROTOCOLO_PERMITIDO = /^(?:https?:|mailto:)/i;

function comEnderecoNormalizado(marca: Mark): Mark[] {
  const endereco = String(marca.attrs["href"]);
  if (!PROTOCOLO_PERMITIDO.test(endereco) || !URL.canParse(endereco)) return [];
  return [esquema.mark("ligacao", { href: new URL(endereco).href })];
}

function marcasDoElemento(elemento: ElementoMarkdown): Mark[] {
  if (elemento.tag === "a") return [esquema.mark("ligacao", { href: elemento.atributos["href"] })];
  if (elemento.tag === "span") {
    const { cor, fonte, tamanho } = lerEstilo(elemento.atributos["style"] ?? "") ?? {};
    return [
      ...(cor === undefined ? [] : [esquema.mark("cor", { valor: cor })]),
      ...(fonte === undefined ? [] : [esquema.mark("fonte", { nome: fonte })]),
      ...(tamanho === undefined ? [] : [esquema.mark("tamanho", { valor: tamanho })]),
    ];
  }
  const nome = MARCA_DA_TAG[elemento.tag];
  return nome === undefined ? [] : [esquema.mark(nome)];
}

function lerEmLinha(nos: NoMarkdown[]): No[] {
  const lidos: No[] = [];
  let aposQuebra = false;
  const quebrar = (marcas: readonly Mark[]) => lidos.push(esquema.node("quebra", null, undefined, marcas));
  const ler = (no: NoMarkdown, marcas: readonly Mark[]) => {
    if (typeof no === "string") {
      const linhas = (aposQuebra ? no.replace(/^\n/, "") : no).split("\n");
      linhas.forEach((linha, posicao) => {
        if (posicao > 0) quebrar(marcas);
        if (linha !== "") lidos.push(esquema.text(linha, marcas));
      });
      aposQuebra = false;
    } else if (no.tag === "br") {
      quebrar(marcas);
      aposQuebra = true;
    } else {
      const comNovas = marcasDoElemento(no).reduce((conjunto, marca) => marca.addToSet(conjunto), marcas);
      for (const filho of no.filhos) ler(filho, comNovas);
    }
  };
  for (const no of nos) ler(no, []);
  return lidos;
}

function lerBlocos(nos: NoMarkdown[]): No[] {
  const blocos: No[] = [];
  let soltos: NoMarkdown[] = [];
  const fecharParagrafo = () => {
    const conteudo = lerEmLinha(soltos);
    if (conteudo.length > 0) blocos.push(esquema.node("paragrafo", null, conteudo));
    soltos = [];
  };
  for (const no of nos) {
    if (typeof no !== "string" && TAGS_DE_BLOCO.has(no.tag)) {
      fecharParagrafo();
      blocos.push(lerBloco(no));
    } else if (typeof no !== "string" || !/^[ \t\n]*$/.test(no) || soltos.length > 0) {
      soltos.push(no);
    }
  }
  fecharParagrafo();
  return blocos;
}

function lerItem(elemento: ElementoMarkdown): No {
  const [primeiro, ...resto] = elemento.filhos;
  const caixa = typeof primeiro === "object" && primeiro.tag === "input" ? primeiro : undefined;
  const blocos = lerBlocos(caixa ? resto : elemento.filhos);
  if (blocos[0]?.type.name !== "paragrafo") blocos.unshift(esquema.node("paragrafo"));
  else if (caixa && blocos[0].textContent === " " && blocos[0].childCount === 1) blocos[0] = esquema.node("paragrafo");
  const tarefa = caixa ? "checked" in caixa.atributos : null;
  return esquema.node("item", { tarefa }, blocos);
}

function elementosDe(elemento: ElementoMarkdown): ElementoMarkdown[] {
  return elemento.filhos.filter((filho) => typeof filho !== "string");
}

function lerTabela(caixa: ElementoMarkdown): No {
  const linhas = elementosDe(elementosDe(caixa)[0]!).flatMap(elementosDe);
  return esquema.node(
    "tabela",
    null,
    linhas.map((linha) =>
      esquema.node(
        "linha",
        null,
        elementosDe(linha).map((celula) => {
          const atributos = { cabecalho: celula.tag === "th", alinhamento: celula.atributos["align"] ?? null };
          return esquema.node("celula", atributos, lerEmLinha(celula.filhos));
        }),
      ),
    ),
  );
}

function lerCodigo(elemento: ElementoMarkdown): No {
  const [filho] = elemento.filhos;
  const conteudo = typeof filho === "object" ? filho.filhos[0] : filho;
  const linguagem = elemento.atributos["data-linguagem"] ?? "";
  const texto = typeof conteudo === "string" && conteudo !== "" ? [esquema.text(conteudo)] : [];
  return esquema.node("bloco_de_codigo", { linguagem }, texto);
}

function lerBloco(elemento: ElementoMarkdown): No {
  switch (elemento.tag) {
    case "p":
      return esquema.node("paragrafo", null, lerEmLinha(elemento.filhos));
    case "blockquote": {
      const blocos = lerBlocos(elemento.filhos);
      return esquema.node("citacao", null, blocos.length > 0 ? blocos : [esquema.node("paragrafo")]);
    }
    case "pre":
      return lerCodigo(elemento);
    case "hr":
      return esquema.node("regra");
    case "ul":
      return esquema.node("lista", null, elementosDe(elemento).map(lerItem));
    case "ol": {
      const inicio = Number(elemento.atributos["start"] ?? 1);
      return esquema.node("lista_numerada", { inicio }, elementosDe(elemento).map(lerItem));
    }
    case "div":
      return lerTabela(elemento);
    default:
      return esquema.node("titulo", { nivel: Number(elemento.tag.slice(1)) }, lerEmLinha(elemento.filhos));
  }
}

export const markdownParaDocumento: MarkdownParaDocumento = (corpo) => {
  const blocos = lerBlocos(interpretarParaEdicao(corpo).nos);
  return esquema.node("doc", null, blocos.length > 0 ? blocos : [esquema.node("paragrafo")]);
};

type Posicao = "paragrafo" | "item" | "tarefa" | "titulo" | "celula";

const Cautela = { Nenhuma: 0, Escapes: 1, Tags: 2, Entidades: 3, Tudo: 4 } as const;

type Cautela = (typeof Cautela)[keyof typeof Cautela];
const ORDEM_DAS_MARCAS = ["ligacao", "cor", "fonte", "tamanho", "sublinhado", "realce", "negrito", "italico", "riscado"];
const MARCAS_DE_ESTILO = new Set(["cor", "fonte", "tamanho"]);
const DELIMITADORES: Record<string, [string, string]> = {
  negrito: ["**", "strong"],
  italico: ["*", "em"],
  riscado: ["~~", "del"],
  realce: ["==", "mark"],
};
const TRECHOS_INTACTOS =
  /(\[\[[^[\]\n]+\]\]|!\[[^[\]\n]*\]\([^()\n]*\)|\[[^[\]\n]*\]\((?!https?:|mailto:)[^()\n]*\)|(?:https?:\/\/|www\.)[^\s<]*[^\s<.,:;!?()[\]*_~'"=]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/i;
const ESPACO_NA_PONTA = /^\s|\s$/;
const PONTUACAO_OU_ESPACO = /[!-/:-@[-`{-~]|[^\S ]|^ | $/g;

function entidade(caractere: string): string {
  return `&#${caractere.codePointAt(0)};`;
}

function escaparTrecho(texto: string): string {
  return texto
    .replace(/[\\`*[\]~]/g, "\\$&")
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, "\\_")
    .replace(/=(?==)|(?<==)=/g, "\\=")
    .replace(/<(?=[A-Za-z/!?])/g, "\\<")
    .replace(/&(?=#?\w+;)/g, "\\&");
}

function escaparInicioDeLinha(texto: string): string {
  return texto
    .replace(/^(?=#{1,6}(?:\s|$)|>|[-+](?:\s|$)|-+\s*$|=+\s*$|\|)/, "\\")
    .replace(/^(\d{1,9})(?=[.)](?:\s|$))/, "$1\\");
}

function escrever(texto: string, cautela: Cautela, inicioDeLinha: boolean): string {
  if (cautela === Cautela.Nenhuma) return texto;
  if (cautela === Cautela.Tudo) return texto.replace(PONTUACAO_OU_ESPACO, entidade);
  const escapar = (trecho: string) =>
    cautela === Cautela.Entidades ? trecho.replace(PONTUACAO_OU_ESPACO, entidade) : escaparTrecho(trecho);
  const escrito = texto
    .split(TRECHOS_INTACTOS)
    .map((trecho, posicao) => (posicao % 2 === 1 ? trecho : escapar(trecho)))
    .join("");
  return inicioDeLinha ? escaparInicioDeLinha(escrito) : escrito;
}

function escreverCodigo(texto: string): string {
  const usadas = new Set(texto.match(/`+/g)?.map((crases) => crases.length));
  let tamanho = 1;
  while (usadas.has(tamanho)) tamanho++;
  const cerca = "`".repeat(tamanho);
  const comEspacos = texto.startsWith(" ") && texto.endsWith(" ") && texto.trim() !== "";
  const folga = texto.startsWith("`") || texto.endsWith("`") || comEspacos ? " " : "";
  return `${cerca}${folga}${texto}${folga}${cerca}`;
}

function escreverDestino(href: string): string {
  const protegido = href.replace(/&(?=#?\w+;)/g, "&amp;").replace(/\\/g, "%5C");
  return /[\s()<>]/.test(protegido) ? `<${protegido.replace(/[<>]/g, encodeURIComponent)}>` : protegido;
}

function envolver(marcas: Mark[], interior: string, cautela: Cautela): string {
  const marca = marcas[0]!;
  const nome = marca.type.name;
  if (nome === "ligacao") {
    const href = String(marca.attrs["href"]);
    const repeteODestino = interior === href || `${interior}/` === href;
    if (repeteODestino && PROTOCOLO_PERMITIDO.test(interior) && !/[\s<>]/.test(interior)) return `<${interior}>`;
    return `[${interior}](${escreverDestino(href)})`;
  }
  if (MARCAS_DE_ESTILO.has(nome)) {
    const valor = (procurada: string, atributo: string) =>
      marcas.find((outra) => outra.type.name === procurada)?.attrs[atributo];
    const estilo = escreverEstilo({
      cor: valor("cor", "valor"),
      fonte: valor("fonte", "nome"),
      tamanho: valor("tamanho", "valor"),
    });
    return `<span style="${estilo}">${interior}</span>`;
  }
  if (nome === "sublinhado") return `<u>${interior}</u>`;
  const [delimitador, tag] = DELIMITADORES[nome]!;
  return cautela < Cautela.Tags ? `${delimitador}${interior}${delimitador}` : `<${tag}>${interior}</${tag}>`;
}

function alcance(nos: No[], inicio: number, marca: Mark): number {
  let fim = inicio;
  while (fim < nos.length && marca.isInSet(nos[fim]!.marks)) fim++;
  return fim;
}

interface Escrita {
  nos: No[];
  posicao: Posicao;
  cautela: Cautela;
}

function escreverFolha({ nos, posicao, cautela }: Escrita, indice: number): string {
  const no = nos[indice]!;
  const umaLinha = posicao === "titulo" || posicao === "celula";
  if (no.type.name === "quebra") {
    const comBarra = !umaLinha && cautela < Cautela.Tags && indice < nos.length - 1;
    return comBarra ? "\\\n" : "<br>";
  }
  const texto = no.text!;
  if (no.marks.some((marca) => marca.type.name === "codigo")) return escreverCodigo(texto);
  const inicioDeLinha = !umaLinha && (indice === 0 || nos[indice - 1]!.type.name === "quebra");
  const escrito = escrever(texto, cautela, inicioDeLinha);
  const fechaTitulo = posicao === "titulo" && indice === nos.length - 1 && cautela === Cautela.Escapes;
  return fechaTitulo ? escrito.replace(/(?<![\\#])#(?=#*$)/, "\\#") : escrito;
}

function escreverTrecho(escrita: Escrita, inicio: number, fim: number, usadas: readonly Mark[]): string {
  const nos = escrita.nos.slice(0, fim);
  let saida = "";
  let indice = inicio;
  while (indice < fim) {
    const pendentes = nos[indice]!.marks.filter(
      (marca) => marca.type.name !== "codigo" && !marca.isInSet(usadas),
    );
    if (pendentes.length === 0) {
      saida += escreverFolha(escrita, indice);
      indice++;
      continue;
    }
    const candidatas = pendentes
      .map((marca) => ({ marca, ate: alcance(nos, indice, marca) }))
      .sort(
        (a, b) =>
          b.ate - a.ate || ORDEM_DAS_MARCAS.indexOf(a.marca.type.name) - ORDEM_DAS_MARCAS.indexOf(b.marca.type.name),
      );
    const { marca, ate } = candidatas[0]!;
    const juntas = MARCAS_DE_ESTILO.has(marca.type.name)
      ? candidatas.filter((outra) => outra.ate === ate && MARCAS_DE_ESTILO.has(outra.marca.type.name))
      : [candidatas[0]!];
    const marcas = juntas.map((junta) => junta.marca);
    const interior = escreverTrecho(escrita, indice, ate, [...usadas, ...marcas]);
    saida += envolver(marcas, interior, escrita.cautela);
    indice = ate;
  }
  return saida;
}

function representaveis(conteudo: Fragment): No[] {
  const nos: No[] = [];
  conteudo.forEach((no) => {
    const marcas = no.marks.flatMap((marca) => {
      if (marca.type.name === "ligacao") return comEnderecoNormalizado(marca);
      return marca.type.name !== "codigo" || no.isText ? [marca] : [];
    });
    if (!no.isText) {
      nos.push(no.mark(marcas));
      return;
    }
    no.text!.split(/\r\n?|\n/).forEach((linha, posicao) => {
      if (posicao > 0) nos.push(esquema.node("quebra", null, undefined, marcas));
      if (linha !== "") nos.push(esquema.text(linha, marcas));
    });
  });
  apararPonta(nos, 0, /^[ \t]+/);
  apararPonta(nos, -1, /[ \t]+$/);
  return nos;
}

function apararPonta(nos: No[], indice: 0 | -1, espacos: RegExp): void {
  for (let no = nos.at(indice); no?.isText; no = nos.at(indice)) {
    const texto = no.text!.replace(espacos, "");
    const posicao = indice === 0 ? 0 : nos.length - 1;
    if (texto === no.text) return;
    if (texto !== "") nos[posicao] = esquema.text(texto, no.marks);
    else nos.splice(posicao, 1);
  }
}

function emContexto(markdown: string, posicao: Posicao): string {
  if (posicao === "titulo") return `# ${markdown}`;
  if (posicao === "celula") return `| ${markdown} |\n| --- |`;
  if (posicao === "paragrafo") return markdown;
  const marcador = posicao === "tarefa" ? "- [ ] " : "- ";
  return marcador + markdown.replaceAll("\n", "\n  ");
}

function reler(markdown: string, posicao: Posicao): Fragment | undefined {
  const documento = markdownParaDocumento(emContexto(markdown, posicao));
  const bloco = documento.firstChild!;
  if (documento.childCount !== 1) return undefined;
  if (posicao === "paragrafo" || posicao === "titulo") {
    return bloco.type.name === posicao ? bloco.content : undefined;
  }
  if (bloco.childCount !== 1) return undefined;
  const interno = bloco.firstChild!;
  if (interno.childCount !== 1 && posicao !== "celula") return undefined;
  if (posicao === "celula") {
    return bloco.type.name === "tabela" && interno.childCount === 1 ? interno.firstChild!.content : undefined;
  }
  const tarefa = posicao === "tarefa" ? false : null;
  const mesmoItem = bloco.type.name === "lista" && interno.attrs["tarefa"] === tarefa;
  return mesmoItem && interno.firstChild!.type.name === "paragrafo" ? interno.firstChild!.content : undefined;
}

function escreverNa(escrita: Escrita): string {
  const markdown = escreverTrecho(escrita, 0, escrita.nos.length, []);
  return escrita.posicao === "celula" ? markdown.replaceAll("|", "\\|") : markdown;
}

function defineReferencia(markdown: string): boolean {
  return Object.keys(lexer(markdown, { gfm: true }).links).length > 0;
}

function escreverFielmente(nos: No[], posicao: Posicao): string | undefined {
  const esperado = Fragment.fromArray(nos);
  for (const cautela of Object.values(Cautela)) {
    const markdown = escreverNa({ nos, posicao, cautela });
    const fragil = ESPACO_NA_PONTA.test(markdown) || defineReferencia(emContexto(markdown, posicao));
    if (!fragil && reler(markdown, posicao)?.eq(esperado)) return markdown;
  }
  return undefined;
}

function semCodigo(nos: No[]): No[] {
  const codigo = esquema.mark("codigo");
  return Array.from(Fragment.fromArray(nos.map((no) => no.mark(codigo.removeFromSet(no.marks)))).content);
}

function escreverConferindo(nos: No[], posicao: Posicao): string {
  return (
    escreverFielmente(nos, posicao) ??
    escreverFielmente(semCodigo(nos), posicao) ??
    escreverNa({ nos: nos.map((no) => no.mark([])), posicao, cautela: Cautela.Tudo })
  );
}

const escritos = new WeakMap<No, Map<Posicao, string>>();

function escreverEmLinha(bloco: No, posicao: Posicao): string {
  const guardados = escritos.get(bloco) ?? new Map<Posicao, string>();
  escritos.set(bloco, guardados);
  const guardado = guardados.get(posicao);
  if (guardado !== undefined) return guardado;
  const nos = representaveis(bloco.content);
  const markdown = nos.length > 0 ? escreverConferindo(nos, posicao) : "";
  guardados.set(posicao, markdown);
  return markdown;
}

function filhosDe(no: No): No[] {
  const filhos: No[] = [];
  no.forEach((filho) => filhos.push(filho));
  return filhos;
}

function escreverCerca(bloco: No): string {
  const texto = bloco.textContent;
  const linguagem = String(bloco.attrs["linguagem"]).replace(/[\r\n]+/g, " ").trim();
  const sinal = linguagem.includes("`") ? "~" : "`";
  const corridas = texto.match(new RegExp(`${sinal}{3,}`, "g")) ?? [];
  const cerca = sinal.repeat(Math.max(3, ...corridas.map((corrida) => corrida.length + 1)));
  const protegida = linguagem.replaceAll("\\", "\\\\");
  return `${cerca}${protegida}\n${texto === "" ? "" : `${texto}\n`}${cerca}`;
}

function prefixarLinhas(texto: string, prefixo: string): string {
  return texto
    .split("\n")
    .map((linha) => (linha === "" ? prefixo.trimEnd() : prefixo + linha))
    .join("\n");
}

function podeInterromperParagrafo(bloco: No): boolean {
  const nome = bloco.type.name;
  if (nome !== "lista" && nome !== "lista_numerada") return false;
  const primeiro = bloco.firstChild!;
  const comTexto = primeiro.attrs["tarefa"] !== null || escreverEmLinha(primeiro.firstChild!, "item") !== "";
  return comTexto && (nome === "lista" || bloco.attrs["inicio"] === 1);
}

function escreverItem(item: No, marcador: string): string {
  const tarefa = item.attrs["tarefa"] as boolean | null;
  const [paragrafo, ...resto] = filhosDe(item);
  let corpo = escreverEmLinha(paragrafo!, tarefa === null ? "item" : "tarefa");
  if (tarefa !== null) corpo = `[${tarefa ? "x" : " "}] ${corpo || "&#32;"}`;
  let anterior = paragrafo!;
  let alternado = false;
  for (const bloco of resto) {
    const alternar: boolean = anterior.type === bloco.type && !alternado;
    const escrito = escreverBloco(bloco, alternar);
    if (escrito === "") continue;
    alternado = alternar;
    const aberturaDeHtml = /^(?:<br>)+$/.test(corpo);
    const junto = corpo === "" || (anterior === paragrafo && !aberturaDeHtml && podeInterromperParagrafo(bloco));
    corpo += (junto ? "\n" : "\n\n") + escrito;
    anterior = bloco;
  }
  const recuado = prefixarLinhas(corpo, " ".repeat(marcador.length));
  const semTextoNaPrimeiraLinha = corpo === "" || corpo.startsWith("\n");
  return semTextoNaPrimeiraLinha ? marcador.trimEnd() + recuado : marcador + recuado.slice(marcador.length);
}

function escreverLista(lista: No, alternada: boolean): string {
  const inicio = lista.type.name === "lista_numerada" ? Number(lista.attrs["inicio"]) : undefined;
  return filhosDe(lista)
    .map((item, posicao) => {
      if (inicio === undefined) return escreverItem(item, alternada ? "+ " : "- ");
      return escreverItem(item, `${inicio + posicao}${alternada ? ")" : "."} `);
    })
    .join("\n");
}

const SEPARADORES: Record<string, string> = { left: ":--", center: ":-:", right: "--:" };

function escreverTabela(tabela: No): string {
  const linhas = filhosDe(tabela).map(filhosDe);
  const colunas = Math.max(...linhas.map((celulas) => celulas.length));
  const montar = (celulas: string[]) => `| ${celulas.join(" | ")} |`;
  const escritas = linhas.map((celulas) =>
    montar(
      Array.from({ length: colunas }, (_, coluna) =>
        celulas[coluna] ? escreverEmLinha(celulas[coluna], "celula") : "",
      ),
    ),
  );
  const separador = Array.from(
    { length: colunas },
    (_, coluna) => SEPARADORES[linhas[0]![coluna]?.attrs["alinhamento"] ?? ""] ?? "---",
  );
  escritas.splice(1, 0, montar(separador));
  return escritas.join("\n");
}

function escreverBloco(bloco: No, alternado: boolean): string {
  switch (bloco.type.name) {
    case "paragrafo":
      return escreverEmLinha(bloco, "paragrafo");
    case "titulo": {
      const texto = escreverEmLinha(bloco, "titulo");
      return `${"#".repeat(bloco.attrs["nivel"])}${texto && ` ${texto}`}`;
    }
    case "citacao":
      return prefixarLinhas(escreverBlocos(bloco), "> ") || ">";
    case "bloco_de_codigo":
      return escreverCerca(bloco);
    case "regra":
      return "---";
    case "tabela":
      return escreverTabela(bloco);
    default:
      return escreverLista(bloco, alternado);
  }
}

function escreverBlocos(pai: No): string {
  const partes: string[] = [];
  let anterior: No | undefined;
  let alternado = false;
  for (const bloco of filhosDe(pai)) {
    const alternar: boolean = anterior?.type === bloco.type && !alternado;
    const escrito = escreverBloco(bloco, alternar);
    if (escrito === "") continue;
    alternado = alternar;
    partes.push(escrito);
    anterior = bloco;
  }
  return partes.join("\n\n");
}

export const documentoParaMarkdown: DocumentoParaMarkdown = (documento) => escreverBlocos(documento);
