import { randomInt } from "node:crypto";
import { ErroAgora, type PerguntaQuestionario, type Questionario } from "../contratos.ts";
import { transmitirTexto, type OpcoesIa } from "./cliente.ts";
import { AVISO_SOBRE_A_NOTA, mensagemComNota, type NotaEstudada } from "./nota.ts";

const ERRADAS_POR_PERGUNTA = 3;

const INSTRUCOES = [
  "Você cria questionários de múltipla escolha em português do Brasil para o usuário testar o que estudou.",
  AVISO_SOBRE_A_NOTA,
  "Use só o que a nota ensina e cubra partes diferentes dela, sem repetir perguntas.",
  "As alternativas erradas devem ser plausíveis, claramente incorretas e de tamanho parecido com a correta.",
  "A ordem das alternativas será sorteada: não cite letras nem posições.",
  "A explicação diz em uma ou duas frases por que a resposta está certa.",
  "Escreva texto simples, sem markdown. Se a nota for curta, faça menos perguntas.",
].join(" ");

const texto = { type: "string" } as const;

function esquema(quantidade: number) {
  return {
    type: "object",
    properties: {
      perguntas: {
        type: "array",
        minItems: 1,
        maxItems: quantidade,
        items: {
          type: "object",
          properties: {
            enunciado: texto,
            correta: texto,
            erradas: { type: "array", minItems: ERRADAS_POR_PERGUNTA, maxItems: ERRADAS_POR_PERGUNTA, items: texto },
            explicacao: texto,
          },
          required: ["enunciado", "correta", "erradas", "explicacao"],
          additionalProperties: false,
        },
      },
    },
    required: ["perguntas"],
    additionalProperties: false,
  };
}

const preenchido = (valor: unknown): valor is string => typeof valor === "string" && valor.trim() !== "";

function embaralhar(itens: readonly string[]): string[] {
  const restantes = [...itens];
  return itens.flatMap(() => restantes.splice(randomInt(restantes.length), 1));
}

function montarPergunta(dados: unknown): PerguntaQuestionario[] {
  if (typeof dados !== "object" || dados === null) return [];
  const { enunciado, correta, erradas, explicacao } = dados as Record<string, unknown>;
  if (!preenchido(enunciado) || !preenchido(correta) || !preenchido(explicacao)) return [];
  if (!Array.isArray(erradas) || erradas.length !== ERRADAS_POR_PERGUNTA || !erradas.every(preenchido)) return [];
  const opcoes = [correta, ...erradas].map((opcao) => opcao.trim());
  if (new Set(opcoes).size !== opcoes.length) return [];
  const alternativas = embaralhar(opcoes);
  return [
    {
      enunciado: enunciado.trim(),
      alternativas,
      correta: alternativas.indexOf(correta.trim()),
      explicacao: explicacao.trim(),
    },
  ];
}

function lerPerguntas(resposta: string): unknown[] {
  try {
    const { perguntas } = JSON.parse(resposta) as { perguntas?: unknown };
    return Array.isArray(perguntas) ? perguntas : [];
  } catch {
    return [];
  }
}

export async function criarQuestionario(
  nota: NotaEstudada,
  quantidade: number,
  opcoes: OpcoesIa,
): Promise<Questionario> {
  if (nota.corpo.trim() === "") throw new ErroAgora("A nota não tem texto para virar questionário.");
  let resposta = "";
  const trechos = transmitirTexto(
    {
      instructions: INSTRUCOES,
      input: [mensagemComNota(nota), { role: "user", content: `Crie um questionário com ${quantidade} perguntas.` }],
      text: { format: { type: "json_schema", name: "questionario", strict: true, schema: esquema(quantidade) } },
    },
    opcoes,
  );
  for await (const trecho of trechos) resposta += trecho;
  const perguntas = lerPerguntas(resposta).flatMap(montarPergunta).slice(0, quantidade);
  if (perguntas.length === 0) {
    throw new ErroAgora("A OpenAI não conseguiu criar perguntas sobre esta nota. Tente de novo.", "ocupado");
  }
  return { perguntas };
}
