import { elemento } from "./dom.ts";

export type Ordem = "recentes" | "antigas" | "az" | "za";

export type Lado = "esquerda" | "direita";

interface Preferencias {
  largura: number | undefined;
  recolhida: Record<Lado, boolean>;
  ordem: Ordem;
}

const CHAVE = "agora.preferencias";
const LARGURA_MINIMA = 200;
const LARGURA_MAXIMA = 480;
const ORDENS: readonly Ordem[] = ["recentes", "antigas", "az", "za"];

function limitarLargura(largura: number): number {
  return Math.min(LARGURA_MAXIMA, Math.max(LARGURA_MINIMA, Math.round(largura)));
}

function lerGuardado(): Record<string, unknown> {
  try {
    const dados: unknown = JSON.parse(window.localStorage.getItem(CHAVE) ?? "{}");
    return typeof dados === "object" && dados !== null ? (dados as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function lerPreferencias(): Preferencias {
  const dados = lerGuardado();
  const { largura } = dados;
  return {
    largura: typeof largura === "number" && Number.isFinite(largura) ? limitarLargura(largura) : undefined,
    recolhida: {
      esquerda: dados["esquerdaRecolhida"] === true,
      direita: dados["direitaRecolhida"] === true,
    },
    ordem: ORDENS.find((ordem) => ordem === dados["ordem"]) ?? "recentes",
  };
}

export function iniciarDisposicao() {
  const app = elemento("app", HTMLDivElement);
  const lateral = elemento("lateral-esquerda", HTMLElement);
  const divisor = elemento("divisor", HTMLDivElement);
  const botoes: Record<Lado, HTMLButtonElement> = {
    esquerda: elemento("alternar-esquerda", HTMLButtonElement),
    direita: elemento("alternar-direita", HTMLButtonElement),
  };
  const gaveta: Record<Lado, MediaQueryList> = {
    esquerda: window.matchMedia("(max-width: 700px)"),
    direita: window.matchMedia("(max-width: 1000px)"),
  };
  const preferencias = lerPreferencias();
  const recolhida: Record<Lado, boolean> = {
    esquerda: gaveta.esquerda.matches || preferencias.recolhida.esquerda,
    direita: gaveta.direita.matches || preferencias.recolhida.direita,
  };

  function gravar(): void {
    try {
      window.localStorage.setItem(
        CHAVE,
        JSON.stringify({
          largura: preferencias.largura,
          esquerdaRecolhida: preferencias.recolhida.esquerda,
          direitaRecolhida: preferencias.recolhida.direita,
          ordem: preferencias.ordem,
        }),
      );
    } catch {
      return;
    }
  }

  function aplicar(): void {
    for (const lado of ["esquerda", "direita"] as const) {
      app.classList.toggle(`sem-${lado}`, recolhida[lado]);
      botoes[lado].setAttribute("aria-expanded", String(!recolhida[lado]));
    }
  }

  function definir(lado: Lado, valor: boolean): void {
    recolhida[lado] = valor;
    if (!gaveta[lado].matches) {
      preferencias.recolhida[lado] = valor;
      gravar();
    }
    if (!valor && gaveta.esquerda.matches) recolhida[lado === "esquerda" ? "direita" : "esquerda"] = true;
    aplicar();
  }

  function fecharGavetas(): void {
    for (const lado of ["esquerda", "direita"] as const) {
      if (gaveta[lado].matches) recolhida[lado] = true;
    }
    aplicar();
  }

  function aplicarLargura(): void {
    if (preferencias.largura === undefined) return;
    document.documentElement.style.setProperty("--largura-esquerda", `${preferencias.largura}px`);
  }

  function encerrarArrasto(): void {
    if (!divisor.classList.contains("arrastando")) return;
    divisor.classList.remove("arrastando");
    app.classList.remove("arrastando");
    gravar();
  }

  for (const lado of ["esquerda", "direita"] as const) {
    botoes[lado].addEventListener("click", () => definir(lado, !recolhida[lado]));
    gaveta[lado].addEventListener("change", () => {
      recolhida[lado] = gaveta[lado].matches || preferencias.recolhida[lado];
      aplicar();
    });
  }
  elemento("fechar-direita", HTMLButtonElement).addEventListener("click", () => definir("direita", true));
  elemento("cortina", HTMLDivElement).addEventListener("click", fecharGavetas);

  divisor.addEventListener("pointerdown", (evento) => {
    if (evento.button !== 0) return;
    evento.preventDefault();
    divisor.setPointerCapture(evento.pointerId);
    divisor.classList.add("arrastando");
    app.classList.add("arrastando");
  });
  divisor.addEventListener("pointermove", (evento) => {
    if (!divisor.hasPointerCapture(evento.pointerId)) return;
    preferencias.largura = limitarLargura(evento.clientX - lateral.getBoundingClientRect().left);
    aplicarLargura();
  });
  divisor.addEventListener("lostpointercapture", encerrarArrasto);

  aplicarLargura();
  aplicar();

  return {
    alternar: (lado: Lado) => definir(lado, !recolhida[lado]),
    mostrar: (lado: Lado) => {
      if (recolhida[lado]) definir(lado, false);
    },
    fecharGavetas,
    ordem: () => preferencias.ordem,
    alternarOrdem: () => {
      preferencias.ordem = ORDENS[(ORDENS.indexOf(preferencias.ordem) + 1) % ORDENS.length] ?? "recentes";
      gravar();
    },
  };
}

export type Disposicao = ReturnType<typeof iniciarDisposicao>;
