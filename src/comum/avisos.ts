export function silenciarAvisoQueComeca(inicio: string): () => void {
  const emitirOriginal = process.emitWarning;
  process.emitWarning = ((aviso: string | Error, ...resto: unknown[]) => {
    if (String(aviso).startsWith(inicio)) return;
    Reflect.apply(emitirOriginal, process, [aviso, ...resto]);
  }) as typeof process.emitWarning;
  return () => {
    process.emitWarning = emitirOriginal;
  };
}
