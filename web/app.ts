import type { ResumoNota } from "../src/contratos.ts";
import {
  abaAtiva,
  abrir,
  ativar,
  avancar,
  conteudoDe,
  criarAbas,
  edicaoAproveitavel,
  edicaoDaNota,
  esquecerNota,
  fechar,
  irPara,
  novaAba,
  podeAvancar,
  podeVoltar,
  rascunhoNaoSalvo,
  temTexto,
  trocarConteudo,
  vizinha,
  voltar,
  type Aba,
  type Abas,
  type Edicao,
  type Rascunho,
} from "./abas.ts";
import { ErroDoServidor, FalhaDeRede, criarNota, editarNota, excluirNota, lerNota, listarNotas } from "./api.ts";
import { confirmar } from "./confirmacao.ts";
import { resolverLigacao, type DestinoDaLigacao } from "./consultas.ts";
import { iniciarConversa, type NotaDaConversa } from "./conversa.ts";
import { iniciarDisposicao } from "./disposicao.ts";
import { criar, criarBotao, elemento, formatarDataCurta } from "./dom.ts";
import { camposDaNota, corpoParaGravar, separarTags } from "./edicao.ts";
import { desenharGrafo } from "./grafo.ts";
import { icone, preencherIcones, type NomeIcone } from "./icones.ts";
import { iniciarLateral, mensagemDe, textoDaSecao } from "./lateral.ts";
import { montarMarkdown } from "./markdown-dom.ts";
import { contarPalavras, interpretarMarkdown, textoVisivel } from "./markdown.ts";
import { iniciarPainelDireito } from "./painel-direito.ts";
import { elementoDoAlvo, type AlvoNaNota } from "./posicao.ts";
import { criarTelaQuestionario, type TelaQuestionario } from "./questionario.ts";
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
const botaoQuestionario = elemento("criar-questionario", HTMLButtonElement);
const botaoEditar = elemento("editar-nota", HTMLButtonElement);
const botaoExcluir = elemento("excluir-nota", HTMLButtonElement);
const cabecalhoTitulo = elemento("cabecalho-titulo", HTMLSpanElement);
const vista = elemento("vista", HTMLDivElement);
const status = elemento("status", HTMLDivElement);
const sumario = elemento("sumario", HTMLElement);
const seletor = elemento("seletor", HTMLDialogElement);
const confirmacao = elemento("confirmacao", HTMLDialogElement);
const avisoBreve = elemento("aviso-breve", HTMLParagraphElement);

const DURACAO_DO_AVISO_MS = 7000;

let abas: Abas = criarAbas();
let resumos: ResumoNota[] | undefined;
let mostrada: VistaMostrada | undefined;
let pedidoLista = 0;
let pedidoNota = 0;
let alvoPendente: { id: string; alvo: AlvoNaNota } | undefined;
let limparGrafo: (() => void) | undefined;

let esperaDoAviso: number | undefined;

const notas = new Map<string, NotaCarregada>();
const versoes = new Map<string, string>();
const falhas = new Map<string, string>();
const titulosSalvos = new Map<string, string>();
const editores = new Map<Rascunho | Edicao, Editor>();
const questionarios = new Map<Conteudo, TelaQuestionario>();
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

const painelDireito = iniciarPainelDireito(disposicao);
const conversa = iniciarConversa({
  ligacoes: {
    existe: (titulo) => !resumos || resolverLigacao(titulo, resumos, notaAtiva()).nota !== undefined,
    abrir: (titulo) => void abrirPorTitulo(titulo, false),
  },
  criarQuestionario: abrirQuestionario,
  adicionarANota: (nota, texto) => void adicionarANota(nota, texto),
});

function avisar(texto: string): void {
  window.clearTimeout(esperaDoAviso);
  avisoBreve.textContent = texto;
  esperaDoAviso = window.setTimeout(() => {
    avisoBreve.textContent = "";
  }, DURACAO_DO_AVISO_MS);
}

function ehEditavel(conteudo: Conteudo): conteudo is Rascunho | Edicao {
  return conteudo.tipo === "rascunho" || conteudo.tipo === "edicao";
}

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
  if (ehEditavel(conteudo)) return conteudo.titulo.trim() || "Sem título";
  if (conteudo.tipo === "questionario") return `Questionário: ${conteudo.titulo}`;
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
  descartarQuestionariosFechados();
  desenhar();
}

function descartarEditoresFechados(): void {
  for (const [rascunho, editor] of editores) {
    if (abas.lista.some((aba) => aba.historico.includes(rascunho))) continue;
    editor.texto.destruir();
    editores.delete(rascunho);
  }
}

function descartarQuestionariosFechados(): void {
  for (const [conteudo, tela] of questionarios) {
    if (abas.lista.some((aba) => aba.historico.includes(conteudo))) continue;
    tela.destruir();
    questionarios.delete(conteudo);
  }
}

function telaDoQuestionario(conteudo: Extract<Conteudo, { tipo: "questionario" }>): TelaQuestionario {
  const existente = questionarios.get(conteudo);
  if (existente) return existente;
  const { notaId, titulo } = conteudo;
  const tela = criarTelaQuestionario({ notaId, titulo, abrirNota: () => abrirNota(notaId) });
  questionarios.set(conteudo, tela);
  return tela;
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

function abrirQuestionario({ id, titulo }: NotaDaConversa): void {
  abrirConteudo({ tipo: "questionario", notaId: id, titulo }, true);
}

function abrirQuestionarioDaNota(): void {
  const nota = notaAtiva();
  if (nota) abrirQuestionario(nota);
}

function notaDaConversa(): NotaDaConversa | undefined {
  const conteudo = conteudoAtivo();
  if (conteudo.tipo === "questionario") return { id: conteudo.notaId, titulo: conteudo.titulo };
  if (conteudo.tipo === "edicao") return { id: conteudo.id, titulo: conteudo.original.titulo };
  return conteudo.tipo === "nota" ? { id: conteudo.id, titulo: tituloDe(conteudo) } : undefined;
}

function abrirConversa(): void {
  painelDireito.abrir("conversa");
  conversa.focar();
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
    const { nota, versao } = await lerNota(id);
    if (pedido !== pedidoNota) return;
    falhas.delete(id);
    versoes.set(id, versao);
    if (JSON.stringify(nota) === JSON.stringify(notas.get(id))) return;
    notas.set(id, nota);
  } catch (erro) {
    if (pedido !== pedidoNota) return;
    if (erro instanceof FalhaDeRede && notas.has(id)) return;
    notas.delete(id);
    versoes.delete(id);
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
    if (evento.detail > 0 && ehEditavel(conteudo)) editores.get(conteudo)?.focarUltimo();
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
  botaoModo.hidden = conteudo.tipo !== "nota" && !ehEditavel(conteudo);
  for (const botao of [botaoQuestionario, botaoEditar, botaoExcluir]) botao.hidden = notaAtiva() === undefined;
  const emFonte =
    ehEditavel(conteudo) ? editores.get(conteudo)?.texto.emFonte() : abasEmFonte.has(aba.chave);
  botaoModo.replaceChildren(icone(emFonte ? "leitura" : "fonte"));
  document.title = conteudo.tipo === "inicio" ? "agora-ai" : `${tituloDe(conteudo)} - agora-ai`;
}

function desenharStatus(): void {
  const conteudo = conteudoAtivo();
  const corpo = ehEditavel(conteudo) ? conteudo.corpo : notaAtiva()?.corpo;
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
  if (ehEditavel(conteudo) || conteudo.tipo === "questionario") return [];
  return [notas.get(conteudo.id), falhas.get(conteudo.id), abasEmFonte.has(abas.ativa), resumos];
}

function editorDe(rascunho: Rascunho | Edicao): Editor {
  const existente = editores.get(rascunho);
  if (existente) return existente;
  const editor = criarEditor(
    rascunho,
    () => {
      desenharAbas();
      desenharCabecalho();
      desenharStatus();
    },
    () => void salvarEditavel(rascunho),
    rascunho.tipo === "edicao" ? () => void cancelarEdicao(rascunho) : undefined,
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
  if (ehEditavel(conteudo)) {
    vista.replaceChildren(editorDe(conteudo).formulario);
    return true;
  }
  if (conteudo.tipo === "questionario") {
    vista.replaceChildren(telaDoQuestionario(conteudo).elemento);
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
  conversa.mudarNota(notaDaConversa());
  lateral.marcarAtiva(conteudo.tipo === "nota" || conteudo.tipo === "edicao" ? conteudo.id : undefined);
}

async function salvar(rascunho: Rascunho): Promise<void> {
  const editor = editorDe(rascunho);
  if (editor.salvando) return;
  editor.definirEnvio(true);
  editor.mostrarFalha(undefined);
  const tags = separarTags(rascunho.tags);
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

function servidorDesatualizado(versao: string): boolean {
  if (versao !== "") return false;
  avisar("O servidor aberto é de uma versão anterior. Encerre-o, rode `npm run web` de novo e recarregue a página.");
  return true;
}

function editarNotaAtiva(): Edicao | undefined {
  const leitura = conteudoAtivo();
  if (leitura.tipo === "edicao") return leitura;
  if (leitura.tipo !== "nota") return undefined;
  const aberta = edicaoAproveitavel(abas, leitura.id, versoes.get(leitura.id));
  if (aberta) {
    navegar(irPara(abas, aberta));
    return aberta;
  }
  const desatualizada = edicaoDaNota(abas, leitura.id);
  const nota = notas.get(leitura.id);
  const versao = versoes.get(leitura.id);
  if (!nota || versao === undefined || servidorDesatualizado(versao)) return undefined;
  const original = camposDaNota(nota);
  const edicao: Edicao = {
    tipo: "edicao",
    id: leitura.id,
    versao,
    ...original,
    original,
    tagsOriginais: nota.tags,
    leitura,
  };
  rolagens.set(edicao, vista.scrollTop);
  abasEmFonte.delete(abas.ativa);
  disposicao.fecharGavetas();
  const semAntiga = desatualizada ? trocarConteudo(abas, desatualizada, desatualizada.leitura) : abas;
  navegar(trocarConteudo(semAntiga, leitura, edicao));
  editores.get(edicao)?.titulo.focus({ preventScroll: true });
  return edicao;
}

function sairDaEdicao(edicao: Edicao): void {
  navegar(trocarConteudo(abas, edicao, edicao.leitura));
}

async function cancelarEdicao(edicao: Edicao): Promise<void> {
  if (editorDe(edicao).salvando) return;
  const descartar =
    !temTexto(edicao) ||
    (await confirmar(confirmacao, {
      titulo: "Descartar as alterações?",
      texto: "O que você mudou nesta nota desde que abriu a edição será perdido.",
      acao: "Descartar",
    }));
  if (descartar) sairDaEdicao(edicao);
}

function guardarNota(nota: NotaCarregada, versao: string): void {
  pedidoNota += 1;
  notas.set(nota.id, nota);
  versoes.set(nota.id, versao);
}

async function gravarEdicao(edicao: Edicao): Promise<void> {
  const { id, versao, titulo, original, tagsOriginais } = edicao;
  const tags = edicao.tags === original.tags ? tagsOriginais : separarTags(edicao.tags);
  const corpo = corpoParaGravar(edicao.corpo, original.corpo);
  try {
    const salva = await editarNota(id, versao, { titulo, tags, corpo });
    guardarNota(salva.nota, salva.versao);
  } catch (erro) {
    if (!(erro instanceof ErroDoServidor) || erro.status !== 412) throw erro;
    const noDisco = await lerNota(id);
    const jaGravada =
      noDisco.nota.corpo === corpo &&
      noDisco.nota.titulo === titulo.trim() &&
      JSON.stringify(noDisco.nota.tags) === JSON.stringify(tags);
    if (!jaGravada) throw erro;
    guardarNota(noDisco.nota, noDisco.versao);
  }
}

async function salvarEdicao(edicao: Edicao): Promise<void> {
  const editor = editorDe(edicao);
  if (editor.salvando) return;
  if (!temTexto(edicao)) {
    sairDaEdicao(edicao);
    return;
  }
  editor.definirEnvio(true);
  editor.mostrarFalha(undefined);
  try {
    await gravarEdicao(edicao);
    sairDaEdicao(edicao);
    avisar("Nota salva.");
    void atualizarNotas();
    lateral.refazerBusca();
  } catch (erro) {
    editor.definirEnvio(false);
    const status = erro instanceof ErroDoServidor ? erro.status : undefined;
    if (status !== 412 && status !== 404) {
      editor.mostrarFalha(mensagemDe(erro));
      return;
    }
    const motivo = status === 412 ? "A nota mudou no disco enquanto você editava." : "A nota não existe mais no vault.";
    editor.mostrarFalha(`${motivo} Seu texto continua aqui, ainda não salvo.`, {
      texto: "Salvar como nota nova",
      agir: () => void salvarComoNova(edicao, status === 412 ? " (minha versão)" : ""),
    });
  }
}

async function salvarComoNova(edicao: Edicao, sufixo: string): Promise<void> {
  const editor = editorDe(edicao);
  if (editor.salvando) return;
  editor.definirEnvio(true);
  editor.mostrarFalha(undefined);
  const titulo = `${edicao.titulo.trim()}${sufixo}`;
  try {
    const corpo = corpoParaGravar(edicao.corpo, edicao.original.corpo);
    const criada = await criarNota({ titulo, tags: separarTags(edicao.tags), corpo });
    titulosSalvos.set(criada.id, titulo);
    navegar(trocarConteudo(abas, edicao, { tipo: "nota", id: criada.id }));
    avisar(`Seu texto foi salvo em “${titulo}”. A outra versão continua como estava.`);
    void atualizarNotas();
  } catch (erro) {
    editor.definirEnvio(false);
    editor.mostrarFalha(mensagemDe(erro), {
      texto: "Salvar como nota nova",
      agir: () => void salvarComoNova(edicao, sufixo),
    });
  }
}

async function adicionarANota({ id }: NotaDaConversa, texto: string): Promise<void> {
  const aberta = edicaoDaNota(abas, id);
  if (aberta && temTexto(aberta)) {
    disposicao.fecharGavetas();
    navegar(irPara(abas, aberta));
  } else {
    if (aberta) navegar(trocarConteudo(irPara(abas, aberta), aberta, aberta.leitura));
    abrirNota(id);
    await carregarNota(id);
  }
  const ativo = conteudoAtivo();
  const edicao = "id" in ativo && ativo.id === id ? editarNotaAtiva() : undefined;
  const editor = edicao && editorDe(edicao);
  if (!editor || editor.salvando) {
    avisar("A nota não pôde ser editada agora. Tente de novo.");
    return;
  }
  editor.acrescentar(texto);
  editor.texto.focar();
  vista.scrollTop = vista.scrollHeight;
  avisar("Resposta acrescentada no fim da nota. Use as setas da barra para mudar de lugar e salve.");
}

function esquecer(id: string): void {
  pedidoNota += 1;
  notas.delete(id);
  versoes.delete(id);
  falhas.delete(id);
  navegar(esquecerNota(abas, id));
  void atualizarNotas();
}

async function excluirNotaAtiva(): Promise<void> {
  const nota = notaAtiva();
  const versao = nota && versoes.get(nota.id);
  if (!nota || versao === undefined) return;
  const { id, titulo } = nota;
  const edicao = edicaoDaNota(abas, id);
  if (edicao && temTexto(edicao)) {
    navegar(irPara(abas, edicao));
    avisar("Salve ou cancele esta edição antes de excluir a nota.");
    return;
  }
  const excluir = await confirmar(confirmacao, {
    titulo: `Excluir “${titulo}”?`,
    texto: "A nota sai da lista e vai para a pasta .agora/lixeira do seu vault, de onde você pode recuperá-la.",
    acao: "Excluir nota",
  });
  if (!excluir) return;
  try {
    const { arquivo } = await excluirNota(id, versao);
    esquecer(id);
    avisar(`“${titulo}” foi para ${arquivo}.`);
  } catch (erro) {
    const status = erro instanceof ErroDoServidor ? erro.status : undefined;
    if (status === 404) esquecer(id);
    if (status === 412) void carregarNota(id);
    avisar(
      status === 412
        ? "A nota mudou no disco e não foi excluída. Confira a versão atual e tente de novo."
        : mensagemDe(erro),
    );
  }
}

function salvarEditavel(conteudo: Rascunho | Edicao): Promise<void> {
  return conteudo.tipo === "edicao" ? salvarEdicao(conteudo) : salvar(conteudo);
}

function salvarAtivo(): void {
  const conteudo = conteudoAtivo();
  if (ehEditavel(conteudo)) void salvarEditavel(conteudo);
}

function alternarModo(): void {
  const conteudo = conteudoAtivo();
  if (ehEditavel(conteudo)) {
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
    comando("Conversar", abrirConversa, "Ctrl/Cmd+J"),
    ...(notaAtiva()
      ? [
          comando("Editar esta nota", () => void editarNotaAtiva()),
          comando("Excluir esta nota", () => void excluirNotaAtiva()),
          comando("Criar questionário sobre esta nota", abrirQuestionarioDaNota),
        ]
      : []),
    comando("Ver tags", () => {
      lateral.abrirPainel("tags");
      elemento("aba-tags", HTMLButtonElement).focus();
    }),
    comando("Alternar leitura e fonte", alternarModo, "Ctrl/Cmd+E"),
    comando("Mostrar ou ocultar a lateral", () => disposicao.alternar("esquerda")),
    comando("Mostrar ou ocultar o painel direito", () => disposicao.alternar("direita")),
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
aoClicar("faixa-conversa", abrirConversa);
aoClicar("criar-questionario", abrirQuestionarioDaNota);
aoClicar("editar-nota", () => void editarNotaAtiva());
aoClicar("excluir-nota", () => void excluirNotaAtiva());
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
  j: abrirConversa,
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
    if (!seletor.open && !confirmacao.open) disposicao.fecharGavetas();
    return;
  }
  const atalho = atalhoDe(evento);
  if (!atalho) return;
  evento.preventDefault();
  if (!evento.repeat && !seletor.open && !confirmacao.open) atalho();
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
