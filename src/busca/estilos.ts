const INICIO_DE_TAG = /<(\/?)([a-z]+)(?=[\s/>])/iy;
const FIM_SEM_ATRIBUTOS = /\s*>/y;
const FIM_DE_QUEBRA = /\s*\/?>/y;
const FIM_DE_SPAN = /\s+style\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')\s*>/iy;
const PONTUACAO = /[!-/:-@[-`{-~]/;
const LETRA_NUMERO_OU_IGUAL = /[\p{L}\p{N}=]/u;
const TAGS = new Set(["u", "mark", "b", "strong", "i", "em", "s", "del", "strike", "br", "span"]);
const PROPRIEDADES = new Set(["color", "font-family", "font-size"]);

interface Tag {
  nome: string;
  fim: number;
  papel: "abre" | "fecha" | "quebra";
}

interface Abertura {
  pedaco: number;
}

function casarEm(padrao: RegExp, texto: string, posicao: number): RegExpExecArray | null {
  padrao.lastIndex = posicao;
  return padrao.exec(texto);
}

function estiloPermitido(estilo: string): boolean {
  const declaracoes = estilo.replaceAll("&quot;", '"').replaceAll("&#39;", "'").split(";");
  return declaracoes.every((declaracao) => {
    if (declaracao.trim() === "") return true;
    const doisPontos = declaracao.indexOf(":");
    return doisPontos > 0 && PROPRIEDADES.has(declaracao.slice(0, doisPontos).trim().toLowerCase());
  });
}

function criarLeitorDeTags(texto: string) {
  return (posicao: number): Tag | undefined => {
    const inicio = casarEm(INICIO_DE_TAG, texto, posicao);
    if (!inicio) return undefined;
    const [trecho, barra = "", escrito = ""] = inicio;
    const nome = escrito.toLowerCase();
    if (!TAGS.has(nome)) return undefined;
    const depoisDoNome = posicao + trecho.length;

    if (nome === "br") {
      const fim = barra ? null : casarEm(FIM_DE_QUEBRA, texto, depoisDoNome);
      return fim ? { nome, fim: depoisDoNome + fim[0].length, papel: "quebra" } : undefined;
    }
    if (barra) {
      const fim = casarEm(FIM_SEM_ATRIBUTOS, texto, depoisDoNome);
      return fim ? { nome, fim: depoisDoNome + fim[0].length, papel: "fecha" } : undefined;
    }
    const fim = casarEm(nome === "span" ? FIM_DE_SPAN : FIM_SEM_ATRIBUTOS, texto, depoisDoNome);
    const permitida = fim !== null && (nome !== "span" || estiloPermitido(fim[1] ?? fim[2] ?? ""));
    return { nome, fim: permitida ? depoisDoNome + fim[0].length : posicao, papel: "abre" };
  };
}

function tamanhoDaSequencia(texto: string, posicao: number): number {
  let fim = posicao + 1;
  while (texto[fim] === texto[posicao]) fim++;
  return fim - posicao;
}

function criarBuscaDeFechamentoDeCodigo(texto: string) {
  const porTamanho = new Map<number, { posicoes: number[]; proxima: number }>();
  for (let i = texto.indexOf("`"); i !== -1; ) {
    const tamanho = tamanhoDaSequencia(texto, i);
    const sequencias = porTamanho.get(tamanho) ?? { posicoes: [], proxima: 0 };
    sequencias.posicoes.push(i);
    porTamanho.set(tamanho, sequencias);
    i = texto.indexOf("`", i + tamanho);
  }

  return (abertura: number, tamanho: number): number | undefined => {
    const sequencias = porTamanho.get(tamanho);
    if (!sequencias) return undefined;
    while ((sequencias.posicoes[sequencias.proxima] ?? Infinity) <= abertura) sequencias.proxima++;
    return sequencias.posicoes[sequencias.proxima];
  };
}

const juntoDeLetra = (caractere: string | undefined) => LETRA_NUMERO_OU_IGUAL.test(caractere ?? "");
const temConteudo = (caractere: string | undefined) => caractere !== undefined && caractere.trim() !== "";

export function removerEstilos(texto: string): string {
  const pedacos: string[] = [];
  const lerTag = criarLeitorDeTags(texto);
  const fechamentoDeCodigo = criarBuscaDeFechamentoDeCodigo(texto);
  const aberturas = new Map<string, (Abertura | undefined)[]>();
  let realceAberto: number | undefined;
  let copiado = 0;
  let i = 0;

  const copiarAte = (posicao: number) => {
    pedacos.push(texto.slice(copiado, posicao));
    copiado = posicao;
  };

  const retirarTag = (tag: Tag | undefined, inicio: number): number | undefined => {
    if (!tag) return undefined;
    const pilha = aberturas.get(tag.nome) ?? [];
    aberturas.set(tag.nome, pilha);
    const permitida = tag.fim > inicio;
    if (tag.papel === "abre" && !permitida) {
      pilha.push(undefined);
      return undefined;
    }
    const abertura = tag.papel === "fecha" ? pilha.pop() : undefined;
    if (tag.papel === "fecha" && !abertura) return undefined;
    copiarAte(inicio);
    copiado = tag.fim;
    if (tag.papel === "quebra") pedacos.push(" ");
    else if (abertura) pedacos[abertura.pedaco] = "";
    else pilha.push({ pedaco: pedacos.push(texto.slice(inicio, tag.fim)) - 1 });
    return tag.fim;
  };

  while (i < texto.length) {
    const caractere = texto[i];
    if (caractere === "\\" && PONTUACAO.test(texto[i + 1] ?? "")) {
      i += 2;
    } else if (caractere === "`") {
      const tamanho = tamanhoDaSequencia(texto, i);
      const fechamento = fechamentoDeCodigo(i, tamanho);
      i = (fechamento ?? i) + tamanho;
    } else if (caractere === "<") {
      i = retirarTag(lerTag(i), i) ?? i + 1;
    } else if (caractere === "=") {
      const tamanho = tamanhoDaSequencia(texto, i);
      if (tamanho === 2) {
        const fecha = realceAberto !== undefined && temConteudo(texto[i - 1]) && !juntoDeLetra(texto[i + 2]);
        const abre = realceAberto === undefined && temConteudo(texto[i + 2]) && !juntoDeLetra(texto[i - 1]);
        if (fecha || abre) {
          copiarAte(i);
          copiado = i + 2;
          if (abre) realceAberto = pedacos.push("==") - 1;
          else {
            pedacos[realceAberto!] = "";
            realceAberto = undefined;
          }
        }
      }
      i += tamanho;
    } else {
      i++;
    }
  }
  copiarAte(texto.length);
  return pedacos.join("");
}
