import type { ResumoNota } from "../src/contratos.ts";
import type { Edicao, Rascunho } from "./abas.ts";
import { aoAbrir, criar, criarBotao, formatarData, formatarDataCurta } from "./dom.ts";
import { acrescentarAoCorpo, conversaoPreserva } from "./edicao.ts";
import { criarEditorDeTexto } from "./editor.ts";
import { icone, type NomeIcone } from "./icones.ts";
import type { EditorDeTexto, NotaCarregada } from "./tipos.ts";

const NOTAS_RECENTES = 6;

export interface AcoesInicio {
  novaNota: () => void;
  abrirSeletorDeNotas: () => void;
  abrirGrafo: () => void;
  abrirNota: (id: string, emNovaAba: boolean) => void;
}

function acaoDeInicio(texto: string, nome: NomeIcone, agir: () => void, classe = ""): HTMLButtonElement {
  const botao = criarBotao("", `inicio-acao ${classe}`.trim());
  botao.append(icone(nome), texto);
  botao.addEventListener("click", agir);
  return botao;
}

function resumoDoVault(notas: readonly ResumoNota[] | undefined): string {
  if (!notas) return "Carregando...";
  if (notas.length === 0) return "Seu vault ainda não tem notas. Crie a primeira para começar.";
  return notas.length === 1 ? "1 nota no seu vault." : `${notas.length} notas no seu vault.`;
}

export function vistaInicio(notas: readonly ResumoNota[] | undefined, acoes: AcoesInicio): HTMLElement {
  const secao = criar("section", "", "inicio");
  const botoes = criar("div", "", "inicio-acoes");
  botoes.append(
    acaoDeInicio("Nova nota", "nova", acoes.novaNota, "principal"),
    acaoDeInicio("Abrir nota", "abrir", acoes.abrirSeletorDeNotas),
    acaoDeInicio("Ver grafo", "grafo", acoes.abrirGrafo),
  );
  const logo = criar("img", "", "inicio-logo");
  logo.src = "/assets/logo.svg";
  logo.alt = "ágora.ai";
  secao.append(logo, criar("h1", "O que vamos estudar hoje?"), criar("p", resumoDoVault(notas), "inicio-resumo"), botoes);
  if (!notas || notas.length === 0) return secao;

  const cartoes = criar("div", "", "cartoes");
  cartoes.append(
    ...notas.slice(0, NOTAS_RECENTES).map((nota) => {
      const cartao = criarBotao("", "cartao");
      const tags = nota.tags.map((tag) => `#${tag}`).join(" ");
      cartao.append(
        criar("strong", nota.titulo),
        criar("small", formatarDataCurta(nota.criado)),
        criar("span", tags, "cartao-tags"),
      );
      aoAbrir(cartao, (emNovaAba) => acoes.abrirNota(nota.id, emNovaAba));
      return cartao;
    }),
  );
  secao.append(criar("h2", "Notas recentes"), cartoes);
  return secao;
}

function propriedade(nome: string, desenho: NomeIcone, ...conteudo: (Node | string)[]): HTMLSpanElement[] {
  const rotulo = criar("span", "", "propriedade-nome");
  rotulo.append(icone(desenho), nome);
  const valor = criar("span", "", "propriedade-valor");
  valor.append(...conteudo);
  return [rotulo, valor];
}

export function vistaNota(nota: NotaCarregada, corpo: Node, abrirTag: (tag: string) => void): HTMLElement {
  const folha = criar("article", "", "folha");
  const titulo = criar("h1", nota.titulo, "folha-titulo");
  titulo.tabIndex = -1;
  const propriedades = criar("div", "", "propriedades");
  propriedades.append(...propriedade("criado", "data", formatarData(nota.criado)));
  if (nota.tags.length > 0) {
    const tags = nota.tags.map((tag) => {
      const botao = criarBotao(`#${tag}`, "tag");
      botao.addEventListener("click", () => abrirTag(tag));
      return botao;
    });
    propriedades.append(...propriedade("tags", "tags", ...tags));
  }
  folha.append(titulo, propriedades, corpo);
  return folha;
}

export function vistaAviso(titulo: string, mensagem: string): HTMLElement {
  const folha = criar("article", "", "folha");
  folha.append(criar("h1", titulo, "folha-titulo"), criar("p", mensagem));
  return folha;
}

export interface Editor {
  formulario: HTMLFormElement;
  titulo: HTMLInputElement;
  texto: EditorDeTexto;
  salvando: boolean;
  focarUltimo: () => void;
  definirEnvio: (ativo: boolean) => void;
  mostrarFalha: (mensagem: string | undefined, saida?: SaidaDaFalha) => void;
  acrescentar: (texto: string) => void;
}

export interface SaidaDaFalha {
  texto: string;
  agir: () => void;
}

const AVISO_DO_MODO_FONTE =
  "Esta nota tem trechos que o editor visual reescreveria, como HTML, notas de rodapé ou fórmulas. Por isso ela está no modo fonte.";

export function criarEditor(
  rascunho: Rascunho | Edicao,
  aoDigitar: () => void,
  salvar: () => void,
  cancelar?: () => void,
): Editor {
  const textoDoBotao = cancelar ? "Salvar alterações" : "Salvar nota";
  const precisaDaFonte = () => cancelar !== undefined && !conversaoPreserva(rascunho.corpo);
  const formulario = criar("form", "", "editor");
  formulario.noValidate = true;

  const titulo = criar("input", "", "folha-titulo");
  titulo.placeholder = "Título da nota";
  titulo.setAttribute("aria-label", "Título da nota");
  titulo.autocomplete = "off";
  titulo.value = rascunho.titulo;

  const tags = criar("input");
  tags.placeholder = "Separe por vírgulas";
  tags.setAttribute("aria-label", "Tags");
  tags.autocomplete = "off";
  tags.value = rascunho.tags;

  const texto = criarEditorDeTexto({
    inicial: rascunho.corpo,
    emFonte: precisaDaFonte(),
    aoMudar: (corpo) => {
      rascunho.corpo = corpo;
      aoDigitar();
    },
  });

  const propriedades = criar("div", "", "propriedades");
  propriedades.append(...propriedade("tags", "tags", tags));

  const acoes = criar("div", "", "editor-acoes");
  const falha = criar("span", "", "editor-falha");
  falha.setAttribute("role", "alert");
  falha.hidden = true;
  const botaoDeSaida = criarBotao("", "botao-contorno");
  botaoDeSaida.hidden = true;
  let sairDaFalha = () => {};
  botaoDeSaida.addEventListener("click", () => sairDaFalha());
  const botao = criar("button", textoDoBotao, "botao-principal");
  botao.type = "submit";
  acoes.append(falha, criar("span", "Ctrl/Cmd+S"), botaoDeSaida);
  if (cancelar) {
    const botaoCancelar = criarBotao("Cancelar", "botao-contorno");
    botaoCancelar.addEventListener("click", cancelar);
    acoes.append(botaoCancelar);
  }
  acoes.append(botao);
  const avisoDaFonte = criar("p", AVISO_DO_MODO_FONTE, "editor-aviso");
  avisoDaFonte.hidden = !texto.emFonte();
  const folha = criar("div", "", "folha");
  folha.append(titulo, propriedades, avisoDaFonte, texto.area, acoes);
  formulario.append(texto.barra, folha);

  const linhasUnicas = [titulo, tags];
  let ultimoFoco: HTMLElement = titulo;
  const editor: Editor = {
    formulario,
    titulo,
    texto,
    salvando: false,
    focarUltimo: () => {
      if (ultimoFoco === texto.area) texto.focar();
      else ultimoFoco.focus();
    },
    definirEnvio: (ativo) => {
      editor.salvando = ativo;
      botao.disabled = ativo;
      botao.textContent = ativo ? "Salvando..." : textoDoBotao;
      for (const campo of linhasUnicas) campo.readOnly = ativo;
      texto.definirSomenteLeitura(ativo);
    },
    mostrarFalha: (mensagem, saida) => {
      falha.hidden = mensagem === undefined;
      falha.textContent = mensagem ?? "";
      botaoDeSaida.hidden = saida === undefined;
      botaoDeSaida.textContent = saida?.texto ?? "";
      sairDaFalha = saida?.agir ?? (() => {});
    },
    acrescentar: (novo) => {
      texto.definirTexto(acrescentarAoCorpo(rascunho.corpo, novo));
      if (!texto.emFonte() && precisaDaFonte()) {
        texto.alternarFonte();
        avisoDaFonte.hidden = false;
        aoDigitar();
      }
      texto.marcarFim(novo);
    },
  };

  formulario.addEventListener("focusin", (evento) => {
    const focado = linhasUnicas.find((campo) => campo === evento.target);
    if (focado) ultimoFoco = focado;
    else if (evento.target instanceof Node && texto.area.contains(evento.target)) ultimoFoco = texto.area;
  });
  for (const linhaUnica of linhasUnicas) {
    linhaUnica.addEventListener("keydown", (evento) => {
      if (evento.key !== "Enter" || evento.ctrlKey || evento.metaKey || evento.isComposing) return;
      evento.preventDefault();
      texto.focar();
    });
    linhaUnica.addEventListener("input", () => {
      rascunho.titulo = titulo.value;
      rascunho.tags = tags.value;
      aoDigitar();
    });
  }
  formulario.addEventListener("submit", (evento) => {
    evento.preventDefault();
    salvar();
  });
  return editor;
}
