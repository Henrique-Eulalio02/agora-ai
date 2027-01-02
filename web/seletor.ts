import { filtrarAproximado, type Trecho } from "./aproximado.ts";
import { criar } from "./dom.ts";
import type { AbrirSeletor, ConfiguracaoSeletor } from "./tipos.ts";

const LIMITE_DE_OPCOES = 50;

interface Sessao {
  controle: AbortController;
  anterior: Element | null;
}

interface Item {
  nos: (Node | string)[];
  executar: () => void;
}

const sessoes = new WeakMap<HTMLDialogElement, Sessao>();

function destacar(texto: string, trechos: Trecho[]): HTMLSpanElement {
  const rotulo = criar("span");
  let lido = 0;
  for (const { inicio, fim } of trechos) {
    rotulo.append(texto.slice(lido, inicio), criar("b", texto.slice(inicio, fim)));
    lido = fim;
  }
  rotulo.append(texto.slice(lido));
  return rotulo;
}

function itensVisiveis(configuracao: ConfiguracaoSeletor, consulta: string): Item[] {
  const achados = filtrarAproximado(configuracao.opcoes, consulta, (opcao) => opcao.texto);
  const itens = achados.slice(0, LIMITE_DE_OPCOES).map(({ item, trechos }) => ({
    nos: [destacar(item.texto, trechos), ...(item.detalhe ? [criar("small", item.detalhe)] : [])],
    executar: item.escolher,
  }));
  const texto = consulta.trim();
  const { criar: criarNovo } = configuracao;
  if (itens.length > 0 || !criarNovo || !texto) return itens;
  return [{ nos: [criar("span", `Criar "${texto}"`)], executar: () => criarNovo(texto) }];
}

function rodape(podeCriar: boolean): HTMLDivElement {
  const caixa = criar("div", "", "seletor-rodape");
  const teclas: [string, string][] = [
    ["↑↓", "navegar"],
    ["Enter", "abrir"],
    ...(podeCriar ? [["Shift+Enter", "criar"] satisfies [string, string]] : []),
    ["Esc", "sair"],
  ];
  for (const [tecla, acao] of teclas) {
    const dica = criar("span");
    dica.append(criar("kbd", tecla), ` ${acao}`);
    caixa.append(dica);
  }
  return caixa;
}

function estaFora(dialogo: HTMLDialogElement, evento: MouseEvent): boolean {
  if (evento.target !== dialogo) return false;
  const area = dialogo.getBoundingClientRect();
  return (
    evento.clientX < area.left ||
    evento.clientX > area.right ||
    evento.clientY < area.top ||
    evento.clientY > area.bottom
  );
}

export const abrirSeletor: AbrirSeletor = (dialogo, configuracao) => {
  const sessaoAberta = sessoes.get(dialogo);
  sessaoAberta?.controle.abort();
  const sessao: Sessao = {
    controle: new AbortController(),
    anterior: sessaoAberta && dialogo.open ? sessaoAberta.anterior : document.activeElement,
  };
  sessoes.set(dialogo, sessao);
  const { signal } = sessao.controle;

  const prefixo = `${dialogo.id || "seletor"}-opcao`;
  const campo = criar("input", "", "seletor-campo");
  const lista = criar("div", "", "seletor-lista");
  lista.id = `${prefixo}-lista`;
  lista.setAttribute("role", "listbox");
  lista.setAttribute("aria-label", configuracao.rotulo);
  campo.type = "text";
  campo.autocomplete = "off";
  campo.spellcheck = false;
  campo.placeholder = configuracao.rotulo;
  campo.setAttribute("aria-label", configuracao.rotulo);
  campo.setAttribute("role", "combobox");
  campo.setAttribute("aria-autocomplete", "list");
  campo.setAttribute("aria-expanded", "true");
  campo.setAttribute("aria-controls", lista.id);

  let itens: Item[] = [];
  let ativo = 0;

  const encerrar = (): void => {
    sessao.controle.abort();
    sessoes.delete(dialogo);
    if (dialogo.open) dialogo.close();
    dialogo.replaceChildren();
    const { anterior } = sessao;
    if (anterior instanceof HTMLElement || anterior instanceof SVGElement) {
      if (anterior.isConnected) anterior.focus();
    }
  };

  const executar = (acao: () => void): void => {
    encerrar();
    acao();
  };

  const ativar = (indice: number): void => {
    ativo = indice;
    for (const [posicao, opcao] of Array.from(lista.querySelectorAll('[role="option"]')).entries()) {
      opcao.setAttribute("aria-selected", String(posicao === ativo));
    }
    const atual = document.getElementById(`${prefixo}-${ativo}`);
    if (atual) {
      campo.setAttribute("aria-activedescendant", atual.id);
      atual.scrollIntoView({ block: "nearest" });
    } else {
      campo.removeAttribute("aria-activedescendant");
    }
  };

  const atualizar = (): void => {
    itens = itensVisiveis(configuracao, campo.value);
    const opcoes = itens.map((item, indice) => {
      const opcao = criar("div", "", "seletor-opcao");
      opcao.id = `${prefixo}-${indice}`;
      opcao.setAttribute("role", "option");
      opcao.append(...item.nos);
      opcao.addEventListener("mousemove", () => {
        if (ativo !== indice) ativar(indice);
      });
      opcao.addEventListener("click", () => executar(item.executar));
      return opcao;
    });
    if (opcoes.length > 0) {
      lista.replaceChildren(...opcoes);
    } else {
      const aviso = criar("div", configuracao.vazio, "painel-vazio");
      aviso.setAttribute("role", "status");
      lista.replaceChildren(aviso);
    }
    lista.scrollTop = 0;
    ativar(0);
  };

  const mover = (passo: number): void => {
    if (itens.length > 0) ativar((ativo + passo + itens.length) % itens.length);
  };

  const confirmar = (forcarCriacao: boolean): void => {
    const texto = campo.value.trim();
    const { criar: criarNovo } = configuracao;
    if (forcarCriacao && criarNovo && texto) {
      executar(() => criarNovo(texto));
      return;
    }
    const item = itens[ativo];
    if (item) executar(item.executar);
  };

  campo.addEventListener("input", atualizar, { signal });
  campo.addEventListener(
    "keydown",
    (evento) => {
      if (evento.isComposing) return;
      if (evento.key === "ArrowDown") mover(1);
      else if (evento.key === "ArrowUp") mover(-1);
      else if (evento.key === "Enter") confirmar(evento.shiftKey);
      else if (evento.key === "Escape") encerrar();
      else return;
      evento.preventDefault();
      evento.stopPropagation();
    },
    { signal },
  );

  let pressionouFora = false;
  dialogo.addEventListener(
    "pointerdown",
    (evento) => {
      pressionouFora = estaFora(dialogo, evento);
    },
    { signal },
  );
  dialogo.addEventListener(
    "mousedown",
    (evento) => {
      if (evento.target !== campo && evento.target !== lista) evento.preventDefault();
    },
    { signal },
  );
  dialogo.addEventListener(
    "click",
    (evento) => {
      if (pressionouFora && estaFora(dialogo, evento)) encerrar();
    },
    { signal },
  );
  dialogo.addEventListener(
    "cancel",
    (evento) => {
      evento.preventDefault();
      encerrar();
    },
    { signal },
  );
  dialogo.addEventListener(
    "close",
    () => {
      if (!dialogo.open) encerrar();
    },
    { signal },
  );

  dialogo.setAttribute("aria-label", configuracao.rotulo);
  dialogo.replaceChildren(campo, lista, rodape(configuracao.criar !== undefined));
  if (!dialogo.open) dialogo.showModal();
  campo.focus();
  atualizar();
};
