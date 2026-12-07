"use strict";

const el = (id) => document.getElementById(id);
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const perc = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const panels = { carteira: "painelCarteira", fundos: "painelFundos", tesouro: "painelTesouro", fontes: "painelFontes", calculadora: "painelCalculadora" };
const hosts = new Set(["www.xpasset.com.br", "www.kinea.com.br", "realestate.patria.com", "www.planalto.gov.br", "planalto.gov.br", "dados.cvm.gov.br", "www.tesourotransparente.gov.br"]);
let selected = "", searchId = 0, profileId = 0, simulationId = 0, treasuryId = 0, managerId = 0;
let treasuryRequested = false, publicationsRequested = false;
let treasuryData = null, projecaoId = 0;
let suggestions = [], highlighted = -1, suggestId = 0, debounce, suggestionRequest;
let searchResults = null, onlyActive = false;
const marketTickers = new Set(["MXRF11", "HGLG11"]);
let marketRequest;
const marketTime = new Intl.DateTimeFormat("pt-BR", {dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
const systemColor = window.matchMedia?.("(prefers-color-scheme: dark)");
const compactCurrency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
const compactNumber = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const examples = {
  mxrf: { nome: "Maxi Renda FII", cnpj: "97521225000125", ticker_verificado: "MXRF11" },
  kinea: { nome: "Kinea Renda Imobiliária", cnpj: "12005956000165" },
  vennture: { nome: "Vennture FIDC", cnpj: "27538303000119" },
};

function text(parent, tag, value, className = "") {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  parent.append(node);
  return node;
}

function source(parent, label, address) {
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || !hosts.has(url.hostname)) return;
    text(text(parent, "li", ""), "a", label, "source-link").href = url.href;
  } catch { /* Ignore malformed links. */ }
}

function message(id, label) {
  el(id).textContent = label;
}

function formatBRL(value) {
  return value == null || !Number.isFinite(Number(value)) ? "Não informado" : brl.format(Number(value));
}

function formatRate(value) {
  return value == null || !Number.isFinite(Number(value)) ? "Não informada" : perc.format(Number(value)) + "% a.a.";
}

function date(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  return m ? m[3] + "/" + m[2] + "/" + m[1] : "Não informada";
}

async function api(path, options) {
  const r = await fetch(path, options);
  let data;
  try { data = await r.json(); } catch { throw Error("Serviço indisponível. Tente novamente."); }
  if (!r.ok) throw Error(typeof data.detail === "string" ? data.detail : "Confira os campos e tente novamente.");
  return data;
}

function setTheme(value, remember = false) {
  value = ["system", "light", "dark"].includes(value) ? value : "system";
  const root = document.documentElement;
  const dark = value === "dark" || (value === "system" && !!systemColor?.matches);
  root.dataset.theme = value;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
  el("temaInterface").value = value;
  if (remember) { try { localStorage.setItem("radar-theme", value); } catch { /* A private window may block storage. */ } }
}

setTheme(document.documentElement.dataset.theme);
el("temaInterface").addEventListener("change", (event) => setTheme(event.target.value, true));
systemColor?.addEventListener?.("change", () => {
  if (document.documentElement.dataset.theme === "system") setTheme("system");
});
for (const buttonId of ["irSimulador", "irSimuladorMercado"]) {
  el(buttonId).addEventListener("click", () => {
    const heading = el("simTitulo");
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    el("simulador").scrollIntoView?.({block:"start"});
  });
}

const sectionTabs = [...document.querySelectorAll("[data-page]")];
for (const [index, tab] of sectionTabs.entries()) {
  tab.addEventListener("keydown", (event) => {
    const offsets = { ArrowLeft: -1, ArrowRight: 1 };
    let next = offsets[event.key] ? (index + offsets[event.key] + sectionTabs.length) % sectionTabs.length : -1;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = sectionTabs.length - 1;
    if (next < 0) return;
    event.preventDefault(); sectionTabs[next].focus(); sectionTabs[next].click();
  });
  tab.addEventListener("click", () => {
    switchSection(tab.dataset.page);
  });
}

function switchSection(page) {
  if (!Object.hasOwn(panels, page)) return;
  for (const option of sectionTabs) {
    const active = option.dataset.page === page;
    option.tabIndex = active ? 0 : -1;
    option.setAttribute("aria-selected", String(active));
  }
  for (const [key, id] of Object.entries(panels)) el(id).hidden = key !== page;
  el("busca").hidden = page !== "fundos";
  el("atalhosBusca").hidden = page !== "fundos";
  el("busca").parentElement.hidden = page !== "fundos";
  dismissSuggestions();
  el("radar-tabs")?.dispatchEvent(new CustomEvent("radar:section-active", {detail: {page}}));
  if (page === "carteira" && !catalogueOpened) queuePortfolioCatalogue(true);
  if (page === "tesouro" && !treasuryRequested) loadTreasury();
  if (page === "fontes" && !publicationsRequested) loadPublications();
}

el("radar-tabs")?.addEventListener("radar:section", (event) => switchSection(event.detail.page));


function clearProfile() {
  portfolioCandidate = null;
  selected = ""; profileId++; simulationId++;
  marketRequest?.abort(); resetMarket();
  el("perfil").hidden = true;
  el("simulador").hidden = true; el("detalhes").hidden = true; el("irSimulador").hidden = true;
  clearChart(el("graficoHistorico")); clearChart(el("graficosComplementares")); el("graficosComplementares").hidden = true;
  el("valores").replaceChildren(); message("estadoSim", "");
}

for (const button of document.querySelectorAll("[data-featured]")) {
  button.addEventListener("click", () => openProfile(examples[button.dataset.featured], "estadoDestaques"));
}

function dismissSuggestions() {
  suggestId++;
  clearTimeout(debounce);
  suggestionRequest?.abort();
  suggestions = []; highlighted = -1;
  el("sugestoes").replaceChildren(); el("sugestoes").hidden = true;
  el("nome").setAttribute("aria-expanded", "false");
  el("nome").removeAttribute("aria-activedescendant");
  message("sugestoesEstado", "");
}

function highlightSuggestion(index) {
  if (!suggestions.length) return;
  highlighted = index;
  for (const [i, item] of [...el("sugestoes").children].entries()) item.setAttribute("aria-selected", String(i === index));
  const next = el("sugestao-" + index);
  el("nome").setAttribute("aria-activedescendant", next.id);
  next.scrollIntoView?.({ block: "nearest" });
}

function chooseSuggestion(row) {
  const label = row.ticker_verificado || row.nome;
  if (label) {
    el("nome").value = label;
    el("limparBusca").hidden = false;
    el("busca").dispatchEvent(new Event("radar:search-sync"));
  }
  dismissSuggestions();
  searchId++;
  el("busca").querySelector('[type="submit"]').disabled = false;
  el("lista").replaceChildren();
  el("opcoesResultados").hidden = true;
  el("buscaResultados").hidden = false;
  openProfile(row, "estadoBusca");
}

function queueSuggestions() {
  dismissSuggestions();
  const q = el("nome").value.trim();
  if (q.length < 2) return;
  const id = suggestId;
  debounce = setTimeout(async () => {
    suggestionRequest = new AbortController();
    try {
      const params = new URLSearchParams({ q, limite: "6", somente_ativos: String(onlyActive) });
      if (el("tipo").value) params.set("tipo", el("tipo").value);
      const data = await api("/fundos/sugestoes?" + params, { signal: suggestionRequest.signal });
      if (id !== suggestId || el("nome") !== document.activeElement || q !== el("nome").value.trim()) return;
      suggestions = Array.isArray(data.sugestoes) ? data.sugestoes.slice(0, 6) : [];
      const filter = el("tipo").value;
      if (filter) suggestions = suggestions.filter((row) => new RegExp("\\b" + filter + "\\b", "i").test(row.tipo_cvm || ""));
      if (!suggestions.length) return;
      for (const [i, row] of suggestions.entries()) {
        const li = text(el("sugestoes"), "li", "", "suggestion");
        li.id = "sugestao-" + i; li.setAttribute("role", "option"); li.setAttribute("aria-selected", "false");
        if (row.ticker_verificado) {
          const label = row.tipo_rotulo || (row.tipo_cvm === "FII" ? "Fundo imobiliário" : row.tipo_cvm);
          text(li, "strong", [row.ticker_verificado, label].filter(Boolean).join(" · "), "font-bold");
          text(li, "span", row.nome || "", "mt-1 text-xs text-muted");
        } else {
          text(li, "strong", row.nome || "Fundo", "font-bold");
          text(li, "span", [row.tipo_cvm, row.cnpj, row.situacao].filter(Boolean).join(" · "), "mt-1 text-xs text-muted");
        }
        li.addEventListener("pointerdown", (e) => e.preventDefault());
        li.addEventListener("mousedown", (e) => e.preventDefault());
        li.addEventListener("click", () => chooseSuggestion(row));
      }
      el("sugestoes").hidden = false; el("nome").setAttribute("aria-expanded", "true");
      message("sugestoesEstado", suggestions.length + " sugestões. Use as setas para navegar.");
    } catch (err) {
      if (id === suggestId && err.name !== "AbortError") message("sugestoesEstado", "Sugestões indisponíveis. Você ainda pode buscar pelo botão.");
    }
  }, 200);
}

el("nome").addEventListener("input", () => {
  el("limparBusca").hidden = !el("nome").value.length;
  queueSuggestions();
});
el("limparBusca").addEventListener("click", () => {
  el("nome").value = "";
  el("nome").dispatchEvent(new Event("input", {bubbles:true}));
  el("nome").focus();
});
el("nome").addEventListener("focus", queueSuggestions);
el("nome").addEventListener("blur", dismissSuggestions);
function syncChips() {
  for (const chip of document.querySelectorAll("[data-filter]")) chip.setAttribute("aria-pressed", String(chip.dataset.filter === el("tipo").value));
  el("atalhoAtivos").setAttribute("aria-pressed", String(onlyActive));
  el("apenasAtivos").checked = onlyActive;
}
function applyFundFilters() {
  dismissSuggestions(); syncChips();
  if (el("nome").value.trim().length >= 2) el("busca").requestSubmit();
}
for (const chip of document.querySelectorAll("[data-filter]")) {
  chip.addEventListener("click", () => {
    el("tipo").value = chip.dataset.filter || ""; applyFundFilters();
    if (!el("nome").value.trim()) el("nome").focus();
  });
}
el("tipo").addEventListener("change", applyFundFilters);
el("atalhoAtivos").addEventListener("click", () => { onlyActive = !onlyActive; applyFundFilters(); });
el("apenasAtivos").addEventListener("change", () => { onlyActive = el("apenasAtivos").checked; applyFundFilters(); });
el("ordenarFundos").addEventListener("change", renderFundResults);
el("nome").addEventListener("keydown", (event) => {
  if (event.key === "Escape") { if (!el("sugestoes").hidden) event.preventDefault(); dismissSuggestions(); return; }
  if (!suggestions.length) return;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const next = highlighted < 0 ? (event.key === "ArrowUp" ? suggestions.length - 1 : 0) : (highlighted + (event.key === "ArrowDown" ? 1 : -1) + suggestions.length) % suggestions.length;
    highlightSuggestion(next);
  } else if (event.key === "Enter" && highlighted >= 0) {
    event.preventDefault(); chooseSuggestion(suggestions[highlighted]);
  }
});

const fundSearchForm = el("busca");
fundSearchForm.addEventListener("submit", (event) => {
  if (fundSearchForm.dataset.rhf === "ready") return;
  event.preventDefault();
  const nome = el("nome").value.trim();
  if (nome.length >= 2 && nome.length <= 80) void submitFundSearch(nome);
});
fundSearchForm.addEventListener("radar:search-validated", (event) => {
  void submitFundSearch(event.detail.nome);
});

async function submitFundSearch(nome) {
  const id = ++searchId;
  dismissSuggestions();
  clearProfile(); el("lista").replaceChildren(); el("buscaResultados").hidden = false;
  searchResults = null;
  const query = new URLSearchParams({ nome, limite: "12", somente_ativos: String(onlyActive) });
  if (el("tipo").value) query.set("tipo", el("tipo").value);
  message("estadoBusca", "Consultando o cadastro da CVM…");
  const submit = fundSearchForm.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const data = await api("/fundos/busca?" + query);
    if (id !== searchId) return;
    searchResults = data;
    renderFundResults();
  } catch (err) {
    if (id === searchId) message("estadoBusca", err.message);
  } finally {
    if (id === searchId) submit.disabled = false;
  }
}

function renderFundResults() {
  if (!searchResults) return;
  const data = searchResults;
  const resultados = Array.isArray(data.resultados) ? [...data.resultados] : [];
  if (el("ordenarFundos").value === "nome") resultados.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  el("opcoesResultados").hidden = false;
  el("lista").replaceChildren();
  message("estadoBusca", data.total ? "Mostrando " + resultados.length + " de " + data.total + (data.cache_desatualizado ? " • cadastro em cache" : "") : "Nenhum fundo encontrado. Tente outro nome, ticker ou tipo.");
  for (const row of resultados) {
    const button = text(el("lista"), "button", "", "result-row");
    button.type = "button";
    const item = text(button, "span", "", "min-w-0");
    text(item, "span", [row.ticker_verificado, row.nome].filter(Boolean).join(" • "), "block text-sm font-bold");
    text(item, "span", [row.tipo_cvm, row.cnpj, row.situacao].filter(Boolean).join(" • "), "mt-1 block text-xs text-muted");
    text(button, "span", "Ver fundo", "shrink-0 text-xs font-semibold text-brand");
    button.addEventListener("click", () => openProfile(row));
  }
}

async function openProfile(row, statusId = "estadoBusca") {
  clearProfile();
  const id = profileId;
  message(statusId, "Abrindo o fundo selecionado…");
  const marketTicker = String(row.ticker_verificado || "").toUpperCase();
  if (marketTickers.has(marketTicker)) loadMarket(marketTicker, id);
  try {
    const path = row.ticker_verificado ? "/ativos/" + encodeURIComponent(row.ticker_verificado) : "/fundos/" + encodeURIComponent(row.cnpj) + "/reforma";
    const data = await api(path);
    if (id !== profileId) return;
    const cadastro = (data.registros_cvm || []).find((registro) => registro.registro === "fundo") || data.registros_cvm?.[0] || row;
    selected = row.ticker_verificado || "";
    el("nomeAtivo").textContent = row.ticker_verificado ? row.ticker_verificado + " • " + row.nome : row.nome;
    const info = el("infoAtivo");
    const sources = el("fontesAtivo");
    info.replaceChildren(); sources.replaceChildren();
    text(info, "p", ["CNPJ " + row.cnpj, cadastro.tipo_cvm, cadastro.situacao].filter(Boolean).join(" • "), "text-sm text-muted");
    if (data.taxas?.administracao) {
      const fee = data.taxas.administracao;
      const para = text(info, "p", "", "rounded-lg border border-line bg-tint p-3 text-sm");
      text(para, "strong", "Administração: " + formatRate(fee.percentual_aa));
      text(para, "span", " • " + fee.referencia + ". É despesa do fundo.", "text-muted");
      text(info, "p", "Taxa de resgate não se aplica à venda em bolsa. Despesas de negociação dependem da operação.", "text-sm text-muted");
      source(sources, "Fonte da gestora: taxa de administração", fee.fonte);
    } else {
      text(info, "p", "Taxas ainda não verificadas nesta POC. Consulte os informes e o regulamento do fundo.", "text-sm text-muted");
    }
    text(info, "p", data.reforma.fundo.resumo, "text-sm leading-relaxed text-muted");
    text(info, "p", data.reforma.prestador.resumo, "text-sm leading-relaxed text-muted");
    source(sources, "Cadastro na CVM", data.cadastro.fonte);
    source(sources, "LC 214: regras de enquadramento do fundo", data.reforma.fundo.fonte);
    if (["KNCR11", "MXRF11", "HGLG11"].includes(marketTicker)) {
      const boletim = text(info, "a", "Newsletter do ativo", "source-link block text-sm");
      boletim.href = "/newsletter/" + marketTicker;
    }
    const officialLabel = row.ticker_verificado || String(row.nome || "").replace(/[^\p{L}\p{N} .()&/+\-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 64);
    portfolioCandidate = officialLabel || null;
    el("adicionarCarteira").hidden = !portfolioCandidate;
    el("adicionarCarteiraMercado").hidden = !portfolioCandidate;
    el("perfil").hidden = false;
    el("simulador").hidden = selected !== "MXRF11";
    el("irSimulador").hidden = selected !== "MXRF11"; el("irSimuladorMercado").hidden = selected !== "MXRF11";
    const destination = marketTickers.has(marketTicker) ? ["mercadoFiiTitulo", "painelMercadoFii"] : ["nomeAtivo", "perfil"];
    const heading = el(destination[0]);
    heading.tabIndex = -1; heading.focus({ preventScroll: true });
    el(destination[1]).scrollIntoView?.({ block: "start" });
    message(statusId, "Fundo selecionado.");
    loadHistory(row.cnpj, id);
  } catch (err) {
    if (id === profileId) message(statusId, err.message);
  }
}

el("sim").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = ++simulationId;
  const submit = event.currentTarget.querySelector('[type="submit"]');
  submit.disabled = true;
  el("valores").replaceChildren(); el("detalhes").hidden = true;
  message("estadoSim", "Calculando a estimativa…");
  const payload = { ticker: selected, valor_bruto_venda: el("venda").value, custo_total_aquisicao: el("custo").value, despesas_venda: el("despesas").value };
  try {
    const data = await api("/simulacoes/venda-fii", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (id !== simulationId) return;
    for (const [key, label] of [["ganho_ou_perda", "Ganho ou perda"], ["ir_bruto_estimado", "IR bruto estimado"], ["recebimento_estimado_apos_despesas_e_ir_bruto", "Recebimento estimado"]]) {
      const cell = text(el("valores"), "div", label, "metric text-sm font-semibold text-muted");
      text(cell, "strong", formatBRL(data.valores_brl[key]));
    }
    el("detalhes").hidden = false;
    message("estadoSim", "Resultado da venda isolada estimada");
  } catch (err) {
    if (id === simulationId) message("estadoSim", err.message);
  } finally {
    submit.disabled = false;
  }
});

function fold(label) {
  return String(label || "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR").trim();
}

function bondType(bond) {
  return String(bond.tipo || bond.titulo || "").trim();
}

function resetOptions(id, options, all) {
  const field = el(id), current = field.value;
  field.replaceChildren();
  text(field, "option", all).value = "";
  for (const v of options) text(field, "option", v).value = v;
  if (options.includes(current)) field.value = current;
}

function renderTreasury() {
  if (!treasuryData) return;
  const { bonds, data } = treasuryData;
  const q = fold(el("buscaTesouro").value), tipo = el("tipoTesouro").value, ano = el("anoTesouro").value;
  const filtered = bonds.filter((b) => (!q || fold(b.titulo).includes(q)) && (!tipo || bondType(b) === tipo) && (!ano || String(b.vencimento).slice(0, 4) === ano));
  const table = el("linhasTesouro");
  table.replaceChildren();
  message("estadoTesouro", "Data-base: " + date(data.data_base) + " • " + filtered.length + " de " + bonds.length + " título(s)" + (data.cache_desatualizado ? " • últimos dados em cache" : "") + (!filtered.length ? ". Nenhum título corresponde aos filtros." : ""));
  for (const bond of filtered) {
    const row = text(table, "tr", "", "border-b border-line");
    text(row, "th", bond.titulo, "p-3 font-semibold").scope = "row";
    text(row, "td", date(bond.vencimento), "p-3 text-muted");
    text(row, "td", formatRate(bond.taxa_compra_aa), "p-3 text-right tabular-nums");
    text(row, "td", formatBRL(bond.preco_compra_brl), "p-3 text-right tabular-nums");
  }
  el("tabelaArea").hidden = !filtered.length;
}

async function loadTreasury() {
  const id = ++treasuryId;
  treasuryRequested = true; treasuryData = null;
  el("atualizarTesouro").disabled = true;
  el("tabelaArea").hidden = true; el("filtrosTesouro").hidden = true; el("linhasTesouro").replaceChildren();
  message("estadoTesouro", "Consultando os títulos publicados pelo Tesouro Nacional…");
  try {
    const data = await api("/tesouro/titulos");
    if (id !== treasuryId) return;
    const bonds = Array.isArray(data.titulos) ? data.titulos : [];
    if (!bonds.length) { message("estadoTesouro", "Nenhum título disponível no último arquivo publicado."); return; }
    treasuryData = { data, bonds };
    resetOptions("tipoTesouro", [...new Set(bonds.map(bondType).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), "Todos");
    resetOptions("anoTesouro", [...new Set(bonds.map((b) => String(b.vencimento).slice(0, 4)).filter((v) => /^\d{4}$/.test(v)))].sort(), "Todos os anos");
    el("filtrosTesouro").hidden = false;
    renderTreasury();
  } catch (err) {
    if (id === treasuryId) message("estadoTesouro", err.message + " Use “Consultar novamente” para tentar outra vez.");
  } finally {
    if (id === treasuryId) el("atualizarTesouro").disabled = false;
  }
}
el("atualizarTesouro").addEventListener("click", loadTreasury);
el("buscaTesouro").addEventListener("input", renderTreasury);
el("tipoTesouro").addEventListener("change", renderTreasury);
el("anoTesouro").addEventListener("change", renderTreasury);

el("simTesouro").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = ++projecaoId;
  const submit = event.currentTarget.querySelector('[type="submit"]');
  const payload = { aporte_inicial: el("aporteInicial").value, reforco_mensal: el("reforcoMensal").value, meses: Number(el("mesesTesouro").value), taxa_aa: el("taxaTesouro").value };
  el("metricasProjecao").replaceChildren(); el("linhasProjecao").replaceChildren(); el("caminhoProjecao").hidden = true;
  clearChart(el("graficoProjecao")); el("graficoProjecao").hidden = true;
  if (!payload.taxa_aa || !Number.isInteger(payload.meses) || (!Number(payload.aporte_inicial) && !Number(payload.reforco_mensal))) {
    message("estadoProjecao", "Informe uma taxa e pelo menos um aporte positivo."); return;
  }
  submit.disabled = true;
  message("estadoProjecao", "Calculando a projeção hipotética…");
  try {
    const data = await api("/tesouro/simulacao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    if (id !== projecaoId) return;
    for (const [key, label] of [["montante_bruto", "Montante bruto"], ["aportes_totais", "Total aportado"], ["ganho_bruto", "Ganho ou perda bruta"]]) {
      const cell = text(el("metricasProjecao"), "div", label, "metric text-sm font-semibold text-muted");
      text(cell, "strong", formatBRL(data[key]));
    }
    const path = Array.isArray(data.percurso) ? data.percurso.slice(0, 361) : [];
    for (const row of path) {
      const line = text(el("linhasProjecao"), "tr", "", "border-b border-line");
      text(line, "th", String(row.mes), "p-2.5 font-semibold").scope = "row";
      text(line, "td", formatBRL(row.saldo), "p-2.5 text-right tabular-nums");
    }
    el("caminhoProjecao").hidden = !path.length;
    if (path.length) drawProjection(path, payload);
    message("estadoProjecao", data.aviso || "Projeção bruta e hipotética. Não considera custos, tributos ou preço de mercado.");
  } catch (err) {
    if (id === projecaoId) message("estadoProjecao", err.message);
  } finally {
    if (id === projecaoId) submit.disabled = false;
  }
});

async function loadPublications() {
  publicationsRequested = true;
  message("estadoPublicacoes", "Carregando as publicações verificadas…");
  const list = el("publicacoes");
  try {
    const data = await api("/fontes/publicacoes");
    const items = Array.isArray(data.publicacoes) ? data.publicacoes.slice(0, 12) : [];
    if (!items.length) { message("estadoPublicacoes", "Nenhuma publicação disponível."); return; }
    message("estadoPublicacoes", data.consulta_ao_vivo ? "Metadados dos catálogos oficiais." : "Captura verificada das fontes, não consultada ao vivo nesta visita.");
    for (const row of items) {
      const li = text(list, "li", "", "py-3");
      let url;
      try { url = new URL(row.url); } catch { /* Keep the public title without a link. */ }
      const valid = url && url.protocol === "https:" && hosts.has(url.hostname);
      const title = text(li, valid ? "a" : "strong", row.titulo || row.fonte || "Catálogo público", valid ? "source-link text-sm" : "text-sm");
      if (valid) title.href = url.href;
      const imported = row.coletado_em ? "Capturado em " + date(String(row.coletado_em).slice(0, 10)) : "";
      const changed = row.atualizado_em ? "Atualizado na origem em " + date(String(row.atualizado_em).slice(0, 10)) : "";
      text(li, "p", [row.fonte, changed, imported, row.licenca].filter(Boolean).join(" • "), "mt-1 text-xs text-muted");
    }
  } catch {
    message("estadoPublicacoes", "Metadados indisponíveis nesta consulta. Os links oficiais continuam acima.");
  }
}

el("buscaGestor")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = ++managerId;
  const submit = event.currentTarget.querySelector('[type="submit"]');
  submit.disabled = true;
  el("gestores").replaceChildren();
  message("estadoGestor", "Consultando o cadastro de administradores da CVM…");
  try {
    const query = new URLSearchParams({ nome: el("nomeGestor").value.trim(), limite: "10" });
    const data = await api("/carteiras/administradores?" + query);
    if (id !== managerId) return;
    const results = data.resultados || [];
    message("estadoGestor", results.length ? results.length + " registro(s) nesta consulta." : "Nenhum administrador encontrado com esse nome.");
    for (const row of results) {
      const li = text(el("gestores"), "li", "", "py-2");
      text(li, "strong", row.nome, "block text-sm");
      text(li, "span", [row.cnpj && "CNPJ " + row.cnpj, row.categoria, row.situacao].filter(Boolean).join(" • "), "text-xs text-muted");
    }
  } catch (err) {
    if (id === managerId) message("estadoGestor", err.message);
  } finally {
    if (id === managerId) submit.disabled = false;
  }
});

function chartNumber(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  if (typeof raw === "string" && !/^[+-]?\d+(?:[.,]\d+)?$/.test(raw)) return null;
  const n = Number(String(raw).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function svgElement(parent, tag, attributes) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, value] of Object.entries(attributes)) e.setAttribute(k, String(value));
  parent.append(e);
  return e;
}

function drawHistory(series, metricLabel, format, formatDate = date, holder = el("graficoHistorico"), formatAxis = format) {
  const i = holder.id || "fund-nav";
  const view = svgElement(holder, "svg", { viewBox: "0 0 600 214", role: "img", "aria-labelledby": i+"-title "+i+"-description", class: "block w-full" });
  svgElement(view, "title", { id: i+"-title" }).textContent = "Histórico: " + metricLabel;
  const first = series[0], last = series.at(-1);
  svgElement(view, "desc", { id: i+"-description" }).textContent = series.length + " observações, de " + formatDate(first.data) + " a " + formatDate(last.data) + ". Primeiro valor: " + format(first.valor) + ". Último: " + format(last.valor) + ".";
  const values = series.map((entry) => entry.valor);
  const rawLow = Math.min(...values), rawHigh = Math.max(...values);
  const padding = Math.max((rawHigh - rawLow) * 0.12, Math.abs(rawHigh) * 0.01, 0.001);
  const min = rawLow >= 0 ? Math.max(0, rawLow - padding) : rawLow - padding, max = rawHigh + padding;
  const left = 102, right = 578, top = 14, bottom = 175;
  const point = (entry) => [
    last.timestamp === first.timestamp ? (left + right) / 2 : left + (entry.timestamp - first.timestamp) / (last.timestamp - first.timestamp) * (right - left),
    bottom - (entry.valor - min) / (max - min) * (bottom - top),
  ];
  for (let i = 0; i < 4; i++) {
    const y = top + i * (bottom - top) / 3;
    svgElement(view, "line", { x1: left, y1: y, x2: right, y2: y, class: "chart-grid" });
    svgElement(view, "text", { x: left - 10, y: y + 4, "text-anchor": "end", class: "chart-label" }).textContent = formatAxis(max - i * (max - min) / 3);
  }
  const pts = series.map(point);
  if (series.length > 1) {
    const line = pts.map(([x, y]) => x.toFixed(1) + "," + y.toFixed(1)).join(" ");
    svgElement(view, "polygon", { points: pts[0][0] + "," + bottom + " " + line + " " + pts.at(-1)[0] + "," + bottom, class: "chart-fill" });
    svgElement(view, "polyline", { points: line, class: "chart-line" });
  }
  svgElement(view, "circle", { cx: pts.at(-1)[0], cy: pts.at(-1)[1], r: 5, class: "chart-point" });
  if (series.length > 1) {
    svgElement(view, "text", { x: left, y: 201, class: "chart-label" }).textContent = formatDate(first.data);
    svgElement(view, "text", { x: right, y: 201, "text-anchor": "end", class: "chart-label" }).textContent = formatDate(last.data);
  } else {
    svgElement(view, "text", { x: (left + right) / 2, y: 201, "text-anchor": "middle", class: "chart-label" }).textContent = formatDate(last.data);
  }
  holder.hidden = false;
  return view;
}

async function loadHistory(cnpj, id) {
  const graph = el("graficoHistorico"), context = el("resumoHistorico"), sources = el("fontesHistorico");
  graph.hidden = true; clearChart(graph); context.replaceChildren(); sources.replaceChildren();
  const complementary = el("graficosComplementares"); clearChart(complementary); complementary.hidden = true;
  message("historicoTipo", "Dados divulgados à CVM. Não é cotação negociada em bolsa.");
  message("estadoHistorico", "Carregando o histórico público…");
  try {
    const data = await api("/fundos/" + encodeURIComponent(cnpj) + "/historico");
    if (id !== profileId) return;
    const raw = Array.isArray(data.serie) ? data.serie.slice(-400) : [];
    const series = raw.map(({ data, valor }) => ({ data, timestamp: Date.parse(data), valor: chartNumber(valor) }))
      .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.data) && Number.isFinite(p.timestamp) && p.valor !== null)
      .sort((a, b) => a.timestamp - b.timestamp);
    const labels = { cota_patrimonial: "Valor patrimonial por cota", valor_patrimonial_cota: "Valor patrimonial por cota", patrimonio_liquido: "Patrimônio líquido", valor_cota: "Valor por cota divulgado" };
    const metric = labels[data.metrica] || data.metrica || "Valor patrimonial informado";
    const monetary = /brl|reais|r\$/i.test(data.unidade || "") || /patrimonial|patrimônio/i.test(metric);
    const format = (v) => monetary ? formatBRL(v) : perc.format(v);
    const formatDate = /mensal/i.test(data.frequencia || "") ? (v) => {const m=/^(\d{4})-(\d{2})-\d{2}$/.exec(v);return m ? m[2]+"/"+m[1] : "Não informada";} : date;
    message("historicoTipo", metric + " • " + (data.frequencia || "frequência conforme a fonte") + ". Não é cotação de bolsa.");
    const href = typeof data.fonte === "string" ? data.fonte : data.fonte?.url;
    if (href) source(sources, "Ver a fonte do histórico", href);
    if (!series.length) {
      message("estadoHistorico", data.mensagem || "Nenhum dado histórico disponível para este registro nas bases consultadas.");
    } else {
      const last = series.at(-1);
      message("estadoHistorico", "Última referência: " + formatDate(last.data) + " • " + format(last.valor));
      const fallback = drawHistory(series, metric, format, formatDate);
      enhanceChart(graph, fallback, {type:"line", title:metric, categories:series.map((p)=>formatDate(p.data)), series:[{name:metric,data:series.map((p)=>p.valor)}], format: monetary ? "brl" : "number"});
      renderComplements(complementary, data, formatDate);
      const stats = data.ultimo_informe || {};
      const patrimonio = chartNumber(stats.patrimonio_liquido);
      const cotistas = chartNumber(stats.cotistas);
      const markers = [];
      if (patrimonio !== null) markers.push("PL do fundo: " + formatBRL(patrimonio));
      if (cotistas !== null) markers.push(perc.format(cotistas) + " cotistas");
      if (markers.length) text(context, "p", markers.join(" • "), "mt-1 font-semibold");
      const details = text(context, "details", "", "mt-2");
      text(details, "summary", "Ver valores recentes", "cursor-pointer font-semibold text-brand");
      const list = text(details, "ul", "", "mt-2 space-y-1");
      for (const point of series.slice(-6).reverse()) text(list, "li", formatDate(point.data) + " • " + format(point.valor));
      if (series.length === 1) text(context, "p", "Apenas uma observação disponível; não é possível comparar variação.", "mt-1");
    }
    if (data.aviso) text(context, "p", data.aviso, "mt-1");
    if (data.modo === "snapshot_cvm" || data.cache_desatualizado) text(context, "p", "Exibindo o último histórico salvo, não uma consulta atualizada.", "mt-1");
  } catch (err) {
    if (id === profileId) message("estadoHistorico", "Histórico indisponível nesta consulta. O cadastro do fundo continua acima.");
  }
}

el("executarCalc").addEventListener("click", async () => {
  const button = el("executarCalc");
  button.disabled = true;
  el("resultadoCalc").hidden = true; el("entradaCalc").hidden = true; el("numerosCalc").replaceChildren();
  message("estadoCalculadora", "Carregando o exemplo do regime regular…");
  try {
    const data = await api("/rtc/regime-geral/demo", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (data.entrada) {
      el("payloadCalc").textContent = JSON.stringify(data.entrada, null, 2);
      el("entradaCalc").hidden = false;
    }
    if (!data.resultado) {
      message("estadoCalculadora", data.aviso || "A calculadora oficial não retornou o resultado nesta consulta.");
      return;
    }
    const version = data.versao_motor ? " • versão " + data.versao_motor : "";
    const mode = { motor_online: data.origem_motor === "instancia_configurada" ? "Calculado pelo motor da Receita hospedado no fork" : "Calculado no motor oficial", cache_motor_online: "Resposta oficial online em cache", snapshot_motor_oficial: "Resultado previamente executado no motor oficial" };
    message("estadoCalculadora", (mode[data.modo] || "Exemplo oficial") + version + (data.aviso ? ". " + data.aviso : ""));
    const summaries = [["base_calculo", "Base de cálculo"], ["ibs", "IBS"], ["cbs", "CBS"], ["imposto_seletivo", "Imposto Seletivo"]];
    const resumo = data.resumo || {};
    for (const [key, label] of summaries) {
      const value = chartNumber(resumo[key] ?? resumo[key + "_brl"]);
      if (value !== null) {
        const metric = text(el("numerosCalc"), "div", label, "metric text-xs font-semibold text-muted");
        text(metric, "strong", formatBRL(value));
      }
    }
    el("jsonCalc").textContent = JSON.stringify(data.resultado, null, 2);
    el("resultadoCalc").hidden = false; el("detalheCalc").open = !el("numerosCalc").children.length;
  } catch (err) {
    message("estadoCalculadora", err.message);
  } finally {
    button.disabled = false;
  }
});

function clearChart(holder) {
  for (const mount of holder.querySelectorAll(".chart-enhancement")) {
    try { window.RadarVisuals?.destroyChart?.(mount); } catch { /* Optional visual layer. */ }
  }
  holder.replaceChildren();
}

async function enhanceChart(holder, fallback, config) {
  const bridge = window.RadarVisuals;
  if (!bridge?.renderChart) return;
  const mount = text(holder, "div", "", "chart-enhancement is-preparing");
  mount.setAttribute("aria-hidden", "true");
  const run = async () => {
    if (!mount.isConnected || mount.closest("[hidden]")) return false;
    try { return Boolean(await bridge.renderChart(mount, config)); }
    catch { return false; }
  };
  const success = await run();
  if (!mount.isConnected) {
    try { bridge.destroyChart?.(mount); } catch { /* Ignore late visual completion. */ }
    return;
  }
  if (success && mount.childElementCount) {
    mount.classList.remove("is-preparing");
    mount.removeAttribute("aria-hidden");
    fallback.setAttribute('hidden', '');
  } else {
    try { bridge.destroyChart?.(mount); } catch { /* Show local SVG. */ }
    mount.remove();
  }
}

function datedSeries(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(-400).map((row) => ({ data:row.data, timestamp:Date.parse(row.data), valor:chartNumber(row.valor) }))
    .filter((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.data) && Number.isFinite(p.timestamp) && p.valor !== null)
    .sort((a,b) => a.timestamp - b.timestamp);
}

function renderComplements(holder, data, formatDate) {
  const fields = [
    { id:"graficoPatrimonio", title:"Patrimônio líquido mensal", values:data.serie_patrimonio, format:formatBRL, axis:(v)=>compactCurrency.format(v), units:"brl" },
    { id:"graficoCotistas", title:"Número de cotistas", values:data.serie_cotistas, format:(v)=>perc.format(v), axis:(v)=>compactNumber.format(v), units:"number" },
  ];
  for (const field of fields) {
    const series = datedSeries(field.values);
    if (!series.length) continue;
    holder.hidden = false;
    const card = text(holder, "figure", "", "min-w-0 rounded-xl border border-line bg-paper p-4");
    text(card, "figcaption", field.title, "text-base font-bold tracking-tight");
    const last = series.at(-1);
    text(card, "p", "Última referência: " + formatDate(last.data) + " • " + field.format(last.valor), "mt-1 text-xs text-muted");
    const chart = text(card, "div", "", "chart-shell mt-2");
    chart.id = field.id;
    const svg = drawHistory(series, field.title, field.format, formatDate, chart, field.axis);
    enhanceChart(chart, svg, {type:"line", title:field.title, categories:series.map((p)=>formatDate(p.data)), series:[{name:field.title,data:series.map((p)=>p.valor)}], format:field.units});
  }
}

function drawProjection(raw, payload) {
  const holder = el("graficoProjecao");
  const contribution = Math.round(Number(payload.reforco_mensal) * 100);
  const initial = Math.round(Number(payload.aporte_inicial) * 100);
  const points = raw.map((row) => ({month:Number(row.mes), balance:chartNumber(row.saldo)}))
    .filter((v) => Number.isInteger(v.month) && v.month >= 0 && v.month <= 360 && v.balance !== null)
    .sort((a,b) => a.month - b.month)
    .map((v) => ({ ...v, contributed:(initial + contribution * v.month) / 100 }));
  if (!points.length) return;
  holder.hidden = false;
  text(holder, "figcaption", "Como o saldo evolui com os aportes", "text-base font-bold tracking-tight");
  text(holder, "p", "Valores brutos em reais • projeção hipotética, sem custos ou tributos.", "mt-1 text-xs text-muted");
  const chart = text(holder, "div", "", "chart-shell mt-2");
  const last = points.at(-1), first = points[0];
  const svg = svgElement(chart, "svg", {viewBox:"0 0 600 234", role:"img", "aria-labelledby":"projecao-chart-title projecao-chart-desc",class:"block w-full"});
  svgElement(svg,"title",{id:"projecao-chart-title"}).textContent = "Saldo projetado e total aportado por mês";
  svgElement(svg,"desc",{id:"projecao-chart-desc"}).textContent = "No mês " + last.month + ", saldo bruto " + formatBRL(last.balance) + " e total aportado " + formatBRL(last.contributed) + ".";
  const x1=104,x2=578,y1=16,y2=193, maxValue=Math.max(1,...points.flatMap((p)=>[p.balance,p.contributed]))*1.06;
  const xy = (point, key) => [
    first.month === last.month ? (x1+x2)/2 : x1+(point.month-first.month)/(last.month-first.month)*(x2-x1),
    y2-(point[key]/maxValue)*(y2-y1),
  ];
  for (let i=0; i<4; i++) {
    const y=y1+i*(y2-y1)/3;
    svgElement(svg,"line",{x1,y1:y,x2,y2:y,class:"chart-grid"});
    svgElement(svg,"text",{x:x1-8,y:y+4,"text-anchor":"end",class:"chart-label"}).textContent=compactCurrency.format(maxValue*(1-i/3));
  }
  for (const [key, cls] of [["balance","chart-balance"],["contributed","chart-contributions"]]) {
    const coordinates=points.map((p)=>xy(p,key));
    if (coordinates.length > 1) svgElement(svg,"polyline",{points:coordinates.map(([x,y])=>x.toFixed(1)+","+y.toFixed(1)).join(" "),class:"chart-line "+cls});
    const point=coordinates.at(-1);
    svgElement(svg,"circle",{cx:point[0],cy:point[1],r:4,class:"chart-point "+cls});
  }
  svgElement(svg,"text",{x:x1,y:221,class:"chart-label"}).textContent="Mês "+first.month;
  svgElement(svg,"text",{x:x2,y:221,"text-anchor":"end",class:"chart-label"}).textContent="Mês "+last.month;
  const legend=text(holder,"div","","chart-legend mt-2");
  text(legend,"span","Linha contínua: saldo bruto projetado");
  text(legend,"span","Linha tracejada: total acumulado de aportes");
  enhanceChart(chart,svg,{type:"line",title:"Saldo e aportes por mês",categories:points.map((p)=>"Mês "+p.month),series:[{name:"Saldo bruto projetado",data:points.map((p)=>p.balance)},{name:"Aportes acumulados",data:points.map((p)=>p.contributed),dashStyle:"Dash"}],format:"brl"});
}

function resetMarket() {
  el("painelMercadoFii").hidden = true; el("irSimuladorMercado").hidden = true; el("adicionarCarteiraMercado").hidden = true;
  el("metricasMercadoFii").hidden = true;
  el("metricasMercadoFii").replaceChildren();
  el("figFechamentosFii").hidden = true;
  el("graficoFechamentosFii").hidden = true;
  clearChart(el("graficoFechamentosFii"));
  el("listaFechamentosFii").hidden = true;
  el("listaFechamentosFii").open = false;
  el("linhasFechamentosFii").replaceChildren();
  for (const id of ["legendaFechamentosFii", "avisoMercadoFii", "estadoMercadoFii"]) message(id, "");
}

function marketDate(value, missing = "Horário da cotação não informado") {
  if (typeof value !== "string") return missing;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return date(value) + " · horário não informado";
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return "Fuso do horário da cotação não informado";
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? missing : marketTime.format(instant) + " · horário de Brasília";
}

function marketReference(value) {
  if (typeof value !== "string") return null;
  const day = /^(\d{4}-\d{2}-\d{2})(?:T|$)/.exec(value);
  if (day && Number.isFinite(Date.parse(day[1]))) return date(day[1]);
  const month = /^(\d{4})-(\d{2})$/.exec(value);
  return month ? month[2] + "/" + month[1] : null;
}

function positive(raw, allowZero = true) {
  const n = chartNumber(raw);
  return n != null && (allowZero ? n >= 0 : n > 0) ? n : null;
}

async function loadMarket(ticker, id) {
  const panel = el("painelMercadoFii");
  panel.hidden = false;
  message("mercadoFiiTitulo", "Mercado • " + ticker);
  message("estadoMercadoFii", "Carregando dados de mercado…");
  marketRequest = new AbortController();
  try {
    const data = await api("/mercado/fiis/" + encodeURIComponent(ticker), {signal:marketRequest.signal});
    if (id !== profileId) return;
    if (data.ticker !== ticker) throw Error("Dados de outro ativo.");
    renderMarket(data);
  } catch (error) {
    if (id !== profileId || error.name === "AbortError") return;
    renderMarket({quote:null, indicators:null, historical:[]}, true);
  }
}

function renderMarket(data, connectionFailed = false) {
  const quote = data.quote || {};
  const indicators = data.indicators || {};
  const price = positive(quote.preco_brl, false);
  const pvp = positive(indicators.p_vp);
  const dy = positive(indicators.dividend_yield_12m_pct);
  const pl = positive(indicators.patrimonio_liquido_brl);
  const ref = marketReference(indicators.data_referencia);
  const delay = data.atraso;
  const arrival = typeof delay === "string" && delay.trim() && /\s/.test(delay.trim()) ? delay.trim() :
    "Atraso da cotação não informado; não trate como tempo real.";
  const metrics = el("metricasMercadoFii");
  metrics.hidden = false;
  metrics.replaceChildren();
  const close = positive(data.ultimo_fechamento?.fechamento_brl, false);
  const closeDate = marketReference(data.ultimo_fechamento?.data);
  const priceCard = price !== null
    ? ["Cotação", formatBRL(price), marketDate(quote.data_hora_provedor) + ". " + arrival]
    : close !== null && closeDate
      ? ["Último fechamento", formatBRL(close), "Pregão: " + closeDate + ". Cotação intradiária e horário: indisponíveis."]
      : ["Cotação", null, "Cotação e horário indisponíveis nesta consulta."];
  const items = [
    priceCard,
    ["P/VP", pvp === null ? null : perc.format(pvp) + "×", "Preço / valor patrimonial por cota."],
    ["Dividend yield · 12 meses", dy === null ? null : perc.format(dy) + "%", "Percentual informado pela fonte, não é previsão."],
    ["Patrimônio líquido", pl === null ? null : formatBRL(pl), "Valor contábil do fundo informado pela fonte."],
  ];
  for (const [index, [label, value, note]] of items.entries()) {
    const card = text(metrics, "div", "", "fii-market-metric");
    text(card, "span", label, "text-sm font-semibold text-muted");
    text(card, "strong", value ?? "Indisponível");
    text(card, "p", note + (index !== 0 && value !== null ? (ref ? " Referência: " + ref + "." : " Referência não informada.") : ""));
  }
  const raw = Array.isArray(data.historical) ? data.historical.slice(-400) : [];
  const series = datedSeries(raw.map((d) => ({data:d.data,valor:positive(d.fechamento_brl,false)})));
  el("figFechamentosFii").hidden = false;
  if (!series.length) {
    message("legendaFechamentosFii", "Nenhum fechamento diário disponível nesta consulta.");
  } else {
    const first = series[0], last = series.at(-1);
    message("legendaFechamentosFii", "Fechamentos publicados por brapi.dev, de " + date(first.data) + " a " + date(last.data) + " · frequência diária.");
    const chart = el("graficoFechamentosFii");
    const fallback = drawHistory(series, "Fechamento diário de mercado (R$)", formatBRL, date, chart);
    enhanceChart(chart, fallback, {type:"line",title:"Fechamentos diários de mercado",categories:series.map((row)=>date(row.data)),series:[{name:"Fechamento de mercado",data:series.map((row)=>row.valor)}],format:"brl"});
    el("listaFechamentosFii").hidden = false;
    for (const row of series.slice(-6).reverse()) text(el("linhasFechamentosFii"), "li", date(row.data) + " · " + formatBRL(row.valor));
  }
  const partial = [price,pvp,dy,pl].some((v)=>v===null) || !series.length;
  const parts = data.fontes || {};
  const cached = Object.values(parts).some((part) => part?.cache_desatualizado);
  const checked = typeof data.atualizado_em === "string" ? marketDate(data.atualizado_em, "") : "";
  message("estadoMercadoFii", connectionFailed ? "Não foi possível consultar o mercado. Cadastro, histórico CVM e simulação continuam separados." : partial ? "Alguns dados de mercado não estão disponíveis neste momento." : "Dados de mercado recebidos.");
  const notes = [data.aviso || "Dados informativos de brapi.dev. Fechamentos não são o valor patrimonial por cota mensal da CVM."];
  if (checked) notes.push("Consulta à fonte: " + checked + " (não é o horário do pregão).");
  if (cached) notes.push("Parte dos dados veio de um cache anterior.");
  message("avisoMercadoFii", notes.join(" "));
}

let portfolioCandidate = null, portfolioId = 0;
const carteiraForm = el("formCarteira");
const carteiraAssets = el("ativosCarteira");
const serviceFields = el("carteiraServico");
const serviceToggle = el("carteiraComServico");
const portfolioSubmit = el("simularCarteira");

function updatePortfolio() {
  let total = 0;
  const months = Number(el("mesesCarteira").value);
  for (const row of carteiraAssets.children) {
    const centavos = (field) => Math.round(Number(field.value || 0) * 100);
    total += centavos(row.querySelector(".portfolio-initial")) + months * centavos(row.querySelector(".portfolio-monthly"));
  }
  el("totalCarteira").textContent = formatBRL(total / 100);
  el("carteiraVazia").hidden = carteiraAssets.children.length > 0;
  portfolioSubmit.disabled = !carteiraAssets.children.length;
}

function invalidatePortfolio() {
  ++portfolioId;
  el("resultadoCarteira").hidden = true;
  message("estadoCarteira", "");
  updatePortfolio();
}

function syncServiceFields() {
  const enabled = serviceToggle.checked;
  serviceFields.hidden = !enabled;
  for (const field of serviceFields.querySelectorAll("input,select")) {
    field.disabled = !enabled;
    field.required = enabled;
  }
  for (const label of carteiraAssets.querySelectorAll(".portfolio-service")) {
    label.hidden = !enabled;
    label.querySelector("input").disabled = !enabled;
  }
}

function addPortfolioAsset(name, {focus = true} = {}) {
  if (!/^[\p{L}\p{N} .()&/+\-]{1,64}$/u.test(name)) {
    message("estadoCarteira", "Informe um identificador público de até 64 caracteres, sem dados pessoais.");
    return;
  }
  const existing = [...carteiraAssets.children].find((row) => row.dataset.name.toLocaleUpperCase("pt-BR") === name.toLocaleUpperCase("pt-BR"));
  if (existing) {
    existing.querySelector("input").focus();
    message("estadoCarteira", "Esse ativo já está na carteira.");
    return;
  }
  if (carteiraAssets.children.length >= 8) {
    message("estadoCarteira", "A POC aceita até oito ativos.");
    return;
  }
  const row = text(carteiraAssets, "div", "", "portfolio-row");
  row.dataset.name = name;
  text(row, "strong", name, "break-words");
  function money(label, key, value, className = "") {
    const fieldLabel = text(row, "label", label + " (R$)", className);
    const field = text(fieldLabel, "input", "", key);
    field.type = "number"; field.min = "0"; field.max = "50000000"; field.step = "0.01"; field.value = value;
    field.setAttribute("aria-label", label + " de " + name + " em reais");
    return field;
  }
  const initial = money("Aporte inicial", "portfolio-initial", "0");
  money("Reforço mensal", "portfolio-monthly", "0");
  money("Base do serviço", "portfolio-base", "", "portfolio-service");
  const remove = text(row, "button", "Remover", "secondary");
  remove.type = "button"; remove.setAttribute("aria-label", "Remover " + name);
  remove.addEventListener("click", () => { row.remove(); invalidatePortfolio(); el("nomeManualCarteira").focus(); });
  syncServiceFields(); invalidatePortfolio();
  if (focus) {
    initial.focus();
    message("estadoCarteira", name + " foi adicionado. Informe o valor do aporte inicial ou mensal.");
  }
  return row;
}

function addSelectedPortfolioAsset() {
  if (!portfolioCandidate) return;
  switchSection("carteira");
  addPortfolioAsset(portfolioCandidate);
  el("painelCarteira").scrollIntoView?.({ block: "start" });
}
el("adicionarCarteira").addEventListener("click", addSelectedPortfolioAsset);
el("adicionarCarteiraMercado").addEventListener("click", addSelectedPortfolioAsset);

el("abrirCarteiraTesouro").addEventListener("click", () => {
  switchSection("carteira");
  el("painelCarteira").focus();
});
el("buscarParaCarteira").addEventListener("click", () => {
  switchSection("fundos");
  el("nome").focus();
  el("busca").scrollIntoView?.({ block: "center" });
});

function addManualPortfolioAsset() {
  const input = el("nomeManualCarteira");
  const name = input.value.trim().replace(/\s+/g, " ");
  if (name) addPortfolioAsset(name);
  else { input.focus(); message("estadoCarteira", "Digite um identificador público."); }
}

el("incluirManualCarteira").addEventListener("click", addManualPortfolioAsset);
el("nomeManualCarteira").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); addManualPortfolioAsset(); }
});
serviceToggle.addEventListener("change", syncServiceFields);
carteiraForm.addEventListener("input", (event) => {
  if (event.target !== el("nomeManualCarteira")) invalidatePortfolio();
});
syncServiceFields();

carteiraForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = ++portfolioId;
  const get = (name) => carteiraForm.elements.namedItem(name);
  const enabled = serviceToggle.checked;
  const payload = {
    meses: Number(el("mesesCarteira").value),
    ativos: [...carteiraAssets.children].map((row) => ({
      nome: row.dataset.name,
      aporte_inicial: row.querySelector(".portfolio-initial").value || "0",
      reforco_mensal: row.querySelector(".portfolio-monthly").value || "0",
      base_servico: enabled && Number(row.querySelector(".portfolio-base").value) > 0 ? row.querySelector(".portfolio-base").value : null,
    })),
    servico: enabled ? {
      regime_regular_confirmado: get("confirmado").checked,
      data: get("data").value, municipio: Number(get("municipio").value), uf: get("uf").value, nbs: get("nbs").value,
      cst: get("cst").value, cclass_trib: get("classe").value, cbs: get("cbs").value,
      ibs_estadual: get("estado").value, ibs_municipal: get("local").value,
    } : null,
  };
  el("resultadoCarteira").hidden = true;
  if (!payload.ativos.some((asset) => Number(asset.aporte_inicial) || Number(asset.reforco_mensal))) {
    message("estadoCarteira", "Informe ao menos um aporte inicial ou mensal."); return;
  }
  if (enabled && !payload.ativos.some((asset) => asset.base_servico !== null)) {
    message("estadoCarteira", "Informe uma base positiva do serviço em ao menos uma linha."); return;
  }
  portfolioSubmit.disabled = true;
  message("estadoCarteira", "Simulando o cenário…");
  try {
    const data = await api("/carteiras/simulacao", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)});
    if (id !== portfolioId) return;
    const taxes = data.tributos || {};
    const statuses = {
      nao_simulado: "Não se aplica sem serviço informado.",
      calculado: "Calculado para o serviço informado, não para os aportes.",
      motor_indisponivel: "Indisponível: o motor não retornou um cálculo.",
      rejeitado_pelo_motor: "Indisponível: o motor rejeitou o cenário informado.",
    };
    const canShow = taxes.status === "calculado";
    const metrics = el("carteiraMetricas");
    const card = (title, value) => text(text(metrics, "div", title, "metric text-sm text-muted"), "strong", value);
    const taxValue = (value) => value == null ? "Indisponível" : formatBRL(value);
    metrics.replaceChildren();
    card("Principal aportado", formatBRL(data.aportes_totais));
    card("CBS sobre o serviço", canShow ? taxValue(taxes.cbs) : enabled ? "Indisponível" : "Não se aplica");
    card("IBS sobre o serviço", canShow ? taxValue(taxes.ibs) : enabled ? "Indisponível" : "Não se aplica");
    const rows = el("carteiraLinhas");
    rows.replaceChildren();
    const list = text(rows, "ul", "", "grid gap-2");
    for (const item of data.linhas || []) {
      const line = text(list, "li", "", "rounded-lg border border-line bg-card p-3 text-sm");
      text(line, "strong", item.nome);
      text(line, "p", "Aportes: " + formatBRL(item.total_aportes), "text-muted");
      if (item.base_servico != null && Number(item.base_servico) > 0) {
        text(line, "p", "Base separada: " + formatBRL(item.base_servico) + " · CBS: " + (canShow ? taxValue(item.cbs) : "Indisponível") + " · IBS: " + (canShow ? taxValue(item.ibs) : "Indisponível"), "text-muted");
      }
    }
    message("carteiraAviso", [statuses[taxes.status], data.aviso].filter(Boolean).join(" "));
    const sources = el("carteiraFonte");
    sources.replaceChildren();
    if (canShow && /^https:\/\//.test(taxes.fonte || "")) {
      try {
        const url = new URL(taxes.fonte);
        if (["github.com", "www.gov.br", "piloto-cbs.tributos.gov.br"].includes(url.hostname)) {
          text(text(sources, "li", ""), "a", "Motor da Receita Federal, executado pelo fork do projeto", "source-link").href = url.href;
        }
      } catch { /* No unverified link. */ }
    }
    if (data.fonte_legal) source(sources, "Lei Complementar nº 214/2025", data.fonte_legal);
    if (canShow && taxes.versao_motor) text(sources, "li", "Versão do motor: " + taxes.versao_motor, "text-muted");
    el("resultadoCarteira").hidden = false;
    message("estadoCarteira", "Simulação concluída.");
  } catch {
    if (id === portfolioId) message("estadoCarteira", "Não foi possível simular. Confira os dados informados e tente novamente.");
  } finally {
    if (id === portfolioId) updatePortfolio();
  }
});

let catalogueOpened = false, catalogueSequence = 0, catalogueTimer, catalogueRequest;
const catalogueInput = el("filtroCatalogoFiis");
const curatedFiis = [
  {nome: "Maxi Renda FII", cnpj: "97521225000125", ticker_verificado: "MXRF11"},
  {nome: "Pátria Log FII", cnpj: "11728688000147", ticker_verificado: "HGLG11"},
];

function renderPortfolioCatalogue(data, limit = 12, restoreFocus = false) {
  const list = el("listaCatalogoFiis");
  list.replaceChildren();
  for (const row of Array.isArray(data.fundos) ? data.fundos : []) {
    const cnpj = String(row.cnpj || "").toUpperCase();
    const ticker = String(row.ticker_verificado || "");
    if (!/^[A-Z0-9]{12}[0-9]{2}$/.test(cnpj)) continue;
    const name = String(row.nome || "Fundo imobiliário");
    const safeName = name.trim();
    const label = /^[A-Z0-9]{4,12}$/.test(ticker) ? ticker :
      /^[\p{L}\p{N} .()&/+\-]{1,64}$/u.test(safeName) ? safeName : "FII " + cnpj;
    const item = text(list, "li", "");
    const button = text(item, "button", "", "portfolio-catalogue-option");
    button.type = "button";
    button.setAttribute("aria-label", "Adicionar " + (ticker ? ticker + ", " : "") + name);
    const identity = text(button, "span", "");
    text(identity, "strong", ticker ? ticker + " · " + name : name, "block break-words");
    text(identity, "span", "CNPJ " + cnpj, "block text-xs text-muted");
    text(button, "span", "+ Adicionar", "whitespace-nowrap text-sm font-bold text-brand");
    button.addEventListener("click", () => addPortfolioAsset(label));
  }
  const note = el("fonteCatalogoFiis");
  note.replaceChildren();
  if (data.status === "catalogo_verificado" || data.status === "carregando") {
    text(note, "span", "Lista inicial verificada. O cadastro completo pode estar temporariamente indisponível.");
  } else if (data.status === "cvm" || data.status === "cvm_desatualizada") {
    const url = document.createElement("a");
    url.href = "https://dados.cvm.gov.br/dataset/fi-cad";
    url.className = "source-link";
    url.textContent = "Cadastro público de FIIs da CVM";
    note.append(url);
  }
  if (data.status === "cvm_desatualizada") note.append(" · cópia em cache");
  const more = el("maisCatalogoFiis");
  more.hidden = !data.tem_mais || limit >= 40;
  if (restoreFocus) (list.querySelectorAll("button")[12] || catalogueInput).focus();
  if (typeof data.coletado_em === "string" && /^\d{4}-\d{2}-\d{2}/.test(data.coletado_em)) {
    note.append(" · coleta: " + data.coletado_em.slice(0, 10).split("-").reverse().join("/"));
  }
  message("estadoCatalogoFiis", list.children.length
    ? (data.tem_mais ? "Lista parcial. Digite para encontrar mais fundos." : "")
    : "Nenhum fundo foi encontrado. Tente outro termo ou adicione manualmente.");
}

function queuePortfolioCatalogue(immediate = false, limit = 12) {
  catalogueOpened = true;
  clearTimeout(catalogueTimer);
  catalogueRequest?.abort();
  const id = ++catalogueSequence;
  const q = catalogueInput.value.trim();
  el("maisCatalogoFiis").hidden = true;
  el("listaCatalogoFiis").replaceChildren();
  el("fonteCatalogoFiis").replaceChildren();
  message("estadoCatalogoFiis", "Consultando o cadastro de FIIs…");
  const load = async () => {
    const controller = new AbortController();
    catalogueRequest = controller;
    const params = new URLSearchParams({limite: String(limit)});
    if (q) params.set("q", q);
    try {
      const data = await api("/fundos/catalogo-fiis?" + params, {signal: controller.signal});
      if (id === catalogueSequence) renderPortfolioCatalogue(data, limit, limit > 12);
    } catch {
      if (id !== catalogueSequence) return;
      const term = q.toLocaleLowerCase("pt-BR");
      const funds = curatedFiis.filter((item) => [item.ticker_verificado, item.nome, item.cnpj].some((value) => value.toLocaleLowerCase("pt-BR").includes(term)));
      renderPortfolioCatalogue({fundos: funds, status: "catalogo_verificado"}, limit, limit > 12);
      message("estadoCatalogoFiis", "Cadastro indisponível agora. Use a lista inicial ou adicione manualmente.");
    }
  };
  if (immediate) void load();
  else catalogueTimer = setTimeout(load, 240);
}

catalogueInput.addEventListener("input", () => queuePortfolioCatalogue());
el("maisCatalogoFiis").addEventListener("click", () => queuePortfolioCatalogue(true, 40));


// Cenários demonstrativos: valores sintéticos e a mesma fixture fiscal do teste do motor RTC.
const casosAssessoria = {
  "primeiros-aportes": {
    titulo: "Cliente 1 · Começar com FIIs",
    meses: "12",
    ativos: [["MXRF11", "1000", "150"], ["HGLG11", "500", "50"]],
  },
  "reforco-mensal": {
    titulo: "Cliente 2 · Reforçar a carteira",
    meses: "24",
    ativos: [["MXRF11", "2500", "300"], ["HGLG11", "3500", "200"]],
  },
  "servico-rtc": {
    titulo: "Cliente 3 · Entender IBS e CBS",
    meses: "12",
    ativos: [["MXRF11", "1000", "100", "1200"], ["HGLG11", "2000", "0", "600"]],
    servico: {
      data: "2027-03-10", municipio: "4314902", uf: "RS", nbs: "122011200",
      cst: "200", classe: "200028", cbs: "8.8", estado: "0.05", local: "0.05",
    },
  },
};

function abrirCasosAssessoria() {
  switchSection("carteira");
  el("casos-assessoria").focus();
}

el("irCasosAssessoria").addEventListener("click", (event) => {
  event.preventDefault();
  if (location.hash !== "#casos-assessoria") history.pushState(null, "", "#casos-assessoria");
  abrirCasosAssessoria();
});
window.addEventListener("hashchange", () => {
  if (location.hash === "#casos-assessoria") abrirCasosAssessoria();
});
if (location.hash === "#casos-assessoria") abrirCasosAssessoria();

el("casos-assessoria").querySelectorAll("[data-caso-assessoria]").forEach((button) => {
  button.addEventListener("click", () => {
    const exemplo = casosAssessoria[button.dataset.casoAssessoria];
    if (!exemplo) return;
    const preenchido = carteiraAssets.children.length || serviceToggle.checked ||
      el("nomeManualCarteira").value.trim() || el("mesesCarteira").value !== "12";
    if (preenchido && !window.confirm("Carregar este caso substitui o cenário atual. Continuar?")) return;

    carteiraForm.reset();
    carteiraAssets.replaceChildren();
    el("mesesCarteira").value = exemplo.meses;
    serviceToggle.checked = Boolean(exemplo.servico);
    if (exemplo.servico) {
      for (const [campo, valor] of Object.entries(exemplo.servico)) {
        carteiraForm.elements.namedItem(campo).value = valor;
      }
      // Mesmo no caso fictício, o usuário confirma o recorte antes de simular.
    }
    for (const [nome, inicial, mensal, base = ""] of exemplo.ativos) {
      const row = addPortfolioAsset(nome, {focus: false});
      if (!row) continue;
      row.querySelector(".portfolio-initial").value = inicial;
      row.querySelector(".portfolio-monthly").value = mensal;
      row.querySelector(".portfolio-base").value = base;
    }
    syncServiceFields();
    invalidatePortfolio();
    const status = el("casoAssessoriaEmUso");
    status.hidden = false;
    status.textContent = exemplo.titulo + (exemplo.servico ?
      ". Revise o exemplo de cobrança de curso e confirme o regime regular antes de simular." :
      ". Revise os aportes e clique em Simular cenário.");
    el("carteiraAportesTitulo").focus();
  });
});

// Aceita apenas um recorte público do painel. Não recebe preço, valor ou identificador de cliente.
const selecaoPainel = new URLSearchParams(location.search).get("painel");
if (selecaoPainel !== null && selecaoPainel.length <= 160) {
  const ident = selecaoPainel.split(",").filter((id) => /^(?:[A-Z]{4}[0-9]{1,2}|[A-Z0-9]{12}[0-9]{2})$/.test(id));
  if (ident.length) {
    switchSection("carteira");
    for (const id of [...new Set(ident)].slice(0, 8)) {
      addPortfolioAsset(id.length === 14 ? "FII " + id : id, {focus: false});
    }
    message("estadoCarteira", "Ativos trazidos do Radar. Informe os valores para simular.");
    el("carteiraAportesTitulo").focus();
  }
}
