import { expect, test } from "vitest";
import { lerLinhas } from "./linhas.ts";

async function ler(...partes: Uint8Array[]): Promise<string[]> {
  const corpo = new ReadableStream<Uint8Array>({
    start(controle) {
      for (const parte of partes) controle.enqueue(parte);
      controle.close();
    },
  });
  const linhas: string[] = [];
  for await (const linha of lerLinhas(corpo)) linhas.push(linha);
  return linhas;
}

const bytes = (texto: string) => new TextEncoder().encode(texto);

test("junta linhas e acentos cortados entre partes", async () => {
  const inteiro = bytes("célula\nação\n");
  const umPorVez = Array.from(inteiro, (_, indice) => inteiro.slice(indice, indice + 1));
  expect(await ler(...umPorVez)).toEqual(["célula", "ação"]);
});

test("separa várias linhas da mesma parte e aceita o fim sem quebra", async () => {
  expect(await ler(bytes("a\n\nb\nc"))).toEqual(["a", "b", "c"]);
});

test("cancela a leitura quando quem lê desiste", async () => {
  let cancelada = false;
  const corpo = new ReadableStream<Uint8Array>({
    start: (controle) => controle.enqueue(bytes("a\nb\n")),
    cancel: () => {
      cancelada = true;
    },
  });
  for await (const linha of lerLinhas(corpo)) {
    expect(linha).toBe("a");
    break;
  }
  expect(cancelada).toBe(true);
});
