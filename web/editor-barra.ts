import { redo, undo } from "/vendor/prosemirror.js";
import type { Command, EditorState, EditorView, Mark, MarkType } from "/vendor/prosemirror.js";
import { criar, criarBotao } from "./dom.ts";
import {
  alternarBlocoDeCodigo,
  alternarCitacao,
  alternarLista,
  alternarMarca,
  aplicarLigacao,
  definirEstilo,
  definirMarca,
  estaEmBlocoDeCodigo,
  estaEmCitacao,
  estaEmTabela,
  estiloDoBloco,
  ligacaoNoCursor,
  limparFormatacao,
  marcaAtiva,
  normalizarEndereco,
  permiteMarca,
  removerLigacao,
  tipoDeLista,
  valorDaMarca,
} from "./editor-comandos.ts";
import { esquema } from "./editor-esquema.ts";
import { moverBlocos } from "./editor-mover.ts";
import { CORES, FONTES, TAMANHOS, TAMANHO_PADRAO, corValida } from "./estilos.ts";
import { icone, type NomeIcone } from "./icones.ts";
import type { Direcao } from "./movimento.ts";

const { marks } = esquema;
const MARGEM_DO_BALAO = 8;
const COR_INICIAL = "#b49dfb";

export interface UsoDaBarra {
  somenteLeitura: boolean;
  emFonte: boolean;
}

export interface Barra {
  elemento: HTMLElement;
  atualizar: (state: EditorState) => void;
  definirUso: (uso: UsoDaBarra) => void;
  abrirLigacao: () => void;
  fecharBalao: () => void;
}

interface Estado {
  ativo?: boolean;
  desabilitado: boolean;
}

function semRoubarFoco(alvo: HTMLElement): void {
  alvo.addEventListener("mousedown", (evento) => evento.preventDefault());
}

function separador(): HTMLSpanElement {
  return criar("span", "", "barra-separador");
}

function criarSelect(classe: string, rotulo: string, opcoes: readonly (readonly [string, string])[]): HTMLSelectElement {
  const select = criar("select", "", classe);
  select.setAttribute("aria-label", rotulo);
  select.title = rotulo;
  for (const [valor, texto] of opcoes) select.add(new Option(texto, valor));
  return select;
}

function mostrarValor(select: HTMLSelectElement, valor: string | null, textoDoExtra: (valor: string) => string): void {
  select.querySelector("option[data-extra]")?.remove();
  if (valor === null) {
    select.selectedIndex = -1;
    return;
  }
  if (![...select.options].some((opcao) => opcao.value === valor)) {
    const extra = new Option(textoDoExtra(valor), valor);
    extra.dataset["extra"] = "";
    select.add(extra);
  }
  select.value = valor;
}

function atributoAtual(state: EditorState, tipo: MarkType, nome: string, padrao: string): string | null {
  const marca: Mark | undefined | null = valorDaMarca(state, tipo);
  if (marca === null) return null;
  return marca ? String(marca.attrs[nome]) : padrao;
}

export function criarBarra(vista: () => EditorView, mover: (direcao: Direcao) => void): Barra {
  const barra = criar("div", "", "barra");
  barra.setAttribute("role", "toolbar");
  barra.setAttribute("aria-label", "Formatação");
  const atualizadores: ((state: EditorState) => void)[] = [];
  let desabilitada = false;
  let uso: UsoDaBarra = { somenteLeitura: false, emFonte: false };
  let balaoAberto: { grupo: HTMLElement; fechar: () => void } | undefined;

  function executar(comando: Command): void {
    const view = vista();
    comando(view.state, view.dispatch, view);
    view.focus();
  }

  function botao(
    rotulo: string,
    desenho: NomeIcone,
    agir: () => void,
    estado: (state: EditorState) => Estado,
  ): HTMLButtonElement {
    const novo = criarBotao("", "botao-icone");
    novo.title = rotulo;
    novo.setAttribute("aria-label", rotulo);
    novo.append(icone(desenho));
    semRoubarFoco(novo);
    novo.addEventListener("click", agir);
    atualizadores.push((state) => {
      const { ativo, desabilitado } = estado(state);
      novo.disabled = desabilitada || desabilitado;
      if (ativo !== undefined) novo.setAttribute("aria-pressed", String(ativo));
    });
    return novo;
  }

  function botaoDeMover(rotulo: string, direcao: Direcao): HTMLButtonElement {
    const novo = botao(rotulo, direcao, () => mover(direcao), () => ({ desabilitado: false }));
    atualizadores.push((state) => {
      novo.disabled = uso.somenteLeitura || (!uso.emFonte && !moverBlocos(direcao)(state));
    });
    return novo;
  }

  function botaoDeMarca(rotulo: string, desenho: NomeIcone, tipo: MarkType): HTMLButtonElement {
    return botao(rotulo, desenho, () => executar(alternarMarca(tipo)), (state) => ({
      ativo: marcaAtiva(state, tipo),
      desabilitado: !permiteMarca(state, tipo),
    }));
  }

  function botaoDeBloco(
    rotulo: string,
    desenho: NomeIcone,
    comando: Command,
    ativo: (state: EditorState) => boolean,
  ): HTMLButtonElement {
    return botao(rotulo, desenho, () => executar(comando), (state) => ({
      ativo: ativo(state),
      desabilitado: !comando(state),
    }));
  }

  function fecharBalao(): void {
    balaoAberto?.fechar();
  }

  function abrirBalao(grupo: HTMLElement, balao: HTMLElement): void {
    fecharBalao();
    const aoClicarFora = (evento: Event): void => {
      if (evento.target instanceof Node && !grupo.contains(evento.target)) fecharBalao();
    };
    const aoTeclar = (evento: KeyboardEvent): void => {
      if (evento.key !== "Escape") return;
      evento.preventDefault();
      evento.stopPropagation();
      fecharBalao();
      vista().focus();
    };
    document.addEventListener("mousedown", aoClicarFora, true);
    document.addEventListener("keydown", aoTeclar, true);
    balaoAberto = {
      grupo,
      fechar: () => {
        balaoAberto = undefined;
        document.removeEventListener("mousedown", aoClicarFora, true);
        document.removeEventListener("keydown", aoTeclar, true);
        balao.remove();
      },
    };
    grupo.append(balao);
    const limite = barra.getBoundingClientRect();
    const caixa = balao.getBoundingClientRect();
    const sobraNaEsquerda = limite.left + MARGEM_DO_BALAO - caixa.left;
    const sobraNaDireita = caixa.right - limite.right + MARGEM_DO_BALAO;
    if (sobraNaEsquerda > 0) balao.style.marginLeft = `${sobraNaEsquerda}px`;
    else if (sobraNaDireita > 0) balao.style.marginLeft = `${-sobraNaDireita}px`;
  }

  function alternarBalao(grupo: HTMLElement, abrir: () => void): void {
    if (balaoAberto?.grupo === grupo) {
      fecharBalao();
      vista().focus();
    } else abrir();
  }

  function escolherCor(valor: string | null): void {
    fecharBalao();
    executar(definirMarca(marks.cor, valor === null ? null : { valor }));
  }

  const grupoDeCor = criar("span", "", "barra-grupo");

  function abrirCores(): void {
    const balao = criar("div", "", "balao");
    const amostras = criar("div", "", "balao-cores");
    const atual = atributoAtual(vista().state, marks.cor, "valor", "");
    const opcoes = [{ nome: "Cor padrão", valor: "" }, ...CORES];
    for (const { nome, valor } of opcoes) {
      const amostra = criarBotao("", "amostra");
      amostra.title = nome;
      amostra.setAttribute("aria-label", nome);
      amostra.setAttribute("aria-pressed", String(atual === valor));
      if (valor !== "") amostra.style.setProperty("--amostra", valor);
      semRoubarFoco(amostra);
      amostra.addEventListener("click", () => escolherCor(valor || null));
      amostras.append(amostra);
    }
    const linha = criar("label", "Outra cor", "balao-linha");
    const outra = criar("input");
    outra.type = "color";
    outra.value = atual || COR_INICIAL;
    outra.addEventListener("change", () => {
      const valor = corValida(outra.value);
      if (valor !== undefined) escolherCor(valor);
    });
    linha.append(outra);
    balao.append(amostras, linha);
    abrirBalao(grupoDeCor, balao);
  }

  const grupoDeLigacao = criar("span", "", "barra-grupo");

  function abrirLigacao(): void {
    if (desabilitada || !permiteMarca(vista().state, marks.ligacao)) return;
    const balao = criar("div", "", "balao balao-ligacao");
    const campo = criar("input");
    campo.type = "text";
    campo.placeholder = "Endereço do link";
    campo.setAttribute("aria-label", "Endereço do link");
    campo.autocomplete = "off";
    campo.value = ligacaoNoCursor(vista().state)?.href ?? "";
    const aplicar = criarBotao("Aplicar", "botao-principal");
    const remover = criarBotao("Remover", "botao-secundario");
    const concluir = (comando: Command): void => {
      fecharBalao();
      executar(comando);
    };
    const confirmar = (): void => {
      if (normalizarEndereco(campo.value) === undefined) campo.setAttribute("aria-invalid", "true");
      else concluir(aplicarLigacao(campo.value));
    };
    campo.addEventListener("input", () => campo.removeAttribute("aria-invalid"));
    aplicar.addEventListener("click", confirmar);
    remover.addEventListener("click", () => concluir(removerLigacao));
    campo.addEventListener("keydown", (evento) => {
      if (evento.key !== "Enter" || evento.ctrlKey || evento.metaKey || evento.isComposing) return;
      evento.preventDefault();
      confirmar();
    });
    balao.append(campo, aplicar, remover);
    abrirBalao(grupoDeLigacao, balao);
    campo.focus();
    campo.select();
  }

  function seletor(
    select: HTMLSelectElement,
    escolher: (valor: string) => Command,
    mostrar: (state: EditorState) => void,
    desabilitado: (state: EditorState) => boolean,
  ): HTMLSelectElement {
    select.addEventListener("change", () => executar(escolher(select.value)));
    atualizadores.push((state) => {
      select.disabled = desabilitada || desabilitado(state);
      mostrar(state);
    });
    return select;
  }

  const estilo = seletor(
    criarSelect("barra-estilo", "Estilo", [
      ["0", "Texto"],
      ["1", "Título 1"],
      ["2", "Título 2"],
      ["3", "Título 3"],
    ]),
    (valor) => definirEstilo(Number(valor)),
    (state) => {
      const nivel = estiloDoBloco(state);
      mostrarValor(estilo, nivel === null ? null : String(nivel), (valor) => `Título ${valor}`);
    },
    estaEmTabela,
  );
  const fonte = seletor(
    criarSelect("barra-fonte", "Fonte", [["", "Padrão"], ...FONTES.map(({ nome }) => [nome, nome] as const)]),
    (nome) => definirMarca(marks.fonte, nome === "" ? null : { nome }),
    (state) => mostrarValor(fonte, atributoAtual(state, marks.fonte, "nome", ""), String),
    (state) => !permiteMarca(state, marks.fonte),
  );
  const tamanho = seletor(
    criarSelect("barra-tamanho", "Tamanho", TAMANHOS.map((valor) => [String(valor), String(valor)] as const)),
    (valor) => definirMarca(marks.tamanho, Number(valor) === TAMANHO_PADRAO ? null : { valor: Number(valor) }),
    (state) => mostrarValor(tamanho, atributoAtual(state, marks.tamanho, "valor", String(TAMANHO_PADRAO)), String),
    (state) => !permiteMarca(state, marks.tamanho),
  );

  const cor = botao("Cor do texto", "cor", () => alternarBalao(grupoDeCor, abrirCores), (state) => ({
    desabilitado: !permiteMarca(state, marks.cor),
  }));
  cor.classList.add("barra-cor");
  atualizadores.push((state) => {
    const atual = atributoAtual(state, marks.cor, "valor", "");
    if (atual) cor.style.setProperty("--cor-atual", atual);
    else cor.style.removeProperty("--cor-atual");
  });
  grupoDeCor.append(cor);

  grupoDeLigacao.append(
    botao("Link", "ligacao", () => alternarBalao(grupoDeLigacao, abrirLigacao), (state) => ({
      ativo: marcaAtiva(state, marks.ligacao),
      desabilitado: !permiteMarca(state, marks.ligacao),
    })),
  );

  barra.append(
    botao("Desfazer", "desfazer", () => executar(undo), (state) => ({ desabilitado: !undo(state) })),
    botao("Refazer", "refazer", () => executar(redo), (state) => ({ desabilitado: !redo(state) })),
    separador(),
    botaoDeMover("Subir este bloco ou seção (Alt+Shift+↑)", "subir"),
    botaoDeMover("Descer este bloco ou seção (Alt+Shift+↓)", "descer"),
    separador(),
    estilo,
    fonte,
    tamanho,
    separador(),
    botaoDeMarca("Negrito", "negrito", marks.negrito),
    botaoDeMarca("Itálico", "italico", marks.italico),
    botaoDeMarca("Sublinhado", "sublinhado", marks.sublinhado),
    botaoDeMarca("Riscado", "riscado", marks.riscado),
    grupoDeCor,
    botaoDeMarca("Realce", "realce", marks.realce),
    separador(),
    botaoDeBloco("Tópicos", "topicos", alternarLista("topicos"), (state) => tipoDeLista(state) === "topicos"),
    botaoDeBloco("Lista numerada", "numeros", alternarLista("numerada"), (state) => tipoDeLista(state) === "numerada"),
    botaoDeBloco("Tarefas", "tarefas", alternarLista("tarefas"), (state) => tipoDeLista(state) === "tarefas"),
    botaoDeBloco("Citação", "citacao", alternarCitacao, estaEmCitacao),
    separador(),
    botaoDeMarca("Código", "codigo", marks.codigo),
    botaoDeBloco("Bloco de código", "blocoDeCodigo", alternarBlocoDeCodigo, estaEmBlocoDeCodigo),
    grupoDeLigacao,
    botao("Limpar formatação", "limpar", () => executar(limparFormatacao), () => ({ desabilitado: false })),
  );

  const emOrdem = [...barra.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select")];

  function definirParada(parada: HTMLElement | undefined): void {
    for (const controle of emOrdem) controle.tabIndex = controle === parada ? 0 : -1;
  }

  barra.addEventListener("focusin", (evento) => {
    const focado = emOrdem.find((controle) => controle === evento.target);
    if (focado) definirParada(focado);
  });
  barra.addEventListener("keydown", (evento) => {
    const habilitados = emOrdem.filter((controle) => !controle.disabled);
    const indice = habilitados.findIndex((controle) => controle === evento.target);
    if (indice < 0) return;
    const total = habilitados.length;
    const destino = {
      ArrowLeft: (indice - 1 + total) % total,
      ArrowRight: (indice + 1) % total,
      Home: 0,
      End: total - 1,
    }[evento.key];
    if (destino === undefined) return;
    evento.preventDefault();
    habilitados[destino]?.focus();
  });

  function atualizar(state: EditorState): void {
    for (const atualizador of atualizadores) atualizador(state);
    const parada = emOrdem.find((controle) => controle.tabIndex === 0);
    definirParada(parada && !parada.disabled ? parada : emOrdem.find((controle) => !controle.disabled));
  }

  return {
    elemento: barra,
    atualizar,
    definirUso: (novo) => {
      uso = novo;
      desabilitada = novo.somenteLeitura || novo.emFonte;
      if (desabilitada) fecharBalao();
      atualizar(vista().state);
    },
    abrirLigacao,
    fecharBalao,
  };
}
