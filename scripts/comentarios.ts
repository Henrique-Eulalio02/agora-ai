import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseSync } from "oxc-parser";

const SCRIPT = /\.[cm]?[jt]sx?$/;
const SHELL = /\.sh$|^\.githooks\//;

export function linhasComComentario(arquivo: string, codigo: string): number[] {
  const linhas = codigo.split("\n");

  if (SCRIPT.test(arquivo)) {
    const { comments, errors } = parseSync(arquivo, codigo);
    if (errors.length > 0) throw new Error(`${arquivo}: não foi possível ler o código.`);
    return comments.map((c) => codigo.slice(0, c.start).split("\n").length);
  }

  const numerar = (padrao: RegExp) =>
    linhas.flatMap((linha, i) => (padrao.test(linha) && !(i === 0 && linha.startsWith("#!")) ? [i + 1] : []));

  if (SHELL.test(arquivo)) return numerar(/(^|\s)#/);
  if (/\.css$/.test(arquivo)) return numerar(/\/\*/);
  if (/\.html$/.test(arquivo)) return numerar(/<!--/);
  return [];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arquivos = execFileSync("git", ["ls-files", "-z", "-co", "--exclude-standard"], { encoding: "utf8" })
    .split("\0")
    .filter((a) => a && existsSync(a));
  const achados = arquivos.flatMap((a) =>
    /\.([cm]?[jt]sx?|sh|css|html)$|^\.githooks\//.test(a)
      ? linhasComComentario(a, readFileSync(a, "utf8")).map((linha) => `${a}:${linha}`)
      : [],
  );
  for (const achado of achados) console.error(`Comentário no código: ${achado}`);
  if (achados.length > 0) process.exit(1);
  console.log("Código sem comentários.");
}
