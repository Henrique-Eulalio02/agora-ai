export function elemento<T extends HTMLElement>(id: string, tipo: new () => T): T {
  const encontrado = document.getElementById(id);
  if (!(encontrado instanceof tipo)) throw new Error(`Elemento ausente na tela: ${id}`);
  return encontrado;
}

export function criar<K extends keyof HTMLElementTagNameMap>(
  nome: K,
  texto = "",
  classe = "",
): HTMLElementTagNameMap[K] {
  const novo = document.createElement(nome);
  novo.textContent = texto;
  if (classe) novo.className = classe;
  return novo;
}

const formatoData = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeStyle: "short" });

export function formatarData(iso: string): string {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? iso : formatoData.format(data);
}

const formatoDataCurta = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" });

export function formatarDataCurta(iso: string): string {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? iso : formatoDataCurta.format(data);
}

export function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();
}

export function criarBotao(texto = "", classe = ""): HTMLButtonElement {
  const botao = criar("button", texto, classe);
  botao.type = "button";
  return botao;
}

export function aoAbrir(alvo: HTMLElement, abrir: (emNovaAba: boolean) => void): void {
  alvo.addEventListener("click", (evento) => abrir(evento.ctrlKey || evento.metaKey));
  alvo.addEventListener("mousedown", (evento) => {
    if (evento.button === 1) evento.preventDefault();
  });
  alvo.addEventListener("auxclick", (evento) => {
    if (evento.button !== 1) return;
    evento.preventDefault();
    abrir(true);
  });
}
