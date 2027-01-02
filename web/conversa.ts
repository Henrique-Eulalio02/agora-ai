import type { MensagemConversa } from "../src/contratos.ts";
import { conversar } from "./api.ts";
import { DIAGRAMA_MUDOU } from "./diagrama.ts";
import { criar, criarBotao, elemento } from "./dom.ts";
import { icone } from "./icones.ts";
import { montarMarkdown, montarMarkdownParcial } from "./markdown-dom.ts";
import { interpretarMarkdown } from "./markdown.ts";
import type { LigacoesMarkdown } from "./tipos.ts";

const FOLGA_DO_FIM_PX = 48;
const ALTURA_MAXIMA_DO_CAMPO_PX = 160;
const SUGESTOES_DA_NOTA = ["Resuma esta nota", "Explique com um exemplo", "O que vale revisar primeiro?"];
const SUGESTOES_GERAIS = ["Monte um plano de estudos para hoje", "Como estudar com mais foco?"];

export interface NotaDaConversa {
  id: string;
  titulo: string;
}

export interface AcoesConversa {
  ligacoes: LigacoesMarkdown;
  criarQuestionario: (nota: NotaDaConversa) => void;
  adicionarANota: (nota: NotaDaConversa, texto: string) => void;
}

interface Conversa {
  nota: NotaDaConversa | undefined;
  mensagens: MensagemConversa[];
  parcial: string;
  controle: AbortController | undefined;
  falha: string | undefined;
  digitado: string;
}

function conversaVazia(nota: NotaDaConversa | undefined): Conversa {
  return { nota, mensagens: [], parcial: "", controle: undefined, falha: undefined, digitado: "" };
}

function trocarFilhos(pai: HTMLElement, filhos: readonly HTMLElement[]): void {
  const mantidos = filhos.findIndex((filho, indice) => pai.children[indice] !== filho);
  const iguais = mantidos < 0 ? filhos.length : mantidos;
  while (pai.children.length > iguais) pai.lastElementChild?.remove();
  pai.append(...filhos.slice(iguais));
}

export function iniciarConversa({ ligacoes, criarQuestionario, adicionarANota }: AcoesConversa) {
  const painel = elemento("painel-conversa", HTMLElement);
  const assunto = elemento("conversa-assunto", HTMLParagraphElement);
  const botaoLimpar = elemento("conversa-limpar", HTMLButtonElement);
  const lista = elemento("conversa-mensagens", HTMLDivElement);
  const situacao = elemento("conversa-situacao", HTMLParagraphElement);
  const campo = elemento("conversa-campo", HTMLTextAreaElement);
  const botaoEnviar = elemento("conversa-enviar", HTMLButtonElement);

  const conversas = new Map<string | undefined, Conversa>();
  const baloes = new WeakMap<MensagemConversa, HTMLElement>();
  let seguindoOFim = true;
  let atual = conversaVazia(undefined);
  conversas.set(undefined, atual);

  function balao({ autor, texto }: MensagemConversa, montar = montarMarkdown): HTMLElement {
    const caixa = criar("div", "", `mensagem ${autor}`);
    caixa.append(criar("span", autor === "usuario" ? "Você" : "Ágora", "somente-leitor"));
    if (autor === "usuario") {
      caixa.append(criar("p", texto));
      return caixa;
    }
    const corpo = criar("div", "", "markdown");
    corpo.append(montar(interpretarMarkdown(texto).nos, ligacoes));
    for (const titulo of corpo.querySelectorAll("[id]")) titulo.removeAttribute("id");
    caixa.append(corpo);
    return caixa;
  }

  function botaoAdicionar(nota: NotaDaConversa, texto: string): HTMLButtonElement {
    const botao = criarBotao("Adicionar à nota", "mensagem-acao");
    botao.prepend(icone("mais"));
    botao.addEventListener("click", () => adicionarANota(nota, texto));
    return botao;
  }

  function balaoCompleto(mensagem: MensagemConversa): HTMLElement {
    const caixa = balao(mensagem);
    if (atual.nota && mensagem.autor === "assistente") caixa.append(botaoAdicionar(atual.nota, mensagem.texto));
    return caixa;
  }

  function balaoDa(mensagem: MensagemConversa): HTMLElement {
    const pronto = baloes.get(mensagem) ?? balaoCompleto(mensagem);
    baloes.set(mensagem, pronto);
    return pronto;
  }

  function sugestao(texto: string, agir: () => void): HTMLButtonElement {
    const botao = criarBotao(texto, "sugestao");
    botao.addEventListener("click", agir);
    return botao;
  }

  function apresentacao({ nota }: Conversa): HTMLElement {
    const caixa = criar("div", "", "conversa-vazia");
    caixa.append(
      criar(
        "p",
        nota
          ? "Pergunte sobre a nota aberta. O texto dela vai para a OpenAI junto com a sua pergunta."
          : "Conversa geral, sem acesso às suas notas. Abra uma nota para conversar sobre ela.",
      ),
      ...(nota ? SUGESTOES_DA_NOTA : SUGESTOES_GERAIS).map((texto) => sugestao(texto, () => perguntar(texto))),
    );
    if (nota) caixa.append(sugestao("Criar um questionário", () => criarQuestionario(nota)));
    return caixa;
  }

  function avisoDeFalha(conversa: Conversa, mensagem: string): HTMLElement {
    const caixa = criar("div", "", "conversa-falha");
    caixa.setAttribute("role", "alert");
    const tentar = criarBotao("Tentar de novo", "botao-contorno");
    tentar.addEventListener("click", () => {
      campo.focus();
      void responder(conversa);
    });
    caixa.append(criar("p", mensagem), tentar);
    return caixa;
  }

  function respostaEmAndamento(conversa: Conversa): HTMLElement {
    if (conversa.parcial !== "") {
      return balao({ autor: "assistente", texto: conversa.parcial }, montarMarkdownParcial);
    }
    return criar("p", "Pensando...", "pensando");
  }

  function ajustarAlturaDoCampo(): void {
    campo.style.height = "auto";
    campo.style.height = `${Math.min(campo.scrollHeight, ALTURA_MAXIMA_DO_CAMPO_PX)}px`;
  }

  function desenharControles(): void {
    const respondendo = atual.controle !== undefined;
    const rotulo = respondendo ? "Parar resposta" : "Enviar";
    botaoEnviar.replaceChildren(icone(respondendo ? "parar" : "enviar"));
    botaoEnviar.title = rotulo;
    botaoEnviar.setAttribute("aria-label", rotulo);
    botaoEnviar.disabled = !respondendo && campo.value.trim() === "";
    botaoLimpar.hidden = atual.mensagens.length === 0;
    ajustarAlturaDoCampo();
  }

  function desenhar(irParaOFim = true): void {
    const noFim = lista.scrollHeight - lista.scrollTop - lista.clientHeight < FOLGA_DO_FIM_PX;
    assunto.textContent = atual.nota?.titulo ?? "Conversa geral";
    assunto.title = assunto.textContent;
    const itens = atual.mensagens.map(balaoDa);
    if (itens.length === 0) itens.push(apresentacao(atual));
    if (atual.controle || atual.parcial !== "") itens.push(respostaEmAndamento(atual));
    if (atual.falha !== undefined) itens.push(avisoDeFalha(atual, atual.falha));
    trocarFilhos(lista, itens);
    if (irParaOFim || noFim) lista.scrollTop = lista.scrollHeight;
    desenharControles();
  }

  function desenharParcial(conversa: Conversa): void {
    if (conversa !== atual) return;
    const noFim = lista.scrollHeight - lista.scrollTop - lista.clientHeight < FOLGA_DO_FIM_PX;
    lista.lastElementChild?.replaceWith(respostaEmAndamento(conversa));
    if (noFim) lista.scrollTop = lista.scrollHeight;
  }

  function encerrar(conversa: Conversa, falha?: string): void {
    conversa.controle = undefined;
    conversa.falha = falha;
    if (falha === undefined) {
      if (conversa.parcial.trim() !== "") conversa.mensagens.push({ autor: "assistente", texto: conversa.parcial });
      conversa.parcial = "";
    }
    if (conversa !== atual) return;
    desenhar(false);
    situacao.textContent = falha === undefined ? "Resposta pronta." : "";
  }

  async function responder(conversa: Conversa): Promise<void> {
    const controle = new AbortController();
    conversa.controle = controle;
    conversa.parcial = "";
    conversa.falha = undefined;
    desenhar();
    situacao.textContent = "Ágora está respondendo.";
    const { mensagens, nota } = conversa;
    try {
      const trechos = conversar({ mensagens, ...(nota ? { notaId: nota.id } : {}) }, controle.signal);
      for await (const trecho of trechos) {
        if (conversa.controle !== controle) return;
        conversa.parcial += trecho;
        desenharParcial(conversa);
      }
      if (conversa.controle === controle) encerrar(conversa);
    } catch (erro) {
      if (conversa.controle === controle) encerrar(conversa, erro instanceof Error ? erro.message : String(erro));
    }
  }

  function parar(conversa: Conversa): void {
    const { controle } = conversa;
    encerrar(conversa);
    controle?.abort();
  }

  function perguntar(texto: string): void {
    if (atual.controle || texto.trim() === "") return;
    atual.mensagens.push({ autor: "usuario", texto: texto.trim() });
    campo.focus();
    void responder(atual);
  }

  function enviarCampo(): void {
    if (atual.controle || campo.value.trim() === "") return;
    const texto = campo.value;
    campo.value = "";
    perguntar(texto);
  }

  botaoEnviar.addEventListener("click", () => {
    if (atual.controle) parar(atual);
    else enviarCampo();
    campo.focus();
  });
  lista.addEventListener("scroll", () => {
    seguindoOFim = lista.scrollHeight - lista.scrollTop - lista.clientHeight < FOLGA_DO_FIM_PX;
  });
  lista.addEventListener(DIAGRAMA_MUDOU, () => {
    if (seguindoOFim) lista.scrollTop = lista.scrollHeight;
  });
  campo.addEventListener("input", desenharControles);
  campo.addEventListener("keydown", (evento) => {
    if (evento.key !== "Enter" || evento.shiftKey || evento.isComposing) return;
    evento.preventDefault();
    enviarCampo();
  });
  botaoLimpar.addEventListener("click", () => {
    const { controle, nota } = atual;
    atual.controle = undefined;
    controle?.abort();
    atual = conversaVazia(nota);
    conversas.set(nota?.id, atual);
    situacao.textContent = "";
    desenhar();
    campo.focus();
  });

  new ResizeObserver(ajustarAlturaDoCampo).observe(painel);
  desenhar();

  return {
    focar: () => campo.focus(),
    mudarNota: (nota: NotaDaConversa | undefined) => {
      if (nota?.id === atual.nota?.id && nota?.titulo === atual.nota?.titulo) return;
      atual.digitado = campo.value;
      const conversa = conversas.get(nota?.id) ?? conversaVazia(nota);
      conversa.nota = nota;
      conversas.set(nota?.id, conversa);
      const mesma = conversa === atual;
      atual = conversa;
      if (!mesma) campo.value = conversa.digitado;
      situacao.textContent = "";
      desenhar();
    },
  };
}
