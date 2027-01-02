export async function* lerLinhas(corpo: ReadableStream<Uint8Array>): AsyncGenerator<string, void> {
  const leitor = corpo.getReader();
  const decodificador = new TextDecoder();
  let pendente = "";
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      pendente += done ? decodificador.decode() : decodificador.decode(value, { stream: true });
      const linhas = pendente.split("\n");
      pendente = linhas.pop() ?? "";
      yield* linhas.filter((linha) => linha !== "");
      if (done) break;
    }
    if (pendente !== "") yield pendente;
  } finally {
    await leitor.cancel().catch(() => undefined);
  }
}
