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

export interface NotaAberta extends NotaSalva {
  versao: string;
}

export interface NotaExcluida {
  arquivo: string;
}

export type AbrirNota = (vault: string, id: string) => NotaAberta | undefined;

export type EditarNota = (
  vault: string,
  id: string,
  versao: string,
  entrada: EntradaNota,
) => NotaAberta | undefined;

export type ExcluirNota = (vault: string, id: string, versao: string) => NotaExcluida | undefined;

export type InterpretarNota = (conteudo: string) => Nota;

export type CriarNota = (vault: string, entrada: EntradaNota) => NotaSalva;

export type LerNota = (vault: string, id: string) => NotaSalva | undefined;

export interface ResultadoBusca {
  id: string;
  titulo: string;
  secao: string;
  trecho: string;
  partes: ParteTrecho[];
  arquivo: string;
}

export interface ParteTrecho {
  texto: string;
  destaque: boolean;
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

export type TipoErro = "entrada" | "ocupado" | "ambiente" | "conflito";

export class ErroAgora extends Error {
  override name = "ErroAgora";
  tipo: TipoErro;

  constructor(mensagem: string, tipo: TipoErro = "entrada") {
    super(mensagem);
    this.tipo = tipo;
  }
}

export interface ResumoNota {
  id: string;
  titulo: string;
  tags: string[];
  criado: string;
}

export interface ListaNotas {
  notas: ResumoNota[];
  avisos: RespostaBusca["avisos"];
}

export type ListarNotas = (vault: string) => ListaNotas;

export interface NotaCriada {
  id: string;
  arquivo: string;
}

export interface RespostaErro {
  erro: string;
}

export interface MensagemConversa {
  autor: "usuario" | "assistente";
  texto: string;
}

export interface EntradaConversa {
  mensagens: MensagemConversa[];
  notaId?: string;
}

export type EventoConversa = { tipo: "trecho"; texto: string } | { tipo: "fim" } | { tipo: "erro"; erro: string };

export interface EntradaQuestionario {
  notaId: string;
  quantidade: number;
}

export interface PerguntaQuestionario {
  enunciado: string;
  alternativas: string[];
  correta: number;
  explicacao: string;
}

export interface Questionario {
  perguntas: PerguntaQuestionario[];
}
