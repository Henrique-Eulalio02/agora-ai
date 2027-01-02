import type { Mermaid } from "mermaid";
import type { PedidoDeDesenho, RespostaDoDesenho } from "./diagrama.ts";

const CORES = ["#5b3fa3", "#2f5d8c", "#2c6e63", "#8a4a6b", "#7a5a2b", "#4b5a9e", "#6b3f7f", "#3f6b3a"];

const numerar = (prefixo: string, inicio: number, total: number, cor: (indice: number) => string | undefined) =>
  Object.fromEntries(Array.from({ length: total }, (_, indice) => [`${prefixo}${indice + inicio}`, cor(indice)]));

const corDaVez = (indice: number) => CORES[indice % CORES.length];

const CONFIGURACAO = {
  startOnLoad: false,
  securityLevel: "strict",
  suppressErrorRendering: true,
  theme: "base",
  darkMode: true,
  fontFamily: "-apple-system, BlinkMacSystemFont, Inter, Segoe UI, Roboto, sans-serif",
  themeVariables: {
    darkMode: true,
    background: "#17151b",
    primaryColor: "#33284f",
    primaryTextColor: "#dedbe6",
    primaryBorderColor: "#8b5cf6",
    secondaryColor: "#2b3350",
    tertiaryColor: "#282531",
    lineColor: "#a8a2b5",
    textColor: "#dedbe6",
    edgeLabelBackground: "#282531",
    noteBkgColor: "#282531",
    noteTextColor: "#dedbe6",
    ...numerar("pie", 1, 12, corDaVez),
    pieOpacity: "1",
    pieStrokeColor: "#17151b",
    pieOuterStrokeColor: "#17151b",
    pieSectionTextColor: "#ffffff",
    ...numerar("cScale", 0, 12, corDaVez),
    ...numerar("cScaleInv", 0, 12, () => "#a8a2b5"),
    ...numerar("cScaleLabel", 0, 12, () => "#ffffff"),
    git0: "#5b3fa3",
    gitBranchLabel0: "#ffffff",
    xyChart: { backgroundColor: "#17151b", plotColorPalette: "#8b5cf6, #5fa8d3, #6ecf97, #e0a458" },
  },
} as const;

function carregarMermaid(): Promise<Mermaid> {
  return new Promise((pronto, falhar) => {
    const script = document.createElement("script");
    script.src = "/vendor/mermaid.js";
    script.onload = () => {
      const { mermaid } = globalThis as unknown as { mermaid: Mermaid };
      mermaid.initialize(CONFIGURACAO);
      pronto(mermaid);
    };
    script.onerror = () => falhar(new Error("Mermaid indisponível."));
    document.head.append(script);
  });
}

async function mostrarImagem(svg: string): Promise<void> {
  const imagem = new Image();
  imagem.alt = "";
  imagem.style.cssText = "display:block;width:100%;height:100vh";
  imagem.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await imagem.decode();
  document.body.style.margin = "0";
  document.body.style.overflow = "hidden";
  document.body.replaceChildren(imagem);
}

async function desenhar(pedido: PedidoDeDesenho): Promise<RespostaDoDesenho> {
  if (pedido.formato === "svg") {
    await mostrarImagem(pedido.codigo);
    return { tipo: "desenhado" };
  }
  const mermaid = await carregarMermaid();
  const espaco = pedido.largura === undefined ? {} : { availableWidth: pedido.largura };
  const { svg, width, height } = await mermaid.render("diagrama", pedido.codigo, espaco);
  await mostrarImagem(svg);
  return { tipo: "desenhado", tamanho: { largura: width, altura: height } };
}

window.addEventListener("message", (evento: MessageEvent<PedidoDeDesenho>) => {
  const [porta] = evento.ports;
  if (evento.source !== window.parent || !porta) return;
  desenhar(evento.data).then(
    (resposta) => porta.postMessage(resposta),
    () => porta.postMessage({ tipo: "falha" } satisfies RespostaDoDesenho),
  );
});
