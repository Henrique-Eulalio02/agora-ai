import type { ListaNotas, ResultadoBusca, ResumoNota } from "../src/contratos.ts";
import { buscarNotas } from "./api.ts";
import { notasComTag } from "./consultas.ts";
import type { Disposicao, Ordem } from "./disposicao.ts";
import { aoAbrir, criar, criarBotao, elemento } from "./dom.ts";
import { icone } from "./icones.ts";
import { interpretarMarkdown } from "./markdown.ts";
import type { AlvoNaNota } from "./posicao.ts";

const ATRASO_BUSCA_MS = 200;
const LIMITE_DA_API = 10;

export type Painel = "notas" | "busca" | "tags";

const PAINEIS: readonly Painel[] = ["notas", "busca", "tags"];

const NOME_DA_ORDEM: Record<Ordem, string> = {
  recentes: "mais recentes",
  antigas: "mais antigas",
  az: "A-Z",
  za: "Z-A",
};

export interface AcoesLateral {
  abrirNota: (id: string, emNovaAba: boolean, alvo?: AlvoNaNota) => void;
  tentarDeNovo: () => void;
}

export function mensagemDe(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

function ordenar(notas: readonly ResumoNota[], ordem: Ordem): ResumoNota[] {
  const porData = (a: ResumoNota, b: ResumoNota) => Date.parse(b.criado) - Date.parse(a.criado);
  const porTitulo = (a: ResumoNota, b: ResumoNota) => a.titulo.localeCompare(b.titulo, "pt-BR");
  const comparar: Record<Ordem, (a: ResumoNota, b: ResumoNota) => number> = {
    recentes: porData,
    antigas: (a, b) => porData(b, a),
    az: porTitulo,
    za: (a, b) => porTitulo(b, a),
  };
  return [...notas].sort(comparar[ordem]);
}

function contarTags(notas: readonly ResumoNota[]): [string, number][] {
  const contagem = new Map<string, number>();
  for (const nota of notas) {
    for (const tag of new Set(nota.tags)) contagem.set(tag, (contagem.get(tag) ?? 0) + 1);
  }
  return [...contagem].sort(([tagA, usosA], [tagB, usosB]) => usosB - usosA || tagA.localeCompare(tagB, "pt-BR"));
}

export function textoDaSecao(secao: string): string {
  return interpretarMarkdown(`# ${secao}`).titulos[0]?.texto ?? secao;
}

function vazio(texto: string): HTMLParagraphElement {
  return criar("p", texto, "painel-vazio");
}

export function iniciarLateral(disposicao: Disposicao, acoes: AcoesLateral) {
  const listaDeNotas = elemento("notas-lista", HTMLDivElement);
  const botaoOrdenar = elemento("notas-ordenar", HTMLButtonElement);
  const campo = elemento("busca", HTMLInputElement);
  const situacao = elemento("busca-situacao", HTMLParagraphElement);
  const resultados = elemento("busca-resultados", HTMLDivElement);
  const listaDeTags = elemento("tags-lista", HTMLDivElement);
  const falha = elemento("falha", HTMLDivElement);
  const falhaTexto = elemento("falha-texto", HTMLParagraphElement);
  const avisos = elemento("avisos", HTMLDetailsElement);
  const avisosTitulo = elemento("avisos-titulo", HTMLElement);
  const avisosLista = elemento("avisos-lista", HTMLUListElement);
  const contagem = elemento("vault-contagem", HTMLElement);
  const guias = PAINEIS.map((painel) => ({
    painel,
    guia: elemento(`aba-${painel}`, HTMLButtonElement),
    secao: elemento(`painel-${painel}`, HTMLElement),
  }));

  let notas: ResumoNota[] | undefined;
  let ativa: string | undefined;
  let pedidoBusca = 0;
  let espera: number | undefined;

  function selecionar(painel: Painel): void {
    for (const item of guias) {
      const escolhido = item.painel === painel;
      item.guia.setAttribute("aria-selected", String(escolhido));
      item.guia.tabIndex = escolhido ? 0 : -1;
      item.secao.hidden = !escolhido;
    }
  }

  function marcarAtiva(id: string | undefined): void {
    ativa = id;
    for (const linha of listaDeNotas.querySelectorAll<HTMLElement>(".linha")) {
      linha.setAttribute("aria-current", String(linha.dataset["id"] === ativa));
    }
  }

  function linhaDaNota(nota: ResumoNota): HTMLButtonElement {
    const linha = criarBotao("", "linha");
    linha.dataset["id"] = nota.id;
    linha.title = nota.titulo;
    linha.append(criar("span", nota.titulo, "linha-texto"));
    aoAbrir(linha, (emNovaAba) => acoes.abrirNota(nota.id, emNovaAba));
    return linha;
  }

  function desenharNotas(): void {
    const ordem = disposicao.ordem();
    const titulo = `Ordem: ${NOME_DA_ORDEM[ordem]}. Clique para mudar.`;
    botaoOrdenar.title = titulo;
    botaoOrdenar.setAttribute("aria-label", titulo);
    if (!notas) {
      listaDeNotas.replaceChildren(vazio("Carregando..."));
      return;
    }
    const linhas = ordenar(notas, ordem).map(linhaDaNota);
    listaDeNotas.replaceChildren(...(linhas.length > 0 ? linhas : [vazio("Nenhuma nota ainda.")]));
    marcarAtiva(ativa);
  }

  function desenharTags(): void {
    const linhas = contarTags(notas ?? []).map(([tag, usos]) => {
      const linha = criarBotao("", "linha");
      linha.append(icone("tag"), criar("span", tag, "linha-texto"), criar("span", String(usos), "linha-contagem"));
      linha.addEventListener("click", () => buscarTag(tag));
      return linha;
    });
    const textoVazio = notas ? "Nenhuma tag ainda." : "Carregando...";
    listaDeTags.replaceChildren(...(linhas.length > 0 ? linhas : [vazio(textoVazio)]));
  }

  function mostrarAvisos(lista: ListaNotas["avisos"]): void {
    avisos.hidden = lista.length === 0;
    avisosTitulo.textContent = lista.length === 1 ? "1 arquivo ignorado" : `${lista.length} arquivos ignorados`;
    avisosLista.replaceChildren(...lista.map((aviso) => criar("li", `${aviso.arquivo}: ${aviso.motivo}`)));
  }

  function mostrarFalha(mensagem: string | undefined): void {
    falha.hidden = mensagem === undefined;
    falhaTexto.textContent = mensagem ?? "";
  }

  function trechoDe(resultado: ResultadoBusca): HTMLButtonElement {
    const trecho = criarBotao("", "resultado-trecho");
    if (resultado.secao) trecho.append(criar("small", textoDaSecao(resultado.secao)));
    trecho.append(
      ...resultado.partes.map((parte) =>
        parte.destaque ? criar("mark", parte.texto) : document.createTextNode(parte.texto),
      ),
    );
    const termo = resultado.partes.find((parte) => parte.destaque)?.texto;
    const alvo = { secao: resultado.secao, ...(termo === undefined ? {} : { termo }) };
    aoAbrir(trecho, (emNovaAba) => acoes.abrirNota(resultado.id, emNovaAba, alvo));
    return trecho;
  }

  function desenharResultados(lista: ResultadoBusca[]): void {
    const grupos = new Map<string, ResultadoBusca[]>();
    for (const resultado of lista) grupos.set(resultado.id, [...(grupos.get(resultado.id) ?? []), resultado]);
    resultados.replaceChildren(
      ...[...grupos.values()].map((trechos) => {
        const grupo = criar("div", "", "resultado");
        const titulo = criar("div", trechos[0]?.titulo ?? "", "resultado-titulo");
        titulo.append(criar("span", String(trechos.length), "linha-contagem"));
        grupo.append(titulo, ...trechos.map(trechoDe));
        return grupo;
      }),
    );
    const total = lista.length === 1 ? "1 resultado" : `${lista.length} resultados`;
    const possivelCorte = lista.length >= LIMITE_DA_API ? `Os ${lista.length} melhores resultados` : total;
    situacao.textContent = lista.length === 0 ? "Nenhum resultado" : possivelCorte;
  }

  function desenharNotasComTag(tag: string): void {
    const encontradas = notasComTag(tag, notas ?? []);
    resultados.replaceChildren(...encontradas.map(linhaDaNota));
    const total = encontradas.length === 1 ? "1 nota" : `${encontradas.length} notas`;
    situacao.textContent = encontradas.length === 0 ? "Nenhuma nota com esta tag" : total;
  }

  function limparResultados(): void {
    resultados.replaceChildren();
    situacao.textContent = "";
  }

  async function buscar(): Promise<void> {
    window.clearTimeout(espera);
    const pedido = ++pedidoBusca;
    const consulta = campo.value.trim();
    if (consulta === "") {
      limparResultados();
      return;
    }
    if (consulta.startsWith("#")) {
      desenharNotasComTag(consulta.slice(1));
      return;
    }
    try {
      const resposta = await buscarNotas(consulta);
      if (pedido !== pedidoBusca) return;
      mostrarFalha(undefined);
      mostrarAvisos(resposta.avisos);
      desenharResultados(resposta.resultados);
    } catch (erro) {
      if (pedido !== pedidoBusca) return;
      limparResultados();
      mostrarFalha(mensagemDe(erro));
    }
  }

  function abrirPainel(painel: Painel): void {
    disposicao.mostrar("esquerda");
    selecionar(painel);
  }

  function focarBusca(): void {
    abrirPainel("busca");
    campo.focus();
    campo.select();
  }

  function buscarTag(tag: string): void {
    abrirPainel("busca");
    campo.value = `#${tag}`;
    situacao.textContent = "";
    resultados.replaceChildren();
    void buscar();
    campo.focus();
  }

  for (const [indice, item] of guias.entries()) {
    item.guia.addEventListener("click", () => selecionar(item.painel));
    item.guia.addEventListener("keydown", (evento) => {
      const passo = { ArrowLeft: -1, ArrowRight: 1 }[evento.key];
      if (passo === undefined) return;
      evento.preventDefault();
      const vizinho = guias[(indice + passo + guias.length) % guias.length];
      if (!vizinho) return;
      selecionar(vizinho.painel);
      vizinho.guia.focus();
    });
  }

  campo.addEventListener("input", () => {
    window.clearTimeout(espera);
    pedidoBusca += 1;
    if (campo.value.trim() === "") {
      limparResultados();
      return;
    }
    situacao.textContent = "";
    espera = window.setTimeout(() => void buscar(), ATRASO_BUSCA_MS);
  });

  botaoOrdenar.addEventListener("click", () => {
    disposicao.alternarOrdem();
    desenharNotas();
  });
  elemento("falha-tentar", HTMLButtonElement).addEventListener("click", () => {
    mostrarFalha(undefined);
    acoes.tentarDeNovo();
    void buscar();
  });

  selecionar("notas");
  desenharNotas();
  desenharTags();

  return {
    refazerBusca: () => void buscar(),
    marcarAtiva,
    abrirPainel,
    focarBusca,
    buscarTag,
    mostrarFalha,
    mostrarLista: (lista: ListaNotas) => {
      mostrarAvisos(lista.avisos);
      contagem.textContent = lista.notas.length === 1 ? "1 nota" : `${lista.notas.length} notas`;
    },
    mudarNotas: (novas: ResumoNota[]) => {
      notas = novas;
      desenharNotas();
      desenharTags();
      if (campo.value.trim() !== "") void buscar();
    },
  };
}
