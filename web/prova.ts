import type { PerguntaQuestionario } from "../src/contratos.ts";

export interface Prova {
  perguntas: readonly PerguntaQuestionario[];
  respostas: readonly number[];
  atual: number;
}

export function iniciarProva(perguntas: readonly PerguntaQuestionario[]): Prova {
  return { perguntas, respostas: [], atual: 0 };
}

export function perguntaAtual(prova: Prova): PerguntaQuestionario | undefined {
  return prova.perguntas[prova.atual];
}

export function respostaAtual(prova: Prova): number | undefined {
  return prova.respostas[prova.atual];
}

export function responder(prova: Prova, alternativa: number): Prova {
  const pergunta = perguntaAtual(prova);
  if (!pergunta || respostaAtual(prova) !== undefined || pergunta.alternativas[alternativa] === undefined) return prova;
  return { ...prova, respostas: [...prova.respostas, alternativa] };
}

export function avancarPergunta(prova: Prova): Prova {
  return respostaAtual(prova) === undefined ? prova : { ...prova, atual: prova.atual + 1 };
}

export function perguntasErradas({ perguntas, respostas }: Prova): PerguntaQuestionario[] {
  return perguntas.filter((pergunta, indice) => respostas[indice] !== pergunta.correta);
}
