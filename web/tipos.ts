import type { Node as No, Slice } from "/vendor/prosemirror.js";
import type { Nota, ResumoNota } from "../src/contratos.ts";

export type NoMarkdown = string | ElementoMarkdown;

export interface ElementoMarkdown {
  tag: string;
  atributos: Record<string, string>;
  filhos: NoMarkdown[];
  notaLigada?: string;
}

export interface TituloSumario {
  id: string;
  nivel: number;
  texto: string;
}

export interface DocumentoMarkdown {
  nos: NoMarkdown[];
  titulos: TituloSumario[];
}

export type InterpretarMarkdown = (corpo: string) => DocumentoMarkdown;

export interface LigacoesMarkdown {
  existe: (titulo: string) => boolean;
  abrir: (titulo: string) => void;
}

export type MontarMarkdown = (nos: NoMarkdown[], ligacoes: LigacoesMarkdown) => DocumentFragment;

export type ContarPalavras = (texto: string) => number;

export interface OpcaoSeletor {
  texto: string;
  detalhe?: string;
  escolher: () => void;
}

export interface ConfiguracaoSeletor {
  rotulo: string;
  opcoes: OpcaoSeletor[];
  vazio: string;
  criar?: (texto: string) => void;
}

export type AbrirSeletor = (dialogo: HTMLDialogElement, configuracao: ConfiguracaoSeletor) => void;

export interface OpcoesGrafo {
  notas: ResumoNota[];
  abrirNota: (id: string) => void;
  abrirTag: (tag: string) => void;
}

export type DesenharGrafo = (destino: HTMLElement, opcoes: OpcoesGrafo) => () => void;

export type Conteudo =
  | { tipo: "inicio" }
  | { tipo: "grafo" }
  | { tipo: "nota"; id: string }
  | { tipo: "questionario"; notaId: string; titulo: string }
  | { tipo: "rascunho"; titulo: string; tags: string; corpo: string }
  | {
      tipo: "edicao";
      id: string;
      versao: string;
      titulo: string;
      tags: string;
      corpo: string;
      original: CamposDaNota;
      tagsOriginais: string[];
      leitura: Conteudo;
    };

export interface CamposDaNota {
  titulo: string;
  tags: string;
  corpo: string;
}

export type NotaCarregada = Nota;

export type TextoVisivel = (corpo: string) => string;

export type MarkdownParaDocumento = (corpo: string) => No;

export type DocumentoParaMarkdown = (documento: No) => string;

export type PrepararHtmlColado = (html: string) => string;

export type DeveColarComoTexto = (html: string, texto: string, tipos: readonly string[]) => boolean;

export type FatiaDoMarkdown = (texto: string) => Slice;

export interface OpcoesEditor {
  inicial: string;
  emFonte?: boolean;
  aoMudar: (corpo: string) => void;
}

export interface EditorDeTexto {
  barra: HTMLElement;
  area: HTMLElement;
  focar: () => void;
  definirSomenteLeitura: (ativo: boolean) => void;
  emFonte: () => boolean;
  alternarFonte: () => void;
  definirTexto: (corpo: string) => void;
  marcarFim: (trecho: string) => void;
  destruir: () => void;
}

export type CriarEditorDeTexto = (opcoes: OpcoesEditor) => EditorDeTexto;
