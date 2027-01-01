import type {
  EntradaNota,
  ListaNotas,
  Nota,
  NotaCriada,
  RespostaBusca,
  RespostaErro,
} from "../src/contratos.ts";

const ESPERA_MAXIMA_MS = 15000;

export class FalhaDeRede extends Error {}

async function pedir<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  let resposta: Response;
  let dados: unknown;
  try {
    resposta = await fetch(caminho, { ...opcoes, signal: AbortSignal.timeout(ESPERA_MAXIMA_MS) });
    dados = await resposta.json().catch(() => undefined);
  } catch {
    throw new FalhaDeRede("Servidor fora do ar ou sem resposta. Confira se `npm run web` está rodando.");
  }
  if (!resposta.ok || dados === undefined) {
    const mensagem = (dados as Partial<RespostaErro> | undefined)?.erro;
    throw new Error(mensagem ?? `Resposta inesperada do servidor (${resposta.status}).`);
  }
  return dados as T;
}

export function listarNotas(): Promise<ListaNotas> {
  return pedir("/api/notas");
}

export function lerNota(id: string): Promise<Nota> {
  return pedir(`/api/notas/${encodeURIComponent(id)}`);
}

export function buscarNotas(consulta: string): Promise<RespostaBusca> {
  return pedir(`/api/busca?q=${encodeURIComponent(consulta)}`);
}

export function criarNota(entrada: EntradaNota): Promise<NotaCriada> {
  return pedir("/api/notas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entrada),
  });
}
