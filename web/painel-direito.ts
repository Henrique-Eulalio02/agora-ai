import type { Disposicao } from "./disposicao.ts";
import { elemento } from "./dom.ts";

export type PainelDireito = "sumario" | "conversa";

const PAINEIS: readonly PainelDireito[] = ["sumario", "conversa"];

export function iniciarPainelDireito(disposicao: Disposicao) {
  const app = elemento("app", HTMLDivElement);
  const guias = PAINEIS.map((painel) => ({
    painel,
    guia: elemento(`guia-${painel}`, HTMLButtonElement),
    secao: elemento(`painel-${painel}`, HTMLElement),
  }));

  function selecionar(painel: PainelDireito): void {
    app.classList.toggle("com-conversa", painel === "conversa");
    for (const item of guias) {
      const escolhido = item.painel === painel;
      item.guia.setAttribute("aria-selected", String(escolhido));
      item.guia.tabIndex = escolhido ? 0 : -1;
      item.secao.hidden = !escolhido;
    }
  }

  for (const [indice, item] of guias.entries()) {
    item.guia.addEventListener("click", () => selecionar(item.painel));
    item.guia.addEventListener("keydown", (evento) => {
      if (evento.key !== "ArrowLeft" && evento.key !== "ArrowRight") return;
      evento.preventDefault();
      const outro = guias[(indice + 1) % guias.length];
      if (!outro) return;
      selecionar(outro.painel);
      outro.guia.focus();
    });
  }

  selecionar("sumario");
  return {
    abrir: (painel: PainelDireito) => {
      disposicao.mostrar("direita");
      selecionar(painel);
    },
  };
}
