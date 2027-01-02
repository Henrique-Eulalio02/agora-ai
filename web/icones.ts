type Forma = [string, Record<string, string>];

const FORMAS = {
  notas: [
    ["path", { "d": "M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8" }],
    ["path", { "d": "M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z" }],
    ["path", { "d": "M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1" }],
  ],
  busca: [
    ["path", { "d": "m21 21-4.34-4.34" }],
    ["circle", { "cx": "11", "cy": "11", "r": "8" }],
  ],
  tags: [
    ["path", { "d": "M13.172 2a2 2 0 0 1 1.414.586l6.71 6.71a2.4 2.4 0 0 1 0 3.408l-4.592 4.592a2.4 2.4 0 0 1-3.408 0l-6.71-6.71A2 2 0 0 1 6 9.172V3a1 1 0 0 1 1-1z" }],
    ["path", { "d": "M2 7v6.172a2 2 0 0 0 .586 1.414l6.71 6.71a2.4 2.4 0 0 0 3.191.193" }],
    ["circle", { "cx": "10.5", "cy": "6.5", "r": ".5", "fill": "currentColor" }],
  ],
  nova: [
    ["path", { "d": "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" }],
    ["path", { "d": "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" }],
  ],
  abrir: [
    ["path", { "d": "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }],
    ["path", { "d": "M14 2v5a1 1 0 0 0 1 1h5" }],
    ["circle", { "cx": "11.5", "cy": "14.5", "r": "2.5" }],
    ["path", { "d": "M13.3 16.3 15 18" }],
  ],
  comandos: [
    ["path", { "d": "M12 19h8" }],
    ["path", { "d": "m4 17 6-6-6-6" }],
  ],
  grafo: [
    ["path", { "d": "m10.586 5.414-5.172 5.172" }],
    ["path", { "d": "m18.586 13.414-5.172 5.172" }],
    ["path", { "d": "M6 12h12" }],
    ["circle", { "cx": "12", "cy": "20", "r": "2" }],
    ["circle", { "cx": "12", "cy": "4", "r": "2" }],
    ["circle", { "cx": "20", "cy": "12", "r": "2" }],
    ["circle", { "cx": "4", "cy": "12", "r": "2" }],
  ],
  painelEsquerdo: [
    ["rect", { "width": "18", "height": "18", "x": "3", "y": "3", "rx": "2" }],
    ["path", { "d": "M9 3v18" }],
  ],
  painelDireito: [
    ["rect", { "width": "18", "height": "18", "x": "3", "y": "3", "rx": "2" }],
    ["path", { "d": "M15 3v18" }],
  ],
  mais: [
    ["path", { "d": "M5 12h14" }],
    ["path", { "d": "M12 5v14" }],
  ],
  fechar: [
    ["path", { "d": "M18 6 6 18" }],
    ["path", { "d": "m6 6 12 12" }],
  ],
  voltar: [
    ["path", { "d": "m12 19-7-7 7-7" }],
    ["path", { "d": "M19 12H5" }],
  ],
  avancar: [
    ["path", { "d": "M5 12h14" }],
    ["path", { "d": "m12 5 7 7-7 7" }],
  ],
  leitura: [
    ["path", { "d": "M12 5v16" }],
    ["path", { "d": "M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z" }],
  ],
  fonte: [
    ["path", { "d": "m18 16 4-4-4-4" }],
    ["path", { "d": "m6 8-4 4 4 4" }],
    ["path", { "d": "m14.5 4-5 16" }],
  ],
  seta: [
    ["path", { "d": "m9 18 6-6-6-6" }],
  ],
  data: [
    ["path", { "d": "M8 2v3" }],
    ["path", { "d": "M16 2v3" }],
    ["rect", { "x": "3", "y": "3", "width": "18", "height": "18", "rx": "2" }],
    ["path", { "d": "M3 9h18" }],
  ],
  tag: [
    ["path", { "d": "M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" }],
    ["circle", { "cx": "7.5", "cy": "7.5", "r": ".5", "fill": "currentColor" }],
  ],
  ordenar: [
    ["path", { "d": "m3 8 4-4 4 4" }],
    ["path", { "d": "M7 4v16" }],
    ["path", { "d": "M11 12h4" }],
    ["path", { "d": "M11 16h7" }],
    ["path", { "d": "M11 20h10" }],
  ],
  sumario: [
    ["path", { "d": "M3 5h.01" }],
    ["path", { "d": "M3 12h.01" }],
    ["path", { "d": "M3 19h.01" }],
    ["path", { "d": "M8 5h13" }],
    ["path", { "d": "M8 12h13" }],
    ["path", { "d": "M8 19h13" }],
  ],
  arquivo: [
    ["path", { "d": "M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" }],
    ["path", { "d": "M14 2v5a1 1 0 0 0 1 1h5" }],
    ["path", { "d": "M10 9H8" }],
    ["path", { "d": "M16 13H8" }],
    ["path", { "d": "M16 17H8" }],
  ],
  alerta: [
    ["circle", { "cx": "12", "cy": "12", "r": "10" }],
    ["line", { "x1": "12", "x2": "12", "y1": "8", "y2": "12" }],
    ["line", { "x1": "12", "x2": "12.01", "y1": "16", "y2": "16" }],
  ],
  desfazer: [
    ["path", { "d": "M9 14 4 9l5-5" }],
    ["path", { "d": "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11" }],
  ],
  refazer: [
    ["path", { "d": "m15 14 5-5-5-5" }],
    ["path", { "d": "M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13" }],
  ],
  negrito: [
    ["path", { "d": "M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8" }],
  ],
  italico: [
    ["line", { "x1": "19", "x2": "10", "y1": "4", "y2": "4" }],
    ["line", { "x1": "14", "x2": "5", "y1": "20", "y2": "20" }],
    ["line", { "x1": "15", "x2": "9", "y1": "4", "y2": "20" }],
  ],
  sublinhado: [
    ["path", { "d": "M6 4v6a6 6 0 0 0 12 0V4" }],
    ["line", { "x1": "4", "x2": "20", "y1": "20", "y2": "20" }],
  ],
  riscado: [
    ["path", { "d": "M16 4H9a3 3 0 0 0-2.83 4" }],
    ["path", { "d": "M14 12a4 4 0 0 1 0 8H6" }],
    ["line", { "x1": "4", "x2": "20", "y1": "12", "y2": "12" }],
  ],
  codigo: [
    ["path", { "d": "m16 18 6-6-6-6" }],
    ["path", { "d": "m8 6-6 6 6 6" }],
  ],
  realce: [
    ["path", { "d": "m9 11-6 6v3h9l3-3" }],
    ["path", { "d": "m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" }],
  ],
  cor: [
    ["path", { "d": "M4 20h16" }],
    ["path", { "d": "m6 16 6-12 6 12" }],
    ["path", { "d": "M8 12h8" }],
  ],
  topicos: [
    ["path", { "d": "M3 5h.01" }],
    ["path", { "d": "M3 12h.01" }],
    ["path", { "d": "M3 19h.01" }],
    ["path", { "d": "M8 5h13" }],
    ["path", { "d": "M8 12h13" }],
    ["path", { "d": "M8 19h13" }],
  ],
  numeros: [
    ["path", { "d": "M11 5h10" }],
    ["path", { "d": "M11 12h10" }],
    ["path", { "d": "M11 19h10" }],
    ["path", { "d": "M4 4h1v5" }],
    ["path", { "d": "M4 9h2" }],
    ["path", { "d": "M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02" }],
  ],
  tarefas: [
    ["path", { "d": "M13 5h8" }],
    ["path", { "d": "M13 12h8" }],
    ["path", { "d": "M13 19h8" }],
    ["path", { "d": "m3 17 2 2 4-4" }],
    ["rect", { "x": "3", "y": "4", "width": "6", "height": "6", "rx": "1" }],
  ],
  citacao: [
    ["path", { "d": "M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" }],
    ["path", { "d": "M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z" }],
  ],
  blocoDeCodigo: [
    ["path", { "d": "m10 9-3 3 3 3" }],
    ["path", { "d": "m14 15 3-3-3-3" }],
    ["rect", { "x": "3", "y": "3", "width": "18", "height": "18", "rx": "2" }],
  ],
  ligacao: [
    ["path", { "d": "m11 6 1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13" }],
    ["path", { "d": "m13 18-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11" }],
    ["path", { "d": "m9 15 6-6" }],
  ],
  limpar: [
    ["path", { "d": "M4 7V4h16v3" }],
    ["path", { "d": "M5 20h6" }],
    ["path", { "d": "M13 4 8 20" }],
    ["path", { "d": "m15 15 5 5" }],
    ["path", { "d": "m20 15-5 5" }],
  ],
  editar: [
    ["path", { "d": "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" }],
    ["path", { "d": "m15 5 4 4" }],
  ],
  conversa: [
    ["path", { "d": "M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" }],
    ["path", { "d": "M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502l-2.202-2.202A2 2 0 0 0 17.172 19H10a2 2 0 0 1-2-2v-1" }],
  ],
  questionario: [
    ["rect", { "width": "8", "height": "4", "x": "8", "y": "2", "rx": "1", "ry": "1" }],
    ["path", { "d": "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" }],
    ["path", { "d": "m9 14 2 2 4-4" }],
  ],
  subir: [
    ["path", { "d": "M8 6 12 2 16 6" }],
    ["path", { "d": "M12 2v20" }],
  ],
  descer: [
    ["path", { "d": "M8 18 12 22 16 18" }],
    ["path", { "d": "M12 2v20" }],
  ],
  enviar: [
    ["path", { "d": "m5 12 7-7 7 7" }],
    ["path", { "d": "M12 19V5" }],
  ],
  parar: [["rect", { "width": "14", "height": "14", "x": "5", "y": "5", "rx": "2", "fill": "currentColor" }]],
  certo: [["path", { "d": "M20 6 9 17l-5-5" }]],
  apagar: [
    ["path", { "d": "M10 11v6" }],
    ["path", { "d": "M14 11v6" }],
    ["path", { "d": "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }],
    ["path", { "d": "M3 6h18" }],
    ["path", { "d": "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }],
  ],
} satisfies Record<string, Forma[]>;

export type NomeIcone = keyof typeof FORMAS;

const SVG = "http://www.w3.org/2000/svg";

export function icone(nome: NomeIcone): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icone");
  svg.setAttribute("aria-hidden", "true");
  for (const [forma, atributos] of FORMAS[nome]) {
    const parte = document.createElementNS(SVG, forma);
    for (const [atributo, valor] of Object.entries(atributos)) parte.setAttribute(atributo, String(valor));
    svg.append(parte);
  }
  return svg;
}

function ehNomeIcone(nome: string | undefined): nome is NomeIcone {
  return nome !== undefined && Object.hasOwn(FORMAS, nome);
}

export function preencherIcones(raiz: ParentNode): void {
  for (const alvo of raiz.querySelectorAll<HTMLElement>("[data-icone]")) {
    const nome = alvo.dataset.icone;
    if (ehNomeIcone(nome)) alvo.prepend(icone(nome));
  }
}
