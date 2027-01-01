import { expect, test } from "vitest";
import type { ResumoNota } from "../src/contratos.ts";
import { notasComTag, resolverLigacao } from "./consultas.ts";

const nota = (titulo: string, tags: string[] = []): ResumoNota => ({
  id: `id-${titulo}`,
  titulo,
  tags,
  criado: "2027-01-01T00:00:00.000Z",
});

test("prefere o título exato e só depois ignora acentos e maiúsculas", () => {
  const notas = [nota("Pais"), nota("País")];
  expect(resolverLigacao("País", notas).nota?.titulo).toBe("País");
  expect(resolverLigacao("PAIS", notas).nota?.titulo).toBe("Pais");
});

test("separa a seção do título", () => {
  const notas = [nota("Repetida")];
  expect(resolverLigacao("Repetida#Outro", notas)).toEqual({ titulo: "Repetida", secao: "Outro", nota: notas[0] });
  expect(resolverLigacao("repetida#A#B", notas).secao).toBe("B");
  expect(resolverLigacao("#Outro", notas, notas[0])).toMatchObject({ secao: "Outro", nota: notas[0] });
});

test("título que contém # continua inteiro", () => {
  const notas = [nota("C#"), nota("C")];
  expect(resolverLigacao("C#", notas)).toEqual({ titulo: "C#", nota: notas[0] });
  expect(resolverLigacao("F#", notas)).toEqual({ titulo: "F#" });
});

test("nota inexistente sugere só o título, sem a seção", () => {
  expect(resolverLigacao("Nova#Parte", [])).toEqual({ titulo: "Nova" });
  expect(resolverLigacao(" Nova ", [])).toEqual({ titulo: "Nova" });
});

test("tag encontra todas as notas, com preferência pela igual", () => {
  const notas = [...Array.from({ length: 14 }, (_, i) => nota(`N${i}`, ["ml"])), nota("Outra", ["mlops"])];
  expect(notasComTag("ml", notas)).toHaveLength(14);
  expect(notasComTag("ML", notas)).toHaveLength(14);
  expect(notasComTag("mlo", notas).map((n) => n.titulo)).toEqual(["Outra"]);
  expect(notasComTag("nada", notas)).toEqual([]);
});
