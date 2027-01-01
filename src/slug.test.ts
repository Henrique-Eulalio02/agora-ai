import { expect, test } from "vitest";
import { slug } from "./slug.js";

test("remove acentos e espaços", () => {
  expect(slug("  Estatística Básica! ")).toBe("estatistica-basica");
});
