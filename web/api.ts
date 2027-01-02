import type {
  EntradaConversa,
  EntradaNota,
  EntradaQuestionario,
  EventoConversa,
  ListaNotas,
  Nota,
  NotaCriada,
  NotaExcluida,
  Questionario,
  RespostaBusca,
  RespostaErro,
} from "../src/contratos.ts";
import { lerLinhas } from "./linhas.ts";

const ESPERA_MAXIMA_MS = 15000;
const ESPERA_DO_QUESTIONARIO_MS = 120000;
const SEM_SERVIDOR = "Servidor fora do ar ou sem resposta. Confira se `npm run web` está rodando.";

export class FalhaDeRede extends Error {}

export class ErroDoServidor extends Error {
  status: number;

  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

export interface NotaComVersao {
  nota: Nota;
  versao: string;
}

function enviarJson(dados: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) };
}

function erroDaResposta(resposta: Response, dados: unknown): Error {
  const mensagem = (dados as Partial<RespostaErro> | undefined)?.erro;
  return new ErroDoServidor(resposta.status, mensagem ?? `Resposta inesperada do servidor (${resposta.status}).`);
}

async function pedir<T>(caminho: string, opcoes?: RequestInit, espera?: number): Promise<T> {
  return (await pedirComCabecalhos<T>(caminho, opcoes, espera)).dados;
}

async function pedirComCabecalhos<T>(
  caminho: string,
  opcoes: RequestInit = {},
  espera = ESPERA_MAXIMA_MS,
): Promise<{ dados: T; cabecalhos: Headers }> {
  let resposta: Response;
  let dados: unknown;
  const prazo = AbortSignal.timeout(espera);
  const signal = opcoes.signal ? AbortSignal.any([opcoes.signal, prazo]) : prazo;
  try {
    resposta = await fetch(caminho, { ...opcoes, signal });
    dados = await resposta.json().catch(() => undefined);
  } catch {
    throw new FalhaDeRede(SEM_SERVIDOR);
  }
  if (!resposta.ok || dados === undefined) throw erroDaResposta(resposta, dados);
  return { dados: dados as T, cabecalhos: resposta.headers };
}

export function listarNotas(): Promise<ListaNotas> {
  return pedir("/api/notas");
}

const enderecoDaNota = (id: string) => `/api/notas/${encodeURIComponent(id)}`;

async function pedirNota(id: string, opcoes?: RequestInit): Promise<NotaComVersao> {
  const { dados, cabecalhos } = await pedirComCabecalhos<Nota>(enderecoDaNota(id), opcoes);
  return { nota: dados, versao: cabecalhos.get("ETag") ?? "" };
}

export function lerNota(id: string): Promise<NotaComVersao> {
  return pedirNota(id);
}

export function editarNota(id: string, versao: string, entrada: EntradaNota): Promise<NotaComVersao> {
  const headers = { "Content-Type": "application/json", "If-Match": versao };
  return pedirNota(id, { ...enviarJson(entrada), method: "PATCH", headers });
}

export function excluirNota(id: string, versao: string): Promise<NotaExcluida> {
  return pedir(enderecoDaNota(id), { method: "DELETE", headers: { "If-Match": versao } });
}

export function buscarNotas(consulta: string): Promise<RespostaBusca> {
  return pedir(`/api/busca?q=${encodeURIComponent(consulta)}`);
}

export function criarNota(entrada: EntradaNota): Promise<NotaCriada> {
  return pedir("/api/notas", enviarJson(entrada));
}

export function criarQuestionario(entrada: EntradaQuestionario, sinal: AbortSignal): Promise<Questionario> {
  return pedir("/api/questionario", { ...enviarJson(entrada), signal: sinal }, ESPERA_DO_QUESTIONARIO_MS);
}

export async function* conversar(entrada: EntradaConversa, sinal: AbortSignal): AsyncGenerator<string, void> {
  const resposta = await fetch("/api/conversa", { ...enviarJson(entrada), signal: sinal }).catch(() => {
    throw new FalhaDeRede(SEM_SERVIDOR);
  });
  if (!resposta.ok || !resposta.body) throw erroDaResposta(resposta, await resposta.json().catch(() => undefined));
  for await (const linha of lerLinhas(resposta.body)) {
    const evento = JSON.parse(linha) as EventoConversa;
    if (evento.tipo === "fim") return;
    if (evento.tipo === "erro") throw new Error(evento.erro);
    yield evento.texto;
  }
  throw new FalhaDeRede("A conexão com o servidor caiu antes do fim da resposta.");
}
