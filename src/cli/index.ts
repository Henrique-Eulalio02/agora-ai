#!/usr/bin/env node
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { carregarBusca } from "../comum/busca.ts";
import { escolherVault } from "../comum/vault.ts";
import { ErroAgora } from "../contratos.ts";
import { criarNota, interpretarNota, lerNota, validarTitulo } from "../notas/index.ts";

const AJUDA = `Uso:
  agora nova "Título" [--tags a,b] [--arquivo caminho]   cria uma nota (corpo do arquivo ou do stdin)
  agora buscar "termos" [--limite n]                     procura nas notas
  agora ler <id>                                         mostra uma nota
  agora ia "pergunta"                                    pergunta à OpenAI
  agora ajuda                                            mostra esta ajuda

Vault: variável AGORA_VAULT (padrão: ~/Documents/agora-vault).
Chave da OpenAI: variável OPENAI_API_KEY ou arquivo .env do projeto.
`;

const vault = escolherVault();

function argumentos<T extends ParseArgsOptionsConfig>(args: string[], options: T) {
  try {
    return parseArgs({ args, options, allowPositionals: true });
  } catch {
    throw new ErroAgora('Opção inválida ou sem valor. Veja "agora ajuda".');
  }
}

function unico(posicionais: string[], uso: string): string {
  const [valor, ...resto] = posicionais;
  if (valor === undefined || resto.length > 0) throw new ErroAgora(`Uso: ${uso}`);
  return valor;
}

async function lerBytes(arquivo: string | undefined): Promise<Buffer> {
  if (arquivo !== undefined) {
    try {
      return readFileSync(arquivo);
    } catch {
      throw new ErroAgora(`Não foi possível ler o arquivo: ${arquivo}`);
    }
  }
  if (process.stdin.isTTY) {
    process.stderr.write("Escreva o texto da nota e termine com Ctrl+D.\n");
  }
  const partes: Buffer[] = [];
  for await (const parte of process.stdin) partes.push(parte as Buffer);
  return Buffer.concat(partes);
}

function decodificar(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new ErroAgora("A entrada não é um texto UTF-8 válido.");
  }
}

function resgatar(bytes: Buffer): void {
  try {
    const copia = join(mkdtempSync(join(tmpdir(), "agora-resgate-")), "nota.md");
    writeFileSync(copia, bytes, { flag: "wx", mode: 0o600 });
    process.stderr.write(`Seu texto foi salvo em: ${copia}\n`);
  } catch {
    process.stderr.write("Não foi possível salvar uma cópia. Seu texto:\n");
    process.stderr.write(bytes);
    process.stderr.write("\n");
  }
}

async function nova(args: string[]): Promise<void> {
  const { values, positionals } = argumentos(args, {
    tags: { type: "string", multiple: true },
    arquivo: { type: "string" },
  });
  const titulo = validarTitulo(unico(positionals, 'agora nova "Título" [--tags a,b] [--arquivo caminho]'));
  const bytes = await lerBytes(values.arquivo);
  try {
    const { nota, arquivo } = criarNota(vault, {
      titulo,
      tags: values.tags?.flatMap((lista) => lista.split(",")) ?? [],
      corpo: decodificar(bytes),
    });
    process.stdout.write(`id: ${nota.id}\narquivo: ${join(vault, arquivo)}\n`);
  } catch (erro) {
    const emBranco = new TextDecoder().decode(bytes).trim() === "";
    if (values.arquivo === undefined && !emBranco) resgatar(bytes);
    throw erro;
  }
}

function argumentosBusca(args: string[]) {
  const termos: string[] = [];
  let limite: string | undefined;
  let ajuda = false;
  const restantes = args.values();
  for (const arg of restantes) {
    if (arg === "--") termos.push(...restantes);
    else if (arg === "--help") ajuda = true;
    else if (arg === "--limite") limite = restantes.next().value ?? "";
    else if (arg.startsWith("--limite=")) limite = arg.slice("--limite=".length);
    else termos.push(arg);
  }
  return { consulta: termos.join(" "), limite, ajuda };
}

async function buscar(args: string[]): Promise<void> {
  const { consulta, limite, ajuda } = argumentosBusca(args);
  if (ajuda) {
    process.stdout.write(AJUDA);
    return;
  }
  if (consulta.trim() === "") throw new ErroAgora('Uso: agora buscar "termos" [--limite n]');
  if (limite !== undefined && !/^[1-9]\d*$/.test(limite)) {
    throw new ErroAgora("--limite deve ser um número inteiro maior que zero.");
  }

  const busca = await carregarBusca();
  const { resultados, avisos } = busca.buscar(vault, consulta, {
    interpretar: interpretarNota,
    ...(limite === undefined ? {} : { limite: Number(limite) }),
  });

  for (const { arquivo, motivo } of avisos) process.stderr.write(`aviso: ${arquivo}: ${motivo}\n`);
  if (resultados.length === 0) {
    process.stdout.write("Nenhum resultado encontrado.\n");
    return;
  }
  const blocos = resultados.map(({ titulo, secao, trecho, id }) =>
    [titulo, ...(secao ? [`  seção: ${secao}`] : []), `  ${trecho}`, `  id: ${id}`].join("\n"),
  );
  process.stdout.write(`${blocos.join("\n\n")}\n`);
}

function ler(args: string[]): void {
  const id = unico(argumentos(args, {}).positionals, "agora ler <id>");
  const salva = lerNota(vault, id);
  if (!salva) throw new ErroAgora(`Nota não encontrada: ${id}`);
  const { titulo, tags, criado, corpo } = salva.nota;
  process.stdout.write(`${titulo}\ntags: ${tags.join(", ")}\ncriado: ${criado}\n\n`);
  process.stdout.write(corpo);
}

async function ia(args: string[]): Promise<void> {
  const pergunta = unico(argumentos(args, {}).positionals, 'agora ia "pergunta"');
  const { lerChave, perguntar } = await import("../ia/index.ts");
  let comecou = false;
  try {
    for await (const trecho of perguntar(pergunta, { chave: lerChave() })) {
      process.stdout.write(trecho);
      comecou = true;
    }
  } finally {
    if (comecou) process.stdout.write("\n");
  }
}

async function executar([comando, ...args]: string[]): Promise<void> {
  if (comando === undefined || comando === "ajuda" || comando === "--help" || args[0] === "--help") {
    process.stdout.write(AJUDA);
  } else if (comando === "nova") {
    await nova(args);
  } else if (comando === "buscar") {
    await buscar(args);
  } else if (comando === "ler") {
    ler(args);
  } else if (comando === "ia") {
    await ia(args);
  } else {
    throw new ErroAgora(`Comando desconhecido: ${comando}. Veja "agora ajuda".`);
  }
}

process.stdout.on("error", (erro: NodeJS.ErrnoException) => {
  if (erro.code !== "EPIPE") throw erro;
});

try {
  await executar(process.argv.slice(2));
} catch (erro) {
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  process.stderr.write(`${erro instanceof ErroAgora ? "" : "Erro inesperado: "}${mensagem}\n`);
  process.exitCode = 1;
}
