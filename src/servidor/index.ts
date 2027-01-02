import { realpathSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { carregarBusca } from "../comum/busca.ts";
import { escolherVault } from "../comum/vault.ts";
import {
  ErroAgora,
  type EventoConversa,
  type Nota,
  type NotaAberta,
  type NotaCriada,
  type RespostaErro,
  type TipoErro,
} from "../contratos.ts";
import {
  abrirNota,
  criarNota,
  editarNota,
  excluirNota,
  interpretarNota,
  lerNota,
  listarNotas,
} from "../notas/index.ts";
import { ErroHttp, lerEntradaConversa, lerEntradaNota, lerEntradaQuestionario } from "./entrada.ts";
import { lerEstatico } from "./estaticos.ts";

const ENDERECO = "127.0.0.1";
const NOME_LOCAL = "localhost";
const PORTA_PADRAO = "4321";
const STATUS_POR_TIPO: Record<TipoErro, number> = { entrada: 400, ocupado: 503, ambiente: 500, conflito: 412 };
const PROTECOES = {
  "Content-Security-Policy": "default-src 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Cache-Control": "no-store",
};
const RAIZ_WEB = fileURLToPath(new URL("../../web/", import.meta.url));

export interface OpcoesServidor {
  vault: string;
  raizWeb?: string;
}

function enviar(
  resposta: ServerResponse,
  status: number,
  tipo: string,
  conteudo: string | Buffer,
  protecoes: Record<string, string> = {},
): void {
  resposta.writeHead(status, {
    "Content-Type": tipo,
    "Content-Length": Buffer.byteLength(conteudo),
    ...PROTECOES,
    ...protecoes,
  });
  resposta.end(conteudo);
}

function enviarJson(resposta: ServerResponse, status: number, dados: unknown): void {
  enviar(resposta, status, "application/json; charset=utf-8", JSON.stringify(dados));
}

export function hostPermitido(host: string, porta: number): boolean {
  return [ENDERECO, NOME_LOCAL].some((nome) => host === `${nome}:${porta}` || (porta === 80 && host === nome));
}

function conferirOrigem(pedido: IncomingMessage): void {
  const host = pedido.headers.host?.toLowerCase() ?? "";
  if (!hostPermitido(host, pedido.socket.localPort ?? 0)) {
    throw new ErroHttp(403, "Host não permitido.");
  }
  const { origin } = pedido.headers;
  if (origin !== undefined && origin !== `http://${host}`) throw new ErroHttp(403, "Origem não permitida.");
}

function exigirMetodo(pedido: IncomingMessage, resposta: ServerResponse, ...aceitos: string[]): void {
  if (aceitos.includes(pedido.method ?? "")) return;
  resposta.setHeader("Allow", aceitos.join(", "));
  throw new ErroHttp(405, "Método não permitido.");
}

function idDoCaminho(trecho: string): string {
  try {
    return decodeURIComponent(trecho);
  } catch {
    throw new ErroHttp(404, "Nota não encontrada.");
  }
}

function exigirNota(vault: string, id: string): Nota {
  const salva = lerNota(vault, id);
  if (!salva) throw new ErroHttp(404, "Nota não encontrada.");
  return salva.nota;
}

function versaoEsperada(pedido: IncomingMessage): string {
  const versao = /^"([^"]*)"$/.exec(pedido.headers["if-match"]?.trim() ?? "")?.[1];
  if (versao === undefined) throw new ErroHttp(428, "Informe a versão da nota no cabeçalho If-Match.");
  return versao;
}

function enviarNotaAberta(resposta: ServerResponse, aberta: NotaAberta | undefined): void {
  if (!aberta) throw new ErroHttp(404, "Nota não encontrada.");
  resposta.setHeader("ETag", `"${aberta.versao}"`);
  enviarJson(resposta, 200, aberta.nota);
}

async function atenderNota(vault: string, id: string, pedido: IncomingMessage, resposta: ServerResponse): Promise<void> {
  if (pedido.method === "GET") return enviarNotaAberta(resposta, abrirNota(vault, id));
  const versao = versaoEsperada(pedido);
  if (pedido.method === "PATCH") {
    const entrada = await lerEntradaNota(pedido);
    return enviarNotaAberta(resposta, editarNota(vault, id, versao, entrada));
  }
  const excluida = excluirNota(vault, id, versao);
  if (!excluida) throw new ErroHttp(404, "Nota não encontrada.");
  enviarJson(resposta, 200, excluida);
}

function sinalDeDesistencia(resposta: ServerResponse): AbortSignal {
  const controle = new AbortController();
  resposta.once("close", () => controle.abort());
  return controle.signal;
}

async function transmitirConversa(resposta: ServerResponse, trechos: AsyncGenerator<string, void>): Promise<void> {
  const primeiro = await trechos.next();
  const enviarEvento = (evento: EventoConversa) => resposta.write(`${JSON.stringify(evento)}\n`);
  resposta.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", ...PROTECOES });
  try {
    if (!primeiro.done) enviarEvento({ tipo: "trecho", texto: primeiro.value });
    for await (const texto of trechos) enviarEvento({ tipo: "trecho", texto });
    enviarEvento({ tipo: "fim" });
  } catch (erro) {
    enviarEvento({ tipo: "erro", erro: descreverErro(erro).mensagem });
  }
  resposta.end();
}

async function atenderConversa(vault: string, pedido: IncomingMessage, resposta: ServerResponse): Promise<void> {
  const { mensagens, notaId } = await lerEntradaConversa(pedido);
  const nota = notaId === undefined ? undefined : exigirNota(vault, notaId);
  const { conversar, lerChave } = await import("../ia/index.ts");
  const opcoes = { chave: lerChave(), sinal: sinalDeDesistencia(resposta) };
  await transmitirConversa(resposta, conversar({ mensagens, nota }, opcoes));
}

async function atenderQuestionario(vault: string, pedido: IncomingMessage, resposta: ServerResponse): Promise<void> {
  const { notaId, quantidade } = await lerEntradaQuestionario(pedido);
  const nota = exigirNota(vault, notaId);
  const { criarQuestionario, lerChave } = await import("../ia/index.ts");
  const opcoes = { chave: lerChave(), sinal: sinalDeDesistencia(resposta) };
  enviarJson(resposta, 200, await criarQuestionario(nota, quantidade, opcoes));
}

async function atender(
  { vault, raizWeb = RAIZ_WEB }: OpcoesServidor,
  pedido: IncomingMessage,
  resposta: ServerResponse,
): Promise<void> {
  conferirOrigem(pedido);
  const [caminho = "", ...consulta] = (pedido.url ?? "").split("?");

  if (caminho === "/api/notas") {
    exigirMetodo(pedido, resposta, "GET", "POST");
    if (pedido.method === "GET") return enviarJson(resposta, 200, listarNotas(vault));
    const { nota, arquivo } = criarNota(vault, await lerEntradaNota(pedido));
    const criada: NotaCriada = { id: nota.id, arquivo };
    return enviarJson(resposta, 201, criada);
  }

  const trechoId = /^\/api\/notas\/([^/]+)$/.exec(caminho)?.[1];
  if (trechoId !== undefined) {
    exigirMetodo(pedido, resposta, "GET", "PATCH", "DELETE");
    return atenderNota(vault, idDoCaminho(trechoId), pedido, resposta);
  }

  if (caminho === "/api/conversa") {
    exigirMetodo(pedido, resposta, "POST");
    return atenderConversa(vault, pedido, resposta);
  }

  if (caminho === "/api/questionario") {
    exigirMetodo(pedido, resposta, "POST");
    return atenderQuestionario(vault, pedido, resposta);
  }

  if (caminho === "/api/busca") {
    exigirMetodo(pedido, resposta, "GET");
    const termos = new URLSearchParams(consulta.join("?")).get("q") ?? "";
    if (termos.trim() === "") throw new ErroAgora("Informe o que buscar.");
    const { buscar } = await carregarBusca();
    return enviarJson(resposta, 200, buscar(vault, termos, { interpretar: interpretarNota }));
  }

  exigirMetodo(pedido, resposta, "GET");
  const estatico = lerEstatico(raizWeb, caminho);
  if (!estatico) throw new ErroHttp(404, "Endereço não encontrado.");
  enviar(resposta, 200, estatico.tipo, estatico.conteudo, estatico.protecoes);
}

function descreverErro(erro: unknown): { status: number; mensagem: string } {
  if (erro instanceof ErroHttp) return { status: erro.status, mensagem: erro.message };
  if (erro instanceof ErroAgora) return { status: STATUS_POR_TIPO[erro.tipo], mensagem: erro.message };
  process.stderr.write(`Erro inesperado: ${erro instanceof Error ? erro.message : String(erro)}\n`);
  return { status: 500, mensagem: "Erro inesperado no servidor." };
}

function responderErro(resposta: ServerResponse, erro: unknown): void {
  const { status, mensagem } = descreverErro(erro);
  const corpo: RespostaErro = { erro: mensagem };
  enviarJson(resposta, status, corpo);
}

export function criarServidor(opcoes: OpcoesServidor): Server {
  return createServer((pedido, resposta) => {
    atender(opcoes, pedido, resposta).catch((erro: unknown) => responderErro(resposta, erro));
  });
}

function falharAoSubir(mensagem: string): void {
  process.stderr.write(`${mensagem}\n`);
  process.exitCode = 1;
}

function iniciar(): void {
  const porta = process.env["AGORA_PORTA"] || PORTA_PADRAO;
  if (!/^\d+$/.test(porta) || Number(porta) > 65535) {
    falharAoSubir("AGORA_PORTA deve ser um número de porta, de 0 a 65535.");
    return;
  }
  const servidor = criarServidor({ vault: escolherVault() });
  servidor.on("error", (erro: NodeJS.ErrnoException) => {
    falharAoSubir(
      erro.code === "EADDRINUSE"
        ? `A porta ${porta} já está em uso. Escolha outra com AGORA_PORTA.`
        : `Não foi possível subir o servidor (${erro.code ?? erro.message}).`,
    );
  });
  servidor.listen(Number(porta), ENDERECO, () => {
    const { port } = servidor.address() as AddressInfo;
    process.stdout.write(`Ágora em http://${NOME_LOCAL}:${port}\n`);
  });
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) iniciar();
