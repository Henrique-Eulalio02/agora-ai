import { realpathSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { carregarBusca } from "../comum/busca.ts";
import { escolherVault } from "../comum/vault.ts";
import { ErroAgora, type NotaCriada, type RespostaErro, type TipoErro } from "../contratos.ts";
import { criarNota, interpretarNota, lerNota, listarNotas } from "../notas/index.ts";
import { ErroHttp, lerEntradaNota } from "./entrada.ts";
import { lerEstatico } from "./estaticos.ts";

const ENDERECO = "127.0.0.1";
const NOME_LOCAL = "localhost";
const PORTA_PADRAO = "4321";
const STATUS_POR_TIPO: Record<TipoErro, number> = { entrada: 400, ocupado: 503, ambiente: 500 };
const RAIZ_WEB = fileURLToPath(new URL("../../web/", import.meta.url));

export interface OpcoesServidor {
  vault: string;
  raizWeb?: string;
}

function enviar(resposta: ServerResponse, status: number, tipo: string, conteudo: string): void {
  resposta.writeHead(status, {
    "Content-Type": tipo,
    "Content-Length": Buffer.byteLength(conteudo),
    "Content-Security-Policy": "default-src 'self'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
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
    exigirMetodo(pedido, resposta, "GET");
    const salva = lerNota(vault, idDoCaminho(trechoId));
    if (!salva) throw new ErroHttp(404, "Nota não encontrada.");
    return enviarJson(resposta, 200, salva.nota);
  }

  if (caminho === "/api/busca") {
    exigirMetodo(pedido, resposta, "GET");
    const termos = new URLSearchParams(consulta.join("?")).get("q") ?? "";
    if (termos.trim() === "") throw new ErroAgora("Informe o que buscar.");
    const { buscar } = await carregarBusca();
    return enviarJson(resposta, 200, buscar(vault, termos, { interpretar: interpretarNota }));
  }

  exigirMetodo(pedido, resposta, "GET");
  if (caminho === "/favicon.ico") return void resposta.writeHead(204).end();
  const estatico = lerEstatico(raizWeb, caminho);
  if (!estatico) throw new ErroHttp(404, "Endereço não encontrado.");
  enviar(resposta, 200, estatico.tipo, estatico.conteudo);
}

function responderErro(resposta: ServerResponse, erro: unknown): void {
  let status = 500;
  let mensagem = "Erro inesperado no servidor.";
  if (erro instanceof ErroHttp) {
    ({ status, message: mensagem } = erro);
  } else if (erro instanceof ErroAgora) {
    status = STATUS_POR_TIPO[erro.tipo];
    mensagem = erro.message;
  } else {
    process.stderr.write(`Erro inesperado: ${erro instanceof Error ? erro.message : String(erro)}\n`);
  }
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
