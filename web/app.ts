import type { ResumoNota } from "../src/contratos.ts";
import {
  abaAtiva,
  abrir,
  ativar,
  avancar,
  conteudoDe,
  criarAbas,
  fechar,
  novaAba,
  podeAvancar,
  podeVoltar,
  rascunhoNaoSalvo,
  trocarConteudo,
  vizinha,
  voltar,
  type Aba,
  type Abas,
  type Rascunho,
} from "./abas.ts";
import { FalhaDeRede, criarNota, lerNota, listarNotas } from "./api.ts";
import { resolverLigacao, type DestinoDaLigacao } from "./consultas.ts";
import { iniciarDisposicao } from "./disposicao.ts";
import { criar, criarBotao, elemento, formatarDataCurta } from "./dom.ts";
import { desenharGrafo } from "./grafo.ts";
import { icone, preencherIcones, type NomeIcone } from "./icones.ts";
import { iniciarLateral, mensagemDe, textoDaSecao } from "./lateral.ts";
import { montarMarkdown } from "./markdown-dom.ts";
import { contarPalavras, interpretarMarkdown, textoVisivel } from "./markdown.ts";
import { elementoDoAlvo, type AlvoNaNota } from "./posicao.ts";
import { abrirSeletor } from "./seletor.ts";
import type { Conteudo, NotaCarregada, OpcaoSeletor, TituloSumario } from "./tipos.ts";
import { criarEditor, vistaAviso, vistaInicio, vistaNota, type Editor } from "./vistas.ts";

interface VistaMostrada {
  conteudo: Conteudo;
  dependencias: unknown[];
  pronta: boolean;
}

const listaDeAbas = elemento("abas", HTMLDivElement);
const botaoVoltar = elemento("voltar", HTMLButtonElement);
const botaoAvancar = elemento("avancar", HTMLButtonElement);
const botaoModo = elemento("alternar-modo", HTMLButtonElement);
const cabecalhoTitulo = elemento("cabecalho-titulo", HTMLSpanElement);
const vista = elemento("vista", HTMLDivElement);
const status = elemento("status", HTMLDivElement);
const sumario = elemento("sumario", HTMLElement);
const seletor = elemento("seletor", HTMLDialogElement);

let abas: Abas = criarAbas();
let resumos: ResumoNota[] | undefined;
let mostrada: VistaMostrada | undefined;
let pedidoLista = 0;
let pedidoNota = 0;
let alvoPendente: { id: string; alvo: AlvoNaNota } | undefined;
let limparGrafo: (() => void) | undefined;

const notas = new Map<string, NotaCarregada>();
const falhas = new Map<string, string>();
const titulosSalvos = new Map<string, string>();
const editores = new Map<Rascunho, Editor>();
const rolagens = new WeakMap<Conteudo, number>();
const abasEmFonte = new Set<number>();

preencherIcones(document);
vista.tabIndex = -1;
vista.style.outline = "none";

const disposicao = iniciarDisposicao();
const lateral = iniciarLateral(disposicao, {
  abrirNota,
  tentarDeNovo: () => {
    void atualizarNotas();
    atualizarNotaAtual();
  },
});

function conteudoAtivo(): Conteudo {
  return conteudoDe(abaAtiva(abas));
}

function notaAtiva(): NotaCarregada | undefined {
  const conteudo = conteudoAtivo();
  return conteudo.tipo === "nota" ? notas.get(conteudo.id) : undefined;
}

function tituloDe(conteudo: Conteudo): string {
  if (conteudo.tipo === "inicio") return "Nova aba";
  if (conteudo.tipo === "grafo") return "Grafo";
  if (conteudo.tipo === "rascunho") return conteudo.titulo.trim() || "Sem título";
  return (
    notas.get(conteudo.id)?.titulo ??
    resumos?.find((nota) => nota.id === conteudo.id)?.titulo ??
    titulosSalvos.get(conteudo.id) ??
    "Carregando..."
  );
}

function navegar(novas: Abas): void {
  abas = novas;
  descartarEditoresFechados();
  desenhar();
}

function descartarEditoresFechados(): void {
  for (const [rascunho, editor] of editores) {
    if (abas.lista.some((aba) => aba.historico.includes(rascunho))) continue;
    editor.texto.destruir();
    editores.delete(rascunho);
  }
}

function abrirConteudo(destino: Conteudo, emNovaAba = false): void {
  disposicao.fecharGavetas();
  navegar(abrir(abas, destino, emNovaAba));
}

function abrirNota(id: string, emNovaAba = false, alvo?: AlvoNaNota): void {
  alvoPendente = alvo === undefined ? undefined : { id, alvo };
  abrirConteudo({ tipo: "nota", id }, emNovaAba);
}

function novoRascunho(titulo = "", emNovaAba = false): void {
  abrirConteudo({ tipo: "rascunho", titulo, tags: "", corpo: "" }, emNovaAba);
  const conteudo = conteudoAtivo();
  if (conteudo.tipo === "rascunho") editores.get(conteudo)?.titulo.focus();
}

function abrirGrafo(): void {
  abrirConteudo({ tipo: "grafo" });
}

async function abrirPorTitulo(titulo: string, emNovaAba: boolean): Promise<void> {
  const tela = conteudoAtivo();
  const origem = notaAtiva();
  if (!resolverLigacao(titulo, resumos ?? [], origem).nota) await atualizarNotas();
  if (!resumos || conteudoAtivo() !== tela) return;
  const { nota, secao, titulo: novoTitulo }: DestinoDaLigacao = resolverLigacao(titulo, resumos, origem);
  if (nota) abrirNota(nota.id, emNovaAba, secao === undefined ? undefined : { secao });
  else novoRascunho(novoTitulo, emNovaAba);
}

async function atualizarNotas(): Promise<void> {
  const pedido = ++pedidoLista;
  try {
    const lista = await listarNotas();
    if (pedido !== pedidoLista) return;
    lateral.mostrarFalha(undefined);
    lateral.mostrarLista(lista);
    if (JSON.stringify(lista.notas) === JSON.stringify(resumos)) return;
    resumos = lista.notas;
    lateral.mudarNotas(resumos);
    desenhar();
  } catch (erro) {
    if (pedido === pedidoLista) lateral.mostrarFalha(mensagemDe(erro));
  }
}

function atualizarNotaAtual(): void {
  const conteudo = conteudoAtivo();
  if (conteudo.tipo === "nota") void carregarNota(conteudo.id);
}

async function carregarNota(id: string): Promise<void> {
  const pedido = ++pedidoNota;
  try {
    const nota = await lerNota(id);
    if (pedido !== pedidoNota) return;
    falhas.delete(id);
    if (JSON.stringify(nota) === JSON.stringify(notas.get(id))) return;
    notas.set(id, nota);
  } catch (erro) {
    if (pedido !== pedidoNota) return;
    if (erro instanceof FalhaDeRede && notas.has(id)) return;
    notas.delete(id);
    falhas.set(id, mensagemDe(erro));
  }
  desenhar();
}

function botaoDeAba(aba: Aba): HTMLDivElement {
  const ativa = aba.chave === abas.ativa;
  const caixa = criar("div", "", "aba");
  caixa.classList.toggle("ativa", ativa);
  caixa.classList.toggle("nao-salva", rascunhoNaoSalvo(aba) !== undefined);
  const titulo = criarBotao(tituloDe(conteudoDe(aba)), "aba-titulo");
  titulo.setAttribute("role", "tab");
  titulo.setAttribute("aria-selected", String(ativa));
  titulo.tabIndex = ativa ? 0 : -1;
  titulo.title = titulo.textContent ?? "";
  titulo.addEventListener("click", (evento) => {
    navegar(ativar(abas, aba.chave));
    const conteudo = conteudoAtivo();
    if (evento.detail > 0 && conteudo.tipo === "rascunho") editores.get(conteudo)?.focarUltimo();
  });
  const botaoFechar = criarBotao("", "aba-fechar");
  botaoFechar.setAttribute("aria-label", "Fechar aba");
  botaoFechar.title = "Fechar aba";
  botaoFechar.append(icone("fechar"));
  botaoFechar.addEventListener("click", () => fecharAba(aba.chave));
  caixa.addEventListener("mousedown", (evento) => {
    if (evento.button === 1) evento.preventDefault();
  });
  caixa.addEventListener("auxclick", (evento) => {
    if (evento.button !== 1) return;
    evento.preventDefault();
    fecharAba(aba.chave);
  });
  caixa.append(titulo, botaoFechar);
  return caixa;
}

function focarAbaAtiva(): void {
  listaDeAbas.querySelector<HTMLElement>(".aba.ativa .aba-titulo")?.focus();
}

function desenharAbas(): void {
  const tinhaFoco = listaDeAbas.contains(document.activeElement);
  listaDeAbas.replaceChildren(...abas.lista.map(botaoDeAba));
  if (tinhaFoco) focarAbaAtiva();
  listaDeAbas.querySelector(".aba.ativa")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function fecharAba(chave: number): void {
  const aba = abas.lista.find((candidata) => candidata.chave === chave);
  if (!aba) return;
  if (rascunhoNaoSalvo(aba) && !window.confirm("Descartar o texto que ainda não foi salvo?")) return;
  abasEmFonte.delete(chave);
  navegar(fechar(abas, chave));
}

function desenharCabecalho(): void {
  const aba = abaAtiva(abas);
  const conteudo = conteudoDe(aba);
  cabecalhoTitulo.textContent = tituloDe(conteudo);
  botaoVoltar.disabled = !podeVoltar(aba);
  botaoAvancar.disabled = !podeAvancar(aba);
  botaoModo.hidden = conteudo.tipo !== "nota" && conteudo.tipo !== "rascunho";
  const emFonte =
    conteudo.tipo === "rascunho" ? editores.get(conteudo)?.texto.emFonte() : abasEmFonte.has(aba.chave);
  botaoModo.replaceChildren(icone(emFonte ? "leitura" : "fonte"));
  document.title = conteudo.tipo === "inicio" ? "agora-ai" : `${tituloDe(conteudo)} - agora-ai`;
}

function desenharStatus(): void {
  const conteudo = conteudoAtivo();
  const corpo = conteudo.tipo === "rascunho" ? conteudo.corpo : notaAtiva()?.corpo;
  if (corpo === undefined) {
    status.replaceChildren();
    return;
  }
  const texto = textoVisivel(corpo);
  const palavras = contarPalavras(texto);
  const caracteres = [...texto].length;
  status.replaceChildren(
    criar("span", palavras === 1 ? "1 palavra" : `${palavras} palavras`),
    criar("span", caracteres === 1 ? "1 caractere" : `${caracteres} caracteres`),
  );
}

function rolarAte(alvo: Element | null | undefined): void {
  if (!alvo) return;
  vista.scrollTop += alvo.getBoundingClientRect().top - vista.getBoundingClientRect().top - 16;
}

function irParaSecao(titulo: TituloSumario): void {
  if (abasEmFonte.delete(abas.ativa)) desenhar();
  disposicao.fecharGavetas();
  rolarAte(vista.querySelector(`.markdown #${CSS.escape(titulo.id)}`));
}

function desenharSumario(): void {
  const nota = notaAtiva();
  const titulos = nota ? interpretarMarkdown(nota.corpo).titulos : [];
  if (titulos.length === 0) {
    sumario.replaceChildren(criar("p", "Nenhuma seção para mostrar.", "painel-vazio"));
    return;
  }
  const menorNivel = Math.min(...titulos.map((titulo) => titulo.nivel));
  sumario.replaceChildren(
    ...titulos.map((titulo) => {
      const linha = criarBotao("", "linha");
      linha.title = titulo.texto;
      linha.append(criar("span", titulo.texto, "linha-texto"));
      const recuo = (titulo.nivel - menorNivel) * 16;
      if (recuo > 0) linha.style.paddingLeft = `${8 + recuo}px`;
      linha.addEventListener("click", () => irParaSecao(titulo));
      return linha;
    }),
  );
}

function corpoDaNota(nota: NotaCarregada, emFonte: boolean): HTMLElement {
  if (emFonte) return criar("pre", nota.corpo, "codigo-fonte");
  const corpo = criar("div", "", "markdown");
  corpo.append(
    montarMarkdown(interpretarMarkdown(nota.corpo).nos, {
      existe: (titulo) => !resumos || resolverLigacao(titulo, resumos, nota).nota !== undefined,
      abrir: (titulo) => void abrirPorTitulo(titulo, cliqueComModificador),
    }),
  );
  return corpo;
}

let cliqueComModificador = false;

vista.addEventListener("auxclick", (evento) => {
  const link = evento.target instanceof Element ? evento.target.closest('.markdown a[href="#"]') : null;
  if (!link || evento.button !== 1) return;
  evento.preventDefault();
  link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
});

vista.addEventListener("mousedown", (evento) => {
  if (evento.button === 1 && evento.target instanceof Element && evento.target.closest('.markdown a[href="#"]')) {
    evento.preventDefault();
  }
});

vista.addEventListener(
  "click",
  (evento) => {
    cliqueComModificador = evento.ctrlKey || evento.metaKey;
  },
  { capture: true },
);

function dependenciasDe(conteudo: Conteudo): unknown[] {
  if (conteudo.tipo === "inicio" || conteudo.tipo === "grafo") return [resumos];
  if (conteudo.tipo === "rascunho") return [];
  return [notas.get(conteudo.id), falhas.get(conteudo.id), abasEmFonte.has(abas.ativa), resumos];
}

function editorDe(rascunho: Rascunho): Editor {
  const existente = editores.get(rascunho);
  if (existente) return existente;
  const editor = criarEditor(
    rascunho,
    () => {
      desenharAbas();
      desenharCabecalho();
      desenharStatus();
    },
    () => void salvar(rascunho),
  );
  editores.set(rascunho, editor);
  return editor;
}

function preencherVista(conteudo: Conteudo): boolean {
  if (conteudo.tipo === "inicio") {
    vista.replaceChildren(
      vistaInicio(resumos, {
        novaNota: () => novoRascunho(),
        abrirSeletorDeNotas,
        abrirGrafo,
        abrirNota,
      }),
    );
    return true;
  }
  if (conteudo.tipo === "rascunho") {
    vista.replaceChildren(editorDe(conteudo).formulario);
    return true;
  }
  if (conteudo.tipo === "grafo") {
    const destino = criar("div");
    destino.style.height = "100%";
    vista.replaceChildren(destino);
    if (!resumos) return false;
    limparGrafo = desenharGrafo(destino, {
      notas: resumos,
      abrirNota: (id) => abrirNota(id),
      abrirTag: lateral.buscarTag,
    });
    return true;
  }
  const nota = notas.get(conteudo.id);
  if (nota) {
    vista.replaceChildren(
      vistaNota(nota, corpoDaNota(nota, abasEmFonte.has(abas.ativa)), lateral.buscarTag),
    );
    return true;
  }
  const falha = falhas.get(conteudo.id);
  vista.replaceChildren(
    falha === undefined
      ? vistaAviso("Carregando...", "")
      : vistaAviso("Não foi possível abrir a nota", falha),
  );
  return false;
}

function desenharVista(): void {
  const conteudo = conteudoAtivo();
  const dependencias = dependenciasDe(conteudo);
  const mudouConteudo = mostrada?.conteudo !== conteudo;
  const igual =
    !mudouConteudo && dependencias.every((dependencia, indice) => dependencia === mostrada?.dependencias[indice]);
  if (!igual) {
    if (mostrada?.pronta) rolagens.set(mostrada.conteudo, vista.scrollTop);
    const tinhaFoco = vista.contains(document.activeElement);
    limparGrafo?.();
    limparGrafo = undefined;
    const pronta = preencherVista(conteudo);
    mostrada = { conteudo, dependencias, pronta };
    vista.scrollTop = rolagens.get(conteudo) ?? 0;
    if (tinhaFoco && !vista.contains(document.activeElement)) vista.focus({ preventScroll: true });
  }
  if (mudouConteudo) {
    pedidoNota += 1;
    atualizarNotaAtual();
  }
  rolarAteAlvoPendente();
}

function rolarAteAlvoPendente(): void {
  if (!alvoPendente) return;
  const conteudo = conteudoAtivo();
  if (conteudo.tipo !== "nota" || conteudo.id !== alvoPendente.id) {
    alvoPendente = undefined;
    return;
  }
  if (!notaAtiva()) return;
  if (abasEmFonte.delete(abas.ativa)) {
    desenhar();
    return;
  }
  const { alvo } = alvoPendente;
  alvoPendente = undefined;
  const markdown = vista.querySelector(".markdown");
  const destino = markdown
    ? elementoDoAlvo(markdown, { ...alvo, secao: alvo.secao && textoDaSecao(alvo.secao) }, vista.clientHeight)
    : undefined;
  if (destino) rolarAte(destino);
  else if (alvo.secao === "") vista.scrollTop = 0;
}

function desenhar(): void {
  const conteudo = conteudoAtivo();
  desenharAbas();
  desenharVista();
  desenharCabecalho();
  desenharStatus();
  desenharSumario();
  lateral.marcarAtiva(conteudo.tipo === "nota" ? conteudo.id : undefined);
}

async function salvar(rascunho: Rascunho): Promise<void> {
  const editor = editorDe(rascunho);
  if (editor.salvando) return;
  editor.definirEnvio(true);
  editor.mostrarFalha(undefined);
  const tags = rascunho.tags
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "");
  try {
    const criada = await criarNota({ titulo: rascunho.titulo, tags, corpo: rascunho.corpo });
    titulosSalvos.set(criada.id, rascunho.titulo.trim());
    navegar(trocarConteudo(abas, rascunho, { tipo: "nota", id: criada.id }));
    void atualizarNotas();
  } catch (erro) {
    editor.definirEnvio(false);
    const semResposta = erro instanceof FalhaDeRede;
    const cuidado = semResposta ? " Antes de salvar de novo, confira na lista se a nota já existe." : "";
    editor.mostrarFalha(`${mensagemDe(erro)}${cuidado}`);
    if (semResposta) {
      lateral.abrirPainel("notas");
      void atualizarNotas();
    }
  }
}

function salvarAtivo(): void {
  const conteudo = conteudoAtivo();
  if (conteudo.tipo === "rascunho") void salvar(conteudo);
}

function alternarModo(): void {
  const conteudo = conteudoAtivo();
  if (conteudo.tipo === "rascunho") {
    const { texto } = editorDe(conteudo);
    texto.alternarFonte();
    desenharCabecalho();
    texto.focar();
    return;
  }
  if (conteudo.tipo !== "nota") return;
  if (!abasEmFonte.delete(abas.ativa)) abasEmFonte.add(abas.ativa);
  desenhar();
}

function abrirSeletorDeNotas(): void {
  void atualizarNotas();
  abrirSeletor(seletor, {
    rotulo: "Abrir nota",
    vazio: "Nenhuma nota encontrada.",
    opcoes: (resumos ?? []).map((nota) => ({
      texto: nota.titulo,
      detalhe: formatarDataCurta(nota.criado),
      escolher: () => abrirNota(nota.id),
    })),
    criar: (texto) => novoRascunho(texto.trim()),
  });
}

function comando(texto: string, escolher: () => void, detalhe?: string): OpcaoSeletor {
  return detalhe === undefined ? { texto, escolher } : { texto, detalhe, escolher };
}

function abrirComandos(): void {
  const opcoes = [
    comando("Nova nota", () => novoRascunho(), "Alt+N"),
    comando("Abrir nota", abrirSeletorDeNotas, "Ctrl/Cmd+O"),
    comando("Buscar nas notas", lateral.focarBusca, "Ctrl/Cmd+Shift+F"),
    comando("Abrir grafo", abrirGrafo),
    comando("Ver tags", () => {
      lateral.abrirPainel("tags");
      elemento("aba-tags", HTMLButtonElement).focus();
    }),
    comando("Alternar leitura e fonte", alternarModo, "Ctrl/Cmd+E"),
    comando("Mostrar ou ocultar a lateral", () => disposicao.alternar("esquerda")),
    comando("Mostrar ou ocultar o sumário", () => disposicao.alternar("direita")),
    comando("Fechar aba", () => fecharAba(abas.ativa)),
    comando("Nova aba", () => navegar(novaAba(abas))),
  ];
  abrirSeletor(seletor, { rotulo: "Comandos", vazio: "Nenhum comando encontrado.", opcoes });
}

function aoClicar(id: string, agir: () => void): void {
  elemento(id, HTMLButtonElement).addEventListener("click", agir);
}

aoClicar("faixa-nova", () => novoRascunho());
aoClicar("notas-nova", () => novoRascunho());
aoClicar("faixa-abrir", abrirSeletorDeNotas);
aoClicar("faixa-grafo", abrirGrafo);
aoClicar("faixa-comandos", abrirComandos);
aoClicar("aba-nova", () => navegar(novaAba(abas)));
aoClicar("voltar", () => navegar(voltar(abas)));
aoClicar("avancar", () => navegar(avancar(abas)));
aoClicar("alternar-modo", alternarModo);

listaDeAbas.addEventListener("keydown", (evento) => {
  const total = abas.lista.length;
  const indice = abas.lista.findIndex((aba) => aba.chave === abas.ativa);
  const passo = { ArrowLeft: -1, ArrowRight: 1, Home: -indice, End: total - 1 - indice }[evento.key];
  if (passo === undefined) return;
  evento.preventDefault();
  navegar(vizinha(abas, passo));
  focarAbaAtiva();
});

const ATALHOS: Record<string, () => void> = {
  o: abrirSeletorDeNotas,
  p: abrirComandos,
  e: alternarModo,
  s: salvarAtivo,
};

function atalhoDe(evento: KeyboardEvent): (() => void) | undefined {
  if (evento.altKey) {
    const novaNota = evento.code === "KeyN" && !evento.ctrlKey && !evento.metaKey;
    return novaNota ? () => novoRascunho() : undefined;
  }
  if (!evento.ctrlKey && !evento.metaKey) return undefined;
  const tecla = evento.key.toLowerCase();
  if (evento.shiftKey) return tecla === "f" ? lateral.focarBusca : undefined;
  if (tecla === "enter") {
    const noEditor = evento.target instanceof Element && evento.target.closest("form") !== null;
    return noEditor ? salvarAtivo : undefined;
  }
  return Object.hasOwn(ATALHOS, tecla) ? ATALHOS[tecla] : undefined;
}

window.addEventListener("keydown", (evento) => {
  if (evento.key === "Escape") {
    if (!seletor.open) disposicao.fecharGavetas();
    return;
  }
  const atalho = atalhoDe(evento);
  if (!atalho) return;
  evento.preventDefault();
  if (!evento.repeat && !seletor.open) atalho();
});

window.addEventListener("focus", () => {
  void atualizarNotas();
  atualizarNotaAtual();
});

window.addEventListener("beforeunload", (evento) => {
  if (abas.lista.some(rascunhoNaoSalvo)) evento.preventDefault();
});

desenhar();
void atualizarNotas();
