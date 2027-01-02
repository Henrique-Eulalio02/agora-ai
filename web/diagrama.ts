import { prepararSvg } from "./diagrama-svg.ts";
import { criar, criarBotao } from "./dom.ts";

const ESPERA_MAXIMA_MS = 20000;
const MENOR_ESCALA_LEGIVEL = 0.5;
const FALHA = "Não foi possível desenhar este diagrama. O código pode ter um erro de sintaxe.";

export const DIAGRAMA_MUDOU = "diagramamudou";

export type FormatoDiagrama = "mermaid" | "svg";

export interface Tamanho {
  largura: number;
  altura: number;
}

export interface PedidoDeDesenho {
  formato: FormatoDiagrama;
  codigo: string;
  largura?: number;
}

export type RespostaDoDesenho = { tipo: "desenhado"; tamanho?: Tamanho } | { tipo: "falha" };

interface OpcoesMoldura {
  pedir: () => PedidoDeDesenho;
  aoDesenhar: (tamanho: Tamanho | undefined) => void;
  aoFalhar: () => void;
}

const tamanhosConhecidos = new Map<string, Tamanho>();

export function formatoDaLinguagem(linguagem: string | undefined): FormatoDiagrama | undefined {
  const [nome] = (linguagem ?? "").trim().toLowerCase().split(/\s+/);
  return nome === "mermaid" || nome === "svg" ? nome : undefined;
}

function criarMoldura({ pedir, aoDesenhar, aoFalhar }: OpcoesMoldura): HTMLIFrameElement {
  const moldura = criar("iframe");
  moldura.setAttribute("sandbox", "allow-scripts");
  moldura.title = "Diagrama";
  moldura.tabIndex = -1;
  moldura.src = "/diagrama.html";
  let abandonarAnterior = () => {};
  moldura.addEventListener("load", () => {
    abandonarAnterior();
    const { port1, port2 } = new MessageChannel();
    const prazo = setTimeout(() => {
      port1.close();
      if (moldura.isConnected) aoFalhar();
    }, ESPERA_MAXIMA_MS);
    const abandonar = () => {
      clearTimeout(prazo);
      port1.close();
    };
    abandonarAnterior = abandonar;
    port1.onmessage = ({ data }: MessageEvent<RespostaDoDesenho>) => {
      abandonar();
      if (data.tipo === "desenhado") aoDesenhar(data.tamanho);
      else aoFalhar();
    };
    moldura.contentWindow?.postMessage(pedir(), "*", [port2]);
  });
  return moldura;
}

function ampliar(pedido: PedidoDeDesenho, tamanhoInicial: Tamanho): void {
  const janela = criar("dialog", "", `diagrama-ampliado ${pedido.formato}`);
  janela.setAttribute("aria-label", "Diagrama ampliado");
  const fechar = criarBotao("Fechar", "botao-contorno");
  const area = criar("div", "", "diagrama-ampliado-area");
  const ajustar = ({ largura, altura }: Tamanho): void => {
    moldura.style.aspectRatio = `${largura} / ${altura}`;
    moldura.style.width = `max(${largura}px, min(100%, calc((100dvh - 130px) * ${largura / altura})))`;
  };
  const moldura = criarMoldura({
    pedir: () => pedido,
    aoDesenhar: (tamanho) => ajustar(tamanho ?? tamanhoInicial),
    aoFalhar: () => janela.close(),
  });
  ajustar(tamanhoInicial);
  fechar.addEventListener("click", () => janela.close());
  janela.addEventListener("keydown", (evento) => evento.stopPropagation());
  janela.addEventListener("click", (evento) => {
    if (evento.target === janela) janela.close();
  });
  janela.addEventListener("close", () => janela.remove());
  area.append(moldura);
  janela.append(fechar, area);
  document.body.append(janela);
  janela.showModal();
}

export function criarDiagrama(formato: FormatoDiagrama, codigo: string, bloco: HTMLElement): HTMLElement {
  const figura = criar("figure", "", `diagrama ${formato}`);
  const barra = criar("div", "", "diagrama-barra");
  const palco = criar("div", "", "diagrama-palco");
  const botaoCodigo = criarBotao("Ver código", "botao-secundario");
  const botaoAmpliar = criarBotao("Ampliar", "botao-secundario");
  const aviso = criar("p", "", "diagrama-falha");
  const svg = formato === "svg" ? prepararSvg(codigo) : undefined;
  const chave = `${formato}\n${codigo}`;

  const avisarMudanca = () => figura.dispatchEvent(new CustomEvent(DIAGRAMA_MUDOU, { bubbles: true }));

  function mostrarCodigo(visivel: boolean): void {
    bloco.hidden = !visivel;
    palco.hidden = visivel;
    botaoCodigo.textContent = visivel ? "Ver diagrama" : "Ver código";
  }

  function falhar(): void {
    palco.replaceChildren();
    palco.classList.remove("desenhando");
    mostrarCodigo(true);
    barra.hidden = true;
    aviso.hidden = false;
    aviso.textContent = FALHA;
    avisarMudanca();
  }

  function ajustar({ largura, altura }: Tamanho): void {
    tamanhosConhecidos.set(chave, { largura, altura });
    moldura.style.aspectRatio = `${largura} / ${altura}`;
    moldura.style.width = `clamp(${Math.round(largura * MENOR_ESCALA_LEGIVEL)}px, 100%, ${largura}px)`;
    palco.classList.remove("desenhando");
    palco.scrollLeft = (palco.scrollWidth - palco.clientWidth) / 2;
  }

  const moldura = criarMoldura({
    pedir: () => (svg ? { formato, codigo: svg.svg } : { formato, codigo, largura: palco.clientWidth }),
    aoDesenhar: (tamanho) => {
      const final = tamanho ?? svg?.tamanho;
      if (final) ajustar(final);
      botaoAmpliar.disabled = false;
      avisarMudanca();
    },
    aoFalhar: falhar,
  });

  aviso.hidden = true;
  botaoAmpliar.disabled = true;
  botaoCodigo.addEventListener("click", () => {
    mostrarCodigo(bloco.hidden !== false);
    avisarMudanca();
  });
  botaoAmpliar.addEventListener("click", () => {
    const tamanho = tamanhosConhecidos.get(chave);
    if (tamanho) ampliar({ formato, codigo: svg?.svg ?? codigo }, tamanho);
  });

  barra.append(botaoCodigo, botaoAmpliar);
  palco.classList.add("desenhando");
  palco.append(moldura);
  figura.append(aviso, palco, bloco, barra);
  mostrarCodigo(false);
  const conhecido = svg?.tamanho ?? tamanhosConhecidos.get(chave);
  if (conhecido) ajustar(conhecido);
  if (formato === "svg" && !svg) falhar();
  return figura;
}
