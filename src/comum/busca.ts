import { silenciarAvisoQueComeca } from "./avisos.ts";

async function importarEmSilencio() {
  const restaurar = silenciarAvisoQueComeca("SQLite is an experimental feature");
  try {
    return await import("../busca/index.ts");
  } finally {
    restaurar();
  }
}

let carregamento: ReturnType<typeof importarEmSilencio> | undefined;

export function carregarBusca(): ReturnType<typeof importarEmSilencio> {
  carregamento ??= importarEmSilencio();
  return carregamento;
}
