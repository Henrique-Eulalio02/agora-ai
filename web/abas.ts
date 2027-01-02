import type { Conteudo } from "./tipos.ts";

export type Rascunho = Extract<Conteudo, { tipo: "rascunho" }>;

export type Edicao = Extract<Conteudo, { tipo: "edicao" }>;

export interface Aba {
  chave: number;
  historico: readonly Conteudo[];
  posicao: number;
}

export interface Abas {
  lista: readonly Aba[];
  ativa: number;
  proximaChave: number;
}

const INICIO: Conteudo = { tipo: "inicio" };

function abaCom(chave: number, conteudo: Conteudo): Aba {
  return { chave, historico: [conteudo], posicao: 0 };
}

export function criarAbas(): Abas {
  return { lista: [abaCom(1, { ...INICIO })], ativa: 1, proximaChave: 2 };
}

export function abaAtiva(abas: Abas): Aba {
  const aba = abas.lista.find((candidata) => candidata.chave === abas.ativa);
  if (!aba) throw new Error("Nenhuma aba ativa.");
  return aba;
}

export function conteudoDe(aba: Aba): Conteudo {
  return aba.historico[aba.posicao] ?? INICIO;
}

export function temTexto(conteudo: Conteudo): boolean {
  if (conteudo.tipo === "edicao") {
    const { titulo, tags, corpo, original } = conteudo;
    return titulo !== original.titulo || tags !== original.tags || corpo !== original.corpo;
  }
  return conteudo.tipo === "rascunho" && [conteudo.titulo, conteudo.tags, conteudo.corpo].some((campo) => campo !== "");
}

export function rascunhoNaoSalvo(aba: Aba): Rascunho | Edicao | undefined {
  return aba.historico.find(
    (conteudo): conteudo is Rascunho | Edicao =>
      (conteudo.tipo === "rascunho" || conteudo.tipo === "edicao") && temTexto(conteudo),
  );
}

export function ativar(abas: Abas, chave: number): Abas {
  return abas.lista.some((aba) => aba.chave === chave) ? { ...abas, ativa: chave } : abas;
}

export function vizinha(abas: Abas, passo: number): Abas {
  const indice = abas.lista.findIndex((aba) => aba.chave === abas.ativa);
  const total = abas.lista.length;
  const alvo = abas.lista[(((indice + passo) % total) + total) % total];
  return alvo ? ativar(abas, alvo.chave) : abas;
}

function inserirDepoisDaAtiva(abas: Abas, conteudo: Conteudo): Abas {
  const chave = abas.proximaChave;
  const indice = abas.lista.findIndex((aba) => aba.chave === abas.ativa);
  const lista = [...abas.lista.slice(0, indice + 1), abaCom(chave, conteudo), ...abas.lista.slice(indice + 1)];
  return { lista, ativa: chave, proximaChave: chave + 1 };
}

export function novaAba(abas: Abas): Abas {
  return inserirDepoisDaAtiva(abas, { ...INICIO });
}

function substituir(abas: Abas, nova: Aba): Abas {
  return { ...abas, lista: abas.lista.map((aba) => (aba.chave === nova.chave ? nova : aba)) };
}

function mesmoDestinoUnico(atual: Conteudo, destino: Conteudo): boolean {
  if (destino.tipo === "grafo") return atual.tipo === "grafo";
  if (destino.tipo === "questionario") return atual.tipo === "questionario" && atual.notaId === destino.notaId;
  if (destino.tipo !== "nota") return false;
  return (atual.tipo === "nota" || atual.tipo === "edicao") && atual.id === destino.id;
}

function abaJaAberta(abas: Abas, destino: Conteudo): Aba | undefined {
  const ativa = abaAtiva(abas);
  if (mesmoDestinoUnico(conteudoDe(ativa), destino)) return ativa;
  return abas.lista.find((aba) => mesmoDestinoUnico(conteudoDe(aba), destino));
}

function rascunhoVazio(conteudo: Conteudo): boolean {
  return conteudo.tipo === "rascunho" && !temTexto(conteudo);
}

export function abrir(abas: Abas, destino: Conteudo, emNovaAba = false): Abas {
  const existente = abaJaAberta(abas, destino);
  if (existente) return ativar(abas, existente.chave);

  const aba = abaAtiva(abas);
  const atual = conteudoDe(aba);
  if (!emNovaAba && rascunhoVazio(destino) && rascunhoVazio(atual)) return abas;

  const perderiaRascunho =
    temTexto(atual) || aba.historico.slice(aba.posicao + 1).some((conteudo) => temTexto(conteudo));
  const grafoSobreOutraVista = destino.tipo === "grafo" && atual.tipo !== "inicio";
  if (emNovaAba || perderiaRascunho || grafoSobreOutraVista) return inserirDepoisDaAtiva(abas, destino);

  const anteriores = aba.historico.slice(0, rascunhoVazio(atual) ? aba.posicao : aba.posicao + 1);
  return substituir(abas, { ...aba, historico: [...anteriores, destino], posicao: anteriores.length });
}

export function fechar(abas: Abas, chave: number): Abas {
  const indice = abas.lista.findIndex((aba) => aba.chave === chave);
  if (indice < 0) return abas;
  const lista = abas.lista.filter((aba) => aba.chave !== chave);
  if (lista.length === 0) {
    const nova = abas.proximaChave;
    return { lista: [abaCom(nova, { ...INICIO })], ativa: nova, proximaChave: nova + 1 };
  }
  const herdeira = lista[Math.min(indice, lista.length - 1)];
  const ativa = abas.ativa === chave && herdeira ? herdeira.chave : abas.ativa;
  return { ...abas, lista, ativa };
}

export function podeVoltar(aba: Aba): boolean {
  return aba.posicao > 0;
}

export function podeAvancar(aba: Aba): boolean {
  return aba.posicao < aba.historico.length - 1;
}

function deslocar(abas: Abas, passo: number): Abas {
  const aba = abaAtiva(abas);
  const posicao = aba.posicao + passo;
  if (posicao < 0 || posicao >= aba.historico.length) return abas;
  return substituir(abas, { ...aba, posicao });
}

export function voltar(abas: Abas): Abas {
  return deslocar(abas, -1);
}

export function avancar(abas: Abas): Abas {
  return deslocar(abas, 1);
}

export function trocarConteudo(abas: Abas, antigo: Conteudo, novo: Conteudo): Abas {
  const lista = abas.lista.map((aba) =>
    aba.historico.includes(antigo)
      ? { ...aba, historico: aba.historico.map((conteudo) => (conteudo === antigo ? novo : conteudo)) }
      : aba,
  );
  return { ...abas, lista };
}

export function edicaoDaNota(abas: Abas, id: string): Edicao | undefined {
  return abas.lista
    .flatMap((aba) => aba.historico)
    .find((conteudo): conteudo is Edicao => conteudo.tipo === "edicao" && conteudo.id === id);
}

export function edicaoAproveitavel(abas: Abas, id: string, versao: string | undefined): Edicao | undefined {
  const edicao = edicaoDaNota(abas, id);
  return edicao && (temTexto(edicao) || edicao.versao === versao) ? edicao : undefined;
}

export function irPara(abas: Abas, conteudo: Conteudo): Abas {
  const aba = abas.lista.find((candidata) => candidata.historico.includes(conteudo));
  if (!aba) return abas;
  return ativar(substituir(abas, { ...aba, posicao: aba.historico.indexOf(conteudo) }), aba.chave);
}

export function esquecerNota(abas: Abas, id: string): Abas {
  const daNota = (conteudo: Conteudo) =>
    (conteudo.tipo === "nota" || conteudo.tipo === "edicao") && conteudo.id === id;
  return abas.lista.reduce((atuais, aba) => {
    const historico = aba.historico.filter((conteudo) => !daNota(conteudo));
    if (historico.length === aba.historico.length) return atuais;
    if (historico.length === 0) return fechar(atuais, aba.chave);
    const anteriores = aba.historico.slice(0, aba.posicao + 1).filter((conteudo) => !daNota(conteudo)).length;
    return substituir(atuais, { ...aba, historico, posicao: Math.max(0, anteriores - 1) });
  }, abas);
}
