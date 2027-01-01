import { normalizar } from "./dom.ts";

export interface AlvoNaNota {
  secao: string;
  termo?: string;
}

interface SecaoMontada {
  titulo?: Element;
  blocos: Element[];
}

const TITULO = /^H[1-6]$/;

function dividirEmSecoes(markdown: Element): SecaoMontada[] {
  const secoes: SecaoMontada[] = [{ blocos: [] }];
  for (const elemento of markdown.children) {
    if (TITULO.test(elemento.tagName)) secoes.push({ titulo: elemento, blocos: [] });
    else secoes.at(-1)?.blocos.push(elemento);
  }
  return secoes;
}

export function elementoDoAlvo(
  markdown: Element,
  { secao, termo }: AlvoNaNota,
  alturaVisivel: number,
): Element | undefined {
  const procurada = normalizar(secao);
  const candidatas = dividirEmSecoes(markdown).filter(
    ({ titulo }) => normalizar(titulo?.textContent ?? "") === procurada,
  );
  const procurado = termo === undefined ? "" : normalizar(termo);
  const contemTermo = (elemento: Element | undefined): boolean =>
    procurado !== "" && normalizar(elemento?.textContent ?? "").includes(procurado);

  const escolhida =
    candidatas.find(({ titulo, blocos }) => contemTermo(titulo) || blocos.some(contemTermo)) ?? candidatas[0];
  if (!escolhida) return undefined;

  const { titulo, blocos } = escolhida;
  const bloco = contemTermo(titulo) ? undefined : blocos.find(contemTermo);
  if (!bloco) return titulo;
  const inicio = (titulo ?? markdown).getBoundingClientRect().top;
  const distancia = bloco.getBoundingClientRect().top - inicio;
  return distancia > alturaVisivel * 0.6 ? bloco : titulo;
}
