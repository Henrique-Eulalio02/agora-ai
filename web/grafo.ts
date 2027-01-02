import { criar } from "./dom.ts";
import { calcularPosicoes, montarGrafo, type NoGrafo, type Ponto } from "./grafo-dados.ts";
import type { DesenharGrafo } from "./tipos.ts";

const NS = "http://www.w3.org/2000/svg";
const LIMITE_DO_ROTULO = 28;
const ESCALA_MINIMA = 0.05;
const ESCALA_MAXIMA = 4;
const ESCALA_MAXIMA_AO_ENQUADRAR = 1.5;
const MARGEM = 60;
const FOLGA_DO_ARRASTO = 4;
const SENSIBILIDADE_DA_RODA = 0.0015;
const PIXELS_POR_LINHA = 16;

interface Desenho {
  no: NoGrafo;
  grupo: SVGGElement;
  ponto: Ponto;
  vizinhos: Set<Desenho>;
  linhas: Linha[];
}

interface Linha {
  elemento: SVGLineElement;
  origem: Desenho;
  destino: Desenho;
}

interface Gesto {
  ponteiro: number;
  alvo: Desenho | undefined;
  inicio: Ponto;
  ultimo: Ponto;
  arrastou: boolean;
}

const grafemas = new Intl.Segmenter("pt-BR", { granularity: "grapheme" });

function truncar(texto: string): string {
  const partes = Array.from(grafemas.segment(texto), (parte) => parte.segment);
  if (partes.length <= LIMITE_DO_ROTULO) return texto;
  return `${partes.slice(0, LIMITE_DO_ROTULO - 1).join("").trimEnd()}…`;
}

function criarSvg<K extends keyof SVGElementTagNameMap>(
  nome: K,
  atributos: Record<string, string> = {},
): SVGElementTagNameMap[K] {
  const novo = document.createElementNS(NS, nome);
  for (const [atributo, valor] of Object.entries(atributos)) novo.setAttribute(atributo, valor);
  return novo;
}

function descrever({ tipo, rotulo, ligacoes }: NoGrafo): string {
  if (tipo === "tag") return `Tag ${rotulo}, ${ligacoes} ${ligacoes === 1 ? "nota" : "notas"}`;
  return `Nota ${rotulo}, ${ligacoes} ${ligacoes === 1 ? "tag" : "tags"}`;
}

function criarGrupo(no: NoGrafo): SVGGElement {
  const raio = 4 + 2 * Math.sqrt(no.ligacoes);
  const grupo = criarSvg("g", {
    class: no.tipo === "tag" ? "no tag-no" : "no",
    tabindex: "0",
    role: "button",
    "aria-label": descrever(no),
  });
  const rotulo = criarSvg("text", { y: String(raio + 14) });
  rotulo.textContent = truncar(no.rotulo);
  grupo.append(criarSvg("circle", { r: String(raio) }), rotulo);
  return grupo;
}

function limitar(valor: number, minimo: number, maximo: number): number {
  return Math.min(maximo, Math.max(minimo, valor));
}

export const desenharGrafo: DesenharGrafo = (destino, { notas, abrirNota, abrirTag }) => {
  if (notas.length === 0) {
    const aviso = criar("p", "Nenhuma nota para mostrar no grafo.", "painel-vazio");
    destino.replaceChildren(aviso);
    return () => aviso.remove();
  }

  const grafo = montarGrafo(notas);
  const posicoes = calcularPosicoes(grafo);
  const svg = criarSvg("svg", { class: "grafo", role: "group", "aria-label": "Grafo de notas e tags" });
  const cena = criarSvg("g");
  const camadaDeLinhas = criarSvg("g", { "aria-hidden": "true" });
  const camadaDeNos = criarSvg("g");
  cena.append(camadaDeLinhas, camadaDeNos);
  svg.append(cena);

  const desenhos = new Map<string, Desenho>(
    grafo.nos.map((no) => {
      const ponto = { ...posicoes.get(no.id)! };
      return [no.id, { no, grupo: criarGrupo(no), ponto, vizinhos: new Set(), linhas: [] }];
    }),
  );
  const porGrupo = new Map<Element, Desenho>();

  const posicionarLinha = ({ elemento, origem, destino: fim }: Linha): void => {
    elemento.setAttribute("x1", String(origem.ponto.x));
    elemento.setAttribute("y1", String(origem.ponto.y));
    elemento.setAttribute("x2", String(fim.ponto.x));
    elemento.setAttribute("y2", String(fim.ponto.y));
  };

  const posicionarNo = ({ grupo, ponto, linhas }: Desenho): void => {
    grupo.setAttribute("transform", `translate(${ponto.x} ${ponto.y})`);
    linhas.forEach(posicionarLinha);
  };

  const linhas = grafo.arestas.map((aresta): Linha => {
    const linha = {
      elemento: criarSvg("line"),
      origem: desenhos.get(aresta.origem)!,
      destino: desenhos.get(aresta.destino)!,
    };
    linha.origem.linhas.push(linha);
    linha.destino.linhas.push(linha);
    linha.origem.vizinhos.add(linha.destino);
    linha.destino.vizinhos.add(linha.origem);
    camadaDeLinhas.append(linha.elemento);
    return linha;
  });

  for (const desenho of desenhos.values()) {
    porGrupo.set(desenho.grupo, desenho);
    posicionarNo(desenho);
    camadaDeNos.append(desenho.grupo);
  }

  const controle = new AbortController();
  const { signal } = controle;
  const vista = { x: 0, y: 0, escala: 1 };
  let tamanho = { largura: 0, altura: 0 };
  let ajustadaPeloUsuario = false;
  let gesto: Gesto | undefined;
  let sobPonteiro: Desenho | undefined;
  let comFoco: Desenho | undefined;

  const aplicarVista = (): void => {
    cena.setAttribute("transform", `translate(${vista.x} ${vista.y}) scale(${vista.escala})`);
  };

  const enquadrar = (): void => {
    const pontos = Array.from(desenhos.values(), (desenho) => desenho.ponto);
    const xs = pontos.map((ponto) => ponto.x);
    const ys = pontos.map((ponto) => ponto.y);
    const [menorX, maiorX] = [Math.min(...xs), Math.max(...xs)];
    const [menorY, maiorY] = [Math.min(...ys), Math.max(...ys)];
    const { largura, altura } = tamanho;
    vista.escala = limitar(
      Math.min(
        (largura - 2 * MARGEM) / Math.max(1, maiorX - menorX),
        (altura - 2 * MARGEM) / Math.max(1, maiorY - menorY),
      ),
      ESCALA_MINIMA,
      ESCALA_MAXIMA_AO_ENQUADRAR,
    );
    vista.x = largura / 2 - ((menorX + maiorX) / 2) * vista.escala;
    vista.y = altura / 2 - ((menorY + maiorY) / 2) * vista.escala;
  };

  const ajustarAoTamanho = (): void => {
    const largura = svg.clientWidth;
    const altura = svg.clientHeight;
    if (largura === 0 || altura === 0) return;
    const anterior = tamanho;
    tamanho = { largura, altura };
    if (ajustadaPeloUsuario) {
      vista.x += (largura - anterior.largura) / 2;
      vista.y += (altura - anterior.altura) / 2;
    } else {
      enquadrar();
    }
    aplicarVista();
  };

  const realcar = (): void => {
    const foco = gesto?.alvo ?? sobPonteiro ?? comFoco;
    svg.classList.toggle("com-foco", foco !== undefined);
    for (const desenho of desenhos.values()) {
      desenho.grupo.classList.toggle("ativo", desenho === foco);
      desenho.grupo.classList.toggle(
        "vizinho",
        foco !== undefined && (desenho === foco || foco.vizinhos.has(desenho)),
      );
    }
    for (const linha of linhas) {
      linha.elemento.classList.toggle("vizinho", linha.origem === foco || linha.destino === foco);
    }
  };

  const abrir = ({ no }: Desenho): void => {
    if (no.tipo === "nota") abrirNota(no.chave);
    else abrirTag(no.chave);
  };

  const desenhoEm = (alvo: EventTarget | null): Desenho | undefined => {
    const grupo = alvo instanceof Element ? alvo.closest(".no") : null;
    return grupo ? porGrupo.get(grupo) : undefined;
  };

  for (const desenho of desenhos.values()) {
    const { grupo } = desenho;
    grupo.addEventListener(
      "pointerenter",
      () => {
        sobPonteiro = desenho;
        realcar();
      },
      { signal },
    );
    grupo.addEventListener(
      "pointerleave",
      () => {
        sobPonteiro = undefined;
        realcar();
      },
      { signal },
    );
    grupo.addEventListener(
      "focus",
      () => {
        comFoco = desenho;
        realcar();
      },
      { signal },
    );
    grupo.addEventListener(
      "blur",
      () => {
        comFoco = undefined;
        realcar();
      },
      { signal },
    );
    grupo.addEventListener(
      "keydown",
      (evento) => {
        if (evento.key !== "Enter" && evento.key !== " ") return;
        evento.preventDefault();
        abrir(desenho);
      },
      { signal },
    );
  }

  let clicado: Desenho | undefined;

  svg.addEventListener(
    "pointerdown",
    (evento) => {
      if (evento.button !== 0 || gesto) return;
      evento.preventDefault();
      const ponto = { x: evento.clientX, y: evento.clientY };
      clicado = undefined;
      gesto = {
        ponteiro: evento.pointerId,
        alvo: desenhoEm(evento.target),
        inicio: ponto,
        ultimo: ponto,
        arrastou: false,
      };
      svg.setPointerCapture(evento.pointerId);
      realcar();
    },
    { signal },
  );

  svg.addEventListener(
    "pointermove",
    (evento) => {
      if (!gesto || evento.pointerId !== gesto.ponteiro) return;
      const ponto = { x: evento.clientX, y: evento.clientY };
      if (!gesto.arrastou) {
        if (Math.hypot(ponto.x - gesto.inicio.x, ponto.y - gesto.inicio.y) < FOLGA_DO_ARRASTO) return;
        gesto.arrastou = true;
      }
      const dx = ponto.x - gesto.ultimo.x;
      const dy = ponto.y - gesto.ultimo.y;
      gesto.ultimo = ponto;
      if (gesto.alvo) {
        gesto.alvo.ponto.x += dx / vista.escala;
        gesto.alvo.ponto.y += dy / vista.escala;
        posicionarNo(gesto.alvo);
      } else {
        ajustadaPeloUsuario = true;
        vista.x += dx;
        vista.y += dy;
        aplicarVista();
      }
    },
    { signal },
  );

  const terminarGesto = (evento: PointerEvent): void => {
    if (!gesto || evento.pointerId !== gesto.ponteiro) return;
    clicado = evento.type === "pointerup" && !gesto.arrastou ? gesto.alvo : undefined;
    gesto = undefined;
    realcar();
  };
  svg.addEventListener("pointerup", terminarGesto, { signal });
  svg.addEventListener("pointercancel", terminarGesto, { signal });
  svg.addEventListener("lostpointercapture", terminarGesto, { signal });

  svg.addEventListener(
    "click",
    (evento) => {
      const escolhido = evento.detail === 0 ? desenhoEm(evento.target) : clicado;
      clicado = undefined;
      if (escolhido) abrir(escolhido);
    },
    { signal },
  );

  svg.addEventListener(
    "wheel",
    (evento) => {
      evento.preventDefault();
      const area = svg.getBoundingClientRect();
      const x = evento.clientX - area.left;
      const y = evento.clientY - area.top;
      const unidade = evento.deltaMode === WheelEvent.DOM_DELTA_LINE ? PIXELS_POR_LINHA : 1;
      const escala = limitar(
        vista.escala * Math.exp(-evento.deltaY * unidade * SENSIBILIDADE_DA_RODA),
        ESCALA_MINIMA,
        ESCALA_MAXIMA,
      );
      const razao = escala / vista.escala;
      vista.x = x - (x - vista.x) * razao;
      vista.y = y - (y - vista.y) * razao;
      vista.escala = escala;
      ajustadaPeloUsuario = true;
      aplicarVista();
    },
    { signal, passive: false },
  );

  destino.replaceChildren(svg);
  ajustarAoTamanho();
  const observador = new ResizeObserver(ajustarAoTamanho);
  observador.observe(svg);

  return () => {
    controle.abort();
    observador.disconnect();
    svg.remove();
  };
};
