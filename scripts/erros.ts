/** Confere se o mural de erros está completo e se cada erro tem uma verificação que existe. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CAMPOS = ["Data", "Ocorrências", "Sintoma", "Causa", "Correção", "Regra", "Verificação"];

export function validarMural(raiz: string): string[] {
  const caminho = join(raiz, "ERROS.md");
  if (!existsSync(caminho)) return ["ERROS.md não existe."];

  const [inicio = "", ...comentarios] = readFileSync(caminho, "utf8").split("<!--");
  if (comentarios.some((c) => !c.includes("-->"))) return ["Há um comentário sem fechar."];
  const texto = inicio + comentarios.map((c) => c.slice(c.indexOf("-->") + 3)).join("");

  const entradas = texto.split(/^## /m).slice(1);
  const problemas: string[] = [];

  entradas.forEach((entrada, i) => {
    const titulo = entrada.split("\n", 1)[0] ?? "";
    const id = `E${String(i + 1).padStart(3, "0")}`;
    if (!new RegExp(`^${id} — \\S`).test(titulo)) {
      problemas.push(`Esperava "## ${id} — título", encontrei "## ${titulo}".`);
      return;
    }

    const valores = (campo: string) =>
      [...entrada.matchAll(/^- \*\*(.+?):\*\*[ \t]*(.*)$/gm)]
        .filter((m) => m[1] === campo && m[2]?.trim())
        .map((m) => m[2]!.trim());

    for (const campo of CAMPOS) {
      if (valores(campo).length !== 1) problemas.push(`${id}: preencha "${campo}" uma única vez.`);
    }

    const ocorrencias = valores("Ocorrências")[0] ?? "";
    if (!/^[1-9]\d*$/.test(ocorrencias)) {
      problemas.push(`${id}: "Ocorrências" deve ser um número a partir de 1.`);
    } else if (valores("Reincidência").length !== Number(ocorrencias) - 1) {
      problemas.push(`${id}: cada repetição precisa de uma linha "Reincidência".`);
    }

    const problema = conferirVerificacao(raiz, id, valores("Verificação")[0] ?? "");
    if (problema) problemas.push(`${id}: ${problema}`);
  });

  return problemas;
}

function conferirVerificacao(raiz: string, id: string, verificacao: string): string | null {
  const [, tipo, alvo] = /^(teste|ci):(\S+)$/.exec(verificacao) ?? [];
  if (!tipo || !alvo) return 'a verificação deve ser "teste:arquivo" ou "ci:job".';

  if (tipo === "ci") {
    const ci = join(raiz, ".github/workflows/ci.yml");
    const jobs = existsSync(ci) ? (readFileSync(ci, "utf8").split(/^jobs:\s*$/m)[1] ?? "") : "";
    return jobs.split("\n").includes(`  ${alvo}:`) ? null : `o job "${alvo}" não existe no ci.yml.`;
  }

  if (!/\.test\.tsx?$/.test(alvo)) return `"${alvo}" não é um arquivo de teste.`;
  const arquivo = join(raiz, alvo);
  if (!existsSync(arquivo)) return `o teste "${alvo}" não existe.`;
  const linhas = readFileSync(arquivo, "utf8").split("\n").filter((l) => l.includes(`[${id}]`));
  const ativo = linhas.some((l) => /^\s*(test|it)(\.each\(.*\))?\(/.test(l));
  return ativo ? null : `"${alvo}" não tem um teste ativo com [${id}] no nome.`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problemas = validarMural(process.cwd());
  for (const p of problemas) console.error(`ERROS.md: ${p}`);
  if (problemas.length > 0) process.exit(1);
  console.log("Mural de erros em ordem.");
}
