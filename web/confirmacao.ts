import { criar, criarBotao } from "./dom.ts";

export interface PerguntaDeConfirmacao {
  titulo: string;
  texto: string;
  acao: string;
}

export function confirmar(dialogo: HTMLDialogElement, { titulo, texto, acao }: PerguntaDeConfirmacao): Promise<boolean> {
  const cancelar = criarBotao("Voltar", "botao-contorno");
  const aceitar = criarBotao(acao, "botao-perigo");
  const botoes = criar("div", "", "confirmacao-acoes");
  botoes.append(cancelar, aceitar);
  const cabecalho = criar("h2", titulo);
  cabecalho.id = "confirmacao-titulo";
  dialogo.setAttribute("aria-labelledby", cabecalho.id);
  dialogo.replaceChildren(cabecalho, criar("p", texto), botoes);
  dialogo.returnValue = "";
  cancelar.addEventListener("click", () => dialogo.close());
  aceitar.addEventListener("click", () => dialogo.close("sim"));
  const resposta = new Promise<boolean>((resolver) => {
    dialogo.addEventListener("close", () => resolver(dialogo.returnValue === "sim"), { once: true });
  });
  dialogo.showModal();
  cancelar.focus();
  return resposta;
}
