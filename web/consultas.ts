import type { ResumoNota } from "../src/contratos.ts";
import { normalizar } from "./dom.ts";

export interface DestinoDaLigacao {
  titulo: string;
  secao?: string;
  nota?: ResumoNota;
}

function notaComTitulo(titulo: string, notas: readonly ResumoNota[]): ResumoNota | undefined {
  const exato = titulo.trim();
  const procurado = normalizar(titulo);
  return (
    notas.find((nota) => nota.titulo === exato) ?? notas.find((nota) => normalizar(nota.titulo) === procurado)
  );
}

export function resolverLigacao(
  ligacao: string,
  notas: readonly ResumoNota[],
  notaAtual?: ResumoNota,
): DestinoDaLigacao {
  const inteira = notaComTitulo(ligacao, notas);
  if (inteira) return { titulo: inteira.titulo, nota: inteira };

  const [inicio = "", ...secoes] = ligacao.split("#");
  const secao = secoes.at(-1)?.trim();
  if (!secao) return { titulo: ligacao.trim() };

  const titulo = inicio.trim();
  const nota = titulo === "" ? notaAtual : notaComTitulo(titulo, notas);
  return nota ? { titulo: nota.titulo, secao, nota } : { titulo: titulo || secao };
}

export function notasComTag(tag: string, notas: readonly ResumoNota[]): ResumoNota[] {
  const procurada = normalizar(tag);
  const criterios: ((candidata: string) => boolean)[] = [
    (candidata) => candidata === tag.trim(),
    (candidata) => normalizar(candidata) === procurada,
    (candidata) => normalizar(candidata).startsWith(procurada),
  ];
  for (const criterio of criterios) {
    const encontradas = notas.filter((nota) => nota.tags.some(criterio));
    if (encontradas.length > 0) return encontradas;
  }
  return [];
}
