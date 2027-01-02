import { JSDOM } from "jsdom";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { deveColarComoTexto, prepararHtml } from "./editor-colagem.ts";

const { window } = new JSDOM();

beforeAll(() => vi.stubGlobal("DOMParser", window.DOMParser));
afterAll(() => vi.unstubAllGlobals());

test("[E006] colar HTML formatado termina e mantém a formatação", () => {
  const html = "<p>um <b>dois</b></p>";
  expect(prepararHtml(html)).toContain("<strong>dois</strong>");
  expect(deveColarComoTexto(html, "um dois", ["text/html", "text/plain"])).toBe(false);
});

const ATAQUES = [
  "<img src=x onerror=alert(1)>",
  "<script>alert(1)</script>",
  "<svg onload=alert(1)><script>alert(1)</script></svg>",
  '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  '<a href="javascript:alert(1)" onclick="alert(1)">link</a>',
  "<math><mtext><table><mglyph><style><!--</style><img title='--&gt;&lt;img src=x onerror=alert(1)&gt;'>",
  '<form action="javascript:alert(1)"><button formaction="javascript:alert(1)">ir</button></form>',
];

test.each(ATAQUES.flatMap((ataque) => [ataque, `<p data-pm-slice="1 1 []">a<span data-cor="#ff8087">b</span></p>${ataque}`]))(
  "não deixa nada executável em %s",
  (ataque) => {
    const { body } = new window.DOMParser().parseFromString(prepararHtml(`<p>texto</p>${ataque}`), "text/html");
    expect(body.textContent).toContain("texto");
    for (const elemento of body.querySelectorAll("*")) {
      expect(elemento.localName).not.toMatch(/^(script|img|svg|iframe|form|button|style|math|object|embed|link|meta)$/);
      for (const { name, value } of elemento.attributes) {
        expect(name).not.toMatch(/^on|^src|action$/);
        expect(value).not.toMatch(/^\s*(javascript|data|vbscript):/i);
      }
    }
  },
);
