import { APIConnectionError, APIError } from "openai";
import { ErroAgora } from "../contratos.ts";
import { MODELO } from "./modelo.ts";

const SEM_CREDITO = new Set(["credit_balance_exhausted", "insufficient_quota"]);
const LIMITE_DE_GASTO = /_(spend|usage)_limit_exceeded$/;
const LIMITE_DE_PEDIDOS = new Set(["rate_limit_exceeded", "slow_down"]);
const FALHA_DO_SERVICO = new Set(["server_error", "server_is_overloaded"]);

export interface FalhaOpenAI {
  codigo?: string | null | undefined;
  tipo?: string | null | undefined;
  status?: number | undefined;
}

export function erroDaFalha({ codigo, tipo, status }: FalhaOpenAI): ErroAgora {
  const motivo = codigo ?? "";
  if (LIMITE_DE_GASTO.test(motivo)) {
    return new ErroAgora("O limite de gasto da OpenAI foi atingido. Revise-o na plataforma da OpenAI.", "ambiente");
  }
  if (SEM_CREDITO.has(motivo) || tipo === "insufficient_quota") {
    return new ErroAgora("A conta da OpenAI está sem crédito. Adicione saldo na plataforma da OpenAI.", "ambiente");
  }
  if (status === 401) {
    return new ErroAgora("A OpenAI recusou a chave. Confira OPENAI_API_KEY no arquivo .env.", "ambiente");
  }
  if (status === 403) {
    return new ErroAgora("A OpenAI negou o acesso. Confira as permissões da chave e a sua região.", "ambiente");
  }
  if (status === 404 || motivo === "model_not_found") {
    return new ErroAgora(`O modelo ${MODELO} não está disponível para esta chave.`, "ambiente");
  }
  if (motivo === "context_length_exceeded") {
    return new ErroAgora("O texto é longo demais para o modelo. Envie um trecho menor.");
  }
  if (status === 429 || LIMITE_DE_PEDIDOS.has(motivo)) {
    return new ErroAgora("Muitos pedidos à OpenAI em pouco tempo. Espere um pouco e tente de novo.", "ocupado");
  }
  if ((status ?? 0) >= 500 || FALHA_DO_SERVICO.has(motivo)) {
    return new ErroAgora("A OpenAI está com problemas no momento. Tente de novo em instantes.", "ocupado");
  }
  return new ErroAgora(`A OpenAI não aceitou o pedido (${motivo || status || "sem detalhes"}).`, "ambiente");
}

export function traduzirErro(erro: unknown): unknown {
  if (erro instanceof ErroAgora) return erro;
  if (erro instanceof APIConnectionError) {
    return new ErroAgora("Não foi possível conectar à OpenAI. Confira sua internet e tente de novo.", "ambiente");
  }
  if (erro instanceof APIError) {
    return erroDaFalha({ codigo: erro.code, tipo: erro.type, status: erro.status });
  }
  return erro;
}
