import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  ErroAgora,
  type AbrirNota,
  type CriarNota,
  type EditarNota,
  type EntradaNota,
  type ExcluirNota,
  type LerNota,
  type ListarNotas,
  type Nota,
  type NotaSalva,
  type RespostaBusca,
} from "../contratos.ts";
import { slug } from "../slug.ts";
import { interpretarNota, reescreverNota, serializarNota } from "./formato.ts";

export { interpretarNota };

const LIMITE_NOME = 80;
const LIXEIRA = ".agora/lixeira";
const MUDOU_NO_DISCO = "A nota mudou no disco depois que você a abriu. Nada foi gravado.";

const codigo = (erro: unknown): string | undefined => (erro as NodeJS.ErrnoException).code;

export function validarTitulo(titulo: string): string {
  if (/[\r\n\u2028\u2029]/.test(titulo)) throw new ErroAgora("O título não pode ter quebra de linha.");
  const limpo = titulo.trim();
  if (limpo === "") throw new ErroAgora("O título não pode ficar em branco.");
  return limpo;
}

function limparTags(tags: EntradaNota["tags"] = []): string[] {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))];
}

function tagsEditadas(atuais: string[], novas: EntradaNota["tags"]): string[] {
  if (novas === undefined) return atuais;
  const limpas = limparTags(novas);
  return JSON.stringify(limpas) === JSON.stringify(limparTags(atuais)) ? atuais : limpas;
}

function falhaDeEscrita(vault: string, acao: string, erro: unknown): ErroAgora {
  if (erro instanceof ErroAgora) return erro;
  return new ErroAgora(`Não foi possível ${acao} a nota em ${vault} (${codigo(erro) ?? String(erro)}).`, "ambiente");
}

export const criarNota: CriarNota = (vault, entrada) => {
  const titulo = validarTitulo(entrada.titulo);
  if (entrada.corpo.trim() === "") throw new ErroAgora("O corpo da nota não pode ficar em branco.");
  const nota: Nota = {
    id: randomUUID(),
    titulo,
    tags: limparTags(entrada.tags),
    criado: new Date().toISOString(),
    corpo: entrada.corpo,
  };
  try {
    return { nota, arquivo: gravar(vault, nota) };
  } catch (erro) {
    throw falhaDeEscrita(vault, "gravar", erro);
  }
};

function gravar(vault: string, nota: Nota): string {
  mkdirSync(vault, { recursive: true });
  const base = slug(nota.titulo).slice(0, LIMITE_NOME).replace(/-+$/, "") || "nota";
  const temporario = join(vault, `.${nota.id}.tmp`);
  try {
    writeFileSync(temporario, serializarNota(nota), { flag: "wx" });
    return ligarComNomeLivre(temporario, vault, base);
  } finally {
    rmSync(temporario, { force: true });
  }
}

function ligarComNomeLivre(origem: string, pasta: string, base: string): string {
  for (let n = 1; ; n++) {
    const arquivo = n === 1 ? `${base}.md` : `${base}-${n}.md`;
    try {
      linkSync(origem, join(pasta, arquivo));
      return arquivo;
    } catch (erro) {
      if (codigo(erro) !== "EEXIST") throw erro;
    }
  }
}

function arquivosDoVault(vault: string): string[] {
  try {
    return readdirSync(vault, { withFileTypes: true })
      .filter((entrada) => entrada.isFile() && entrada.name.endsWith(".md"))
      .map((entrada) => entrada.name)
      .sort();
  } catch (erro) {
    if (codigo(erro) === "ENOENT") return [];
    throw new ErroAgora(`Não foi possível ler o vault ${vault} (${codigo(erro) ?? String(erro)}).`, "ambiente");
  }
}

interface NotaLida extends NotaSalva {
  conteudo: string;
}

type Leitura = NotaLida | RespostaBusca["avisos"][number];

function lerTexto(caminho: string): string {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(readFileSync(caminho));
}

function* lerVault(vault: string): Generator<Leitura> {
  for (const arquivo of arquivosDoVault(vault)) {
    try {
      const conteudo = lerTexto(join(vault, arquivo));
      yield { nota: interpretarNota(conteudo), arquivo, conteudo };
    } catch (erro) {
      yield { arquivo, motivo: motivoDaFalha(erro) };
    }
  }
}

function motivoDaFalha(erro: unknown): string {
  if (erro instanceof ErroAgora) return erro.message;
  if (codigo(erro) === "ERR_ENCODING_INVALID_ENCODED_DATA") return "O arquivo não é um texto UTF-8 válido.";
  return `Não foi possível ler o arquivo (${codigo(erro) ?? String(erro)}).`;
}

function localizar(vault: string, id: string): NotaLida | undefined {
  for (const leitura of lerVault(vault)) {
    if ("nota" in leitura && leitura.nota.id === id) return leitura;
  }
  return undefined;
}

export const lerNota: LerNota = (vault, id) => {
  const lida = localizar(vault, id);
  return lida && { nota: lida.nota, arquivo: lida.arquivo };
};

const versaoDe = (conteudo: string): string => createHash("sha256").update(conteudo).digest("hex");

export const abrirNota: AbrirNota = (vault, id) => {
  const lida = localizar(vault, id);
  return lida && { nota: lida.nota, arquivo: lida.arquivo, versao: versaoDe(lida.conteudo) };
};

function exigirVersao(conteudo: string, versao: string): void {
  if (versaoDe(conteudo) !== versao) throw new ErroAgora(MUDOU_NO_DISCO, "conflito");
}

function mesmaNota(a: Nota, b: Nota): boolean {
  return JSON.stringify([a.titulo, a.tags, a.corpo]) === JSON.stringify([b.titulo, b.tags, b.corpo]);
}

function conteudoEditado(conteudo: string, atual: Nota, nova: Nota): string {
  try {
    const editado = reescreverNota(conteudo, atual, nova);
    const relida = interpretarNota(editado);
    if (relida.id === atual.id && relida.criado === atual.criado && mesmaNota(relida, nova)) return editado;
  } catch (erro) {
    throw new ErroAgora(`O cabeçalho da nota não pôde ser atualizado (${motivoDaFalha(erro)}).`, "ambiente");
  }
  throw new ErroAgora("O cabeçalho da nota não pôde ser atualizado sem perder dados. Nada foi gravado.", "ambiente");
}

function substituir(caminho: string, versao: string, conteudo: string, temporario: string): void {
  try {
    writeFileSync(temporario, conteudo, { flag: "wx" });
    chmodSync(temporario, statSync(caminho).mode & 0o777);
    exigirVersao(lerTexto(caminho), versao);
    renameSync(temporario, caminho);
  } finally {
    rmSync(temporario, { force: true });
  }
}

export const editarNota: EditarNota = (vault, id, versao, entrada) => {
  const lida = localizar(vault, id);
  if (!lida) return undefined;
  const { nota: atual, arquivo, conteudo } = lida;
  exigirVersao(conteudo, versao);
  const nova: Nota = {
    ...atual,
    titulo: entrada.titulo === atual.titulo ? atual.titulo : validarTitulo(entrada.titulo),
    tags: tagsEditadas(atual.tags, entrada.tags),
    corpo: entrada.corpo,
  };
  if (mesmaNota(atual, nova)) return { nota: atual, arquivo, versao };
  if (nova.corpo.trim() === "" && nova.corpo !== atual.corpo) {
    throw new ErroAgora("O corpo da nota não pode ficar em branco.");
  }
  const editado = conteudoEditado(conteudo, atual, nova);
  try {
    substituir(join(vault, arquivo), versao, editado, join(vault, `.${randomUUID()}.tmp`));
  } catch (erro) {
    throw falhaDeEscrita(vault, "gravar", erro);
  }
  return { nota: nova, arquivo, versao: versaoDe(editado) };
};

export const excluirNota: ExcluirNota = (vault, id, versao) => {
  const lida = localizar(vault, id);
  if (!lida) return undefined;
  const origem = join(vault, lida.arquivo);
  const pasta = join(vault, LIXEIRA);
  try {
    mkdirSync(pasta, { recursive: true });
    exigirVersao(lerTexto(origem), versao);
    const guardada = ligarComNomeLivre(origem, pasta, lida.arquivo.replace(/\.md$/, ""));
    rmSync(origem);
    return { arquivo: `${LIXEIRA}/${guardada}` };
  } catch (erro) {
    throw falhaDeEscrita(vault, "excluir", erro);
  }
};

const instante = (criado: string): number => Date.parse(criado) || 0;

function separarIdsRepetidos(leituras: Leitura[]): Leitura[] {
  const arquivoPorId = new Map<string, string>();
  return leituras.map((leitura) => {
    if (!("nota" in leitura)) return leitura;
    const { arquivo, nota } = leitura;
    const primeiro = arquivoPorId.get(nota.id);
    if (primeiro !== undefined) {
      return { arquivo, motivo: `Mesmo id de ${primeiro}; só ${primeiro} pode ser aberto.` };
    }
    arquivoPorId.set(nota.id, arquivo);
    return leitura;
  });
}

export const listarNotas: ListarNotas = (vault) => {
  const leituras = separarIdsRepetidos([...lerVault(vault)]);
  return {
    notas: leituras
      .flatMap((leitura) => ("nota" in leitura ? [leitura.nota] : []))
      .map(({ id, titulo, tags, criado }) => ({ id, titulo, tags, criado }))
      .sort((a, b) => instante(b.criado) - instante(a.criado)),
    avisos: leituras.flatMap((leitura) => ("motivo" in leitura ? [leitura] : [])),
  };
};
