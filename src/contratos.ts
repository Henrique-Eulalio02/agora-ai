export interface Nota {
  id: string;
  titulo: string;
  tags: string[];
  criado: string;
  corpo: string;
}

export interface EntradaNota {
  titulo: string;
  tags?: string[];
  corpo: string;
}

export interface NotaSalva {
  nota: Nota;
  arquivo: string;
}

export type InterpretarNota = (conteudo: string) => Nota;

export type CriarNota = (vault: string, entrada: EntradaNota) => NotaSalva;

export type LerNota = (vault: string, id: string) => NotaSalva | undefined;

export interface ResultadoBusca {
  id: string;
  titulo: string;
  secao: string;
  trecho: string;
  arquivo: string;
}

export interface RespostaBusca {
  resultados: ResultadoBusca[];
  avisos: { arquivo: string; motivo: string }[];
}

export interface OpcoesBusca {
  interpretar: InterpretarNota;
  limite?: number;
}

export type Buscar = (vault: string, consulta: string, opcoes: OpcoesBusca) => RespostaBusca;

export class ErroAgora extends Error {
  override name = "ErroAgora";
}
