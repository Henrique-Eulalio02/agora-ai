import type { PerguntaQuestionario } from "../src/contratos.ts";
import { criarQuestionario } from "./api.ts";
import { criar, criarBotao } from "./dom.ts";
import { icone } from "./icones.ts";
import {
  avancarPergunta,
  iniciarProva,
  perguntaAtual,
  perguntasErradas,
  responder,
  respostaAtual,
  type Prova,
} from "./prova.ts";

const QUANTIDADES = [5, 10, 15];

export interface OpcoesTelaQuestionario {
  notaId: string;
  titulo: string;
  abrirNota: () => void;
}

export interface TelaQuestionario {
  elemento: HTMLElement;
  destruir: () => void;
}

let proximoGrupo = 1;

function botaoPrincipal(texto: string, agir: () => void): HTMLButtonElement {
  const botao = criarBotao(texto, "botao-principal");
  botao.addEventListener("click", agir);
  return botao;
}

function botaoDiscreto(texto: string, agir: () => void): HTMLButtonElement {
  const botao = criarBotao(texto, "botao-contorno");
  botao.addEventListener("click", agir);
  return botao;
}

function acoes(...botoes: HTMLElement[]): HTMLDivElement {
  const linha = criar("div", "", "questionario-acoes");
  linha.append(...botoes);
  return linha;
}

function opcao(grupo: string, valor: number, texto: string, classe: string): [HTMLLabelElement, HTMLInputElement] {
  const rotulo = criar("label", "", classe);
  const campo = criar("input");
  campo.type = "radio";
  campo.name = grupo;
  campo.value = String(valor);
  rotulo.append(campo, criar("span", texto));
  return [rotulo, campo];
}

function textoDoAcerto(acertos: number, total: number): string {
  if (acertos === total) return "Você acertou tudo. A nota está bem estudada.";
  if (acertos === 0) return "Vale reler a nota com calma e tentar de novo.";
  return "Revise as perguntas abaixo e refaça só as que errou.";
}

export function criarTelaQuestionario({ notaId, titulo, abrirNota }: OpcoesTelaQuestionario): TelaQuestionario {
  const elemento = criar("article", "", "folha questionario");
  let quantidade = QUANTIDADES[0] ?? 5;
  let criadas: readonly PerguntaQuestionario[] = [];
  let controle: AbortController | undefined;

  function mostrar(titular: HTMLElement, ...resto: HTMLElement[]): void {
    const tinhaFoco = elemento.contains(document.activeElement);
    titular.tabIndex = -1;
    elemento.replaceChildren(titular, ...resto);
    elemento.parentElement?.scrollTo({ top: 0 });
    if (tinhaFoco) titular.focus({ preventScroll: true });
  }

  function sobreANota(): HTMLParagraphElement {
    const linha = criar("p", "Sobre a nota ", "questionario-nota");
    const botao = criarBotao(titulo, "ligacao");
    botao.addEventListener("click", abrirNota);
    linha.append(botao);
    return linha;
  }

  function mostrarPreparo(falha?: string): void {
    const grupo = criar("fieldset", "", "quantidades");
    const nome = `quantidade-${proximoGrupo++}`;
    grupo.append(criar("legend", "Quantas perguntas?"));
    for (const valor of QUANTIDADES) {
      const [rotulo, campo] = opcao(nome, valor, String(valor), "quantidade");
      campo.checked = valor === quantidade;
      campo.addEventListener("change", () => {
        quantidade = valor;
      });
      grupo.append(rotulo);
    }
    const aviso = criar("p", falha ?? "", "questionario-falha");
    aviso.setAttribute("role", "alert");
    aviso.hidden = falha === undefined;
    mostrar(
      criar("h1", "Questionário", "folha-titulo"),
      sobreANota(),
      grupo,
      aviso,
      acoes(botaoPrincipal(falha === undefined ? "Criar questionário" : "Tentar de novo", () => void gerar())),
      criar("p", "O texto da nota será enviado à OpenAI para criar as perguntas.", "questionario-detalhe"),
    );
  }

  function mostrarEspera(cancelar: () => void): void {
    const situacao = criar("p", "Lendo a nota e escrevendo as perguntas. Costuma levar alguns segundos.", "pensando");
    situacao.setAttribute("role", "status");
    mostrar(
      criar("h1", "Criando o questionário...", "folha-titulo"),
      sobreANota(),
      situacao,
      acoes(botaoDiscreto("Cancelar", cancelar)),
    );
  }

  async function gerar(): Promise<void> {
    const atual = new AbortController();
    controle = atual;
    mostrarEspera(() => {
      atual.abort();
      mostrarPreparo();
    });
    try {
      const { perguntas } = await criarQuestionario({ notaId, quantidade }, atual.signal);
      if (atual.signal.aborted) return;
      criadas = perguntas;
      mostrarPergunta(iniciarProva(criadas));
    } catch (erro) {
      if (!atual.signal.aborted) mostrarPreparo(erro instanceof Error ? erro.message : String(erro));
    }
  }

  function correcao(pergunta: PerguntaQuestionario, resposta: number): HTMLElement {
    const acertou = resposta === pergunta.correta;
    const caixa = criar("div", "", `correcao ${acertou ? "certa" : "errada"}`);
    caixa.setAttribute("role", "status");
    const veredito = criar("strong");
    veredito.append(icone(acertou ? "certo" : "fechar"), acertou ? "Você acertou" : "Não foi dessa vez");
    caixa.append(veredito, criar("p", pergunta.explicacao));
    return caixa;
  }

  function marcarAlternativas(rotulos: HTMLLabelElement[], pergunta: PerguntaQuestionario, resposta: number): void {
    for (const [indice, rotulo] of rotulos.entries()) {
      for (const campo of rotulo.querySelectorAll("input")) campo.disabled = true;
      if (indice === pergunta.correta) {
        rotulo.classList.add("certa");
        rotulo.append(criar("small", "Resposta certa"));
      } else if (indice === resposta) {
        rotulo.classList.add("errada");
        rotulo.append(criar("small", "Sua resposta"));
      }
    }
  }

  function mostrarPergunta(prova: Prova): void {
    const pergunta = perguntaAtual(prova);
    if (!pergunta) {
      mostrarResultado(prova);
      return;
    }
    const total = prova.perguntas.length;
    const progresso = criar("progress", "", "questionario-progresso");
    progresso.max = total;
    progresso.value = prova.atual;
    progresso.setAttribute("aria-label", "Perguntas respondidas");

    const enunciado = criar("h1", pergunta.enunciado, "enunciado");
    enunciado.id = `enunciado-${proximoGrupo++}`;
    const grupo = criar("div", "", "alternativas");
    grupo.setAttribute("role", "radiogroup");
    grupo.setAttribute("aria-labelledby", enunciado.id);

    let escolhida: number | undefined;
    const conferir = botaoPrincipal("Conferir", () => {
      if (escolhida === undefined) return;
      const respondida = responder(prova, escolhida);
      const resposta = respostaAtual(respondida);
      if (resposta === undefined) return;
      marcarAlternativas(rotulos, pergunta, resposta);
      progresso.value = prova.atual + 1;
      const ultima = prova.atual + 1 === total;
      const proxima = botaoPrincipal(ultima ? "Ver resultado" : "Próxima pergunta", () =>
        mostrarPergunta(avancarPergunta(respondida)),
      );
      rodape.replaceChildren(proxima);
      rodape.before(correcao(pergunta, resposta));
      proxima.focus();
    });
    conferir.disabled = true;
    const rodape = acoes(conferir);

    const rotulos = pergunta.alternativas.map((alternativa, indice) => {
      const [rotulo, campo] = opcao(enunciado.id, indice, alternativa, "alternativa");
      campo.addEventListener("change", () => {
        escolhida = indice;
        conferir.disabled = false;
      });
      campo.addEventListener("keydown", (evento) => {
        if (evento.key === "Enter") conferir.click();
      });
      return rotulo;
    });
    grupo.append(...rotulos);

    mostrar(enunciado, grupo, rodape);
    const topo = criar("div", "", "questionario-topo");
    topo.append(criar("span", `Pergunta ${prova.atual + 1} de ${total}`), progresso);
    elemento.prepend(topo);
  }

  function revisao(pergunta: PerguntaQuestionario): HTMLLIElement {
    const item = criar("li");
    item.append(
      criar("strong", pergunta.enunciado),
      criar("p", `Resposta certa: ${pergunta.alternativas[pergunta.correta] ?? ""}`, "revisao-certa"),
      criar("p", pergunta.explicacao),
    );
    return item;
  }

  function mostrarResultado(prova: Prova): void {
    const erradas = perguntasErradas(prova);
    const total = prova.perguntas.length;
    const acertos = total - erradas.length;
    const botoes = [
      ...(erradas.length > 0 && erradas.length < total
        ? [botaoPrincipal("Refazer as que errei", () => mostrarPergunta(iniciarProva(erradas)))]
        : []),
      botaoDiscreto("Refazer tudo", () => mostrarPergunta(iniciarProva(criadas))),
      botaoDiscreto("Criar outro questionário", () => mostrarPreparo()),
    ];
    const lista = criar("ul", "", "revisao");
    lista.append(...erradas.map(revisao));
    mostrar(
      criar("h1", `Você acertou ${acertos} de ${total}`, "folha-titulo"),
      sobreANota(),
      criar("p", textoDoAcerto(acertos, total)),
      acoes(...botoes),
      ...(erradas.length > 0 ? [criar("h2", "Para revisar", "revisao-titulo"), lista] : []),
    );
  }

  mostrarPreparo();
  return { elemento, destruir: () => controle?.abort() };
}
