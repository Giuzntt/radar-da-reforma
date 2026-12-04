"use strict";

const el = (id) => document.getElementById(id);
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const perc = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const panels = { fundos: "painelFundos", tesouro: "painelTesouro", fontes: "painelFontes" };
const hosts = new Set(["fnet.bmfbovespa.com.br", "www.xpasset.com.br", "www.planalto.gov.br", "planalto.gov.br", "dados.cvm.gov.br", "www.tesourotransparente.gov.br"]);
let selected = "", searchId = 0, profileId = 0, simulationId = 0, treasuryId = 0, managerId = 0;
let treasuryRequested = false;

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

for (const tab of document.querySelectorAll("[data-page]")) {
  tab.addEventListener("click", () => {
    const page = tab.dataset.page;
    for (const option of document.querySelectorAll("[data-page]")) {
      option.setAttribute("aria-pressed", String(option === tab));
    }
    for (const [key, id] of Object.entries(panels)) el(id).hidden = key !== page;
    if (page === "tesouro" && !treasuryRequested) loadTreasury();
  });
}

function clearProfile() {
  selected = ""; profileId++; simulationId++;
  el("perfil").hidden = true; el("guiaFundos").hidden = false;
  el("simulador").hidden = true; el("detalhes").hidden = true;
  el("valores").replaceChildren(); message("estadoSim", "");
}

el("exemploMxrf").addEventListener("click", () => {
  el("nome").value = "MXRF11"; el("tipo").value = "FII"; el("busca").requestSubmit();
});

el("busca").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = ++searchId;
  clearProfile(); el("lista").replaceChildren();
  const query = new URLSearchParams({ nome: el("nome").value.trim(), limite: "12" });
  if (el("tipo").value) query.set("tipo", el("tipo").value);
  message("estadoBusca", "Consultando o cadastro da CVM…");
  const submit = event.currentTarget.querySelector('[type="submit"]');
  submit.disabled = true;
  try {
    const data = await api("/fundos/busca?" + query);
    if (id !== searchId) return;
    const resultados = data.resultados || [];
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
  } catch (err) {
    if (id === searchId) message("estadoBusca", err.message);
  } finally {
    if (id === searchId) submit.disabled = false;
  }
});

async function openProfile(row) {
  clearProfile();
  const id = profileId;
  message("estadoBusca", "Abrindo o fundo selecionado…");
  try {
    const path = row.ticker_verificado ? "/ativos/" + encodeURIComponent(row.ticker_verificado) : "/fundos/" + encodeURIComponent(row.cnpj) + "/reforma";
    const data = await api(path);
    if (id !== profileId) return;
    selected = row.ticker_verificado || "";
    el("nomeAtivo").textContent = row.ticker_verificado ? row.ticker_verificado + " • " + row.nome : row.nome;
    const info = el("infoAtivo");
    const sources = el("fontesAtivo");
    info.replaceChildren(); sources.replaceChildren();
    text(info, "p", "CNPJ " + row.cnpj + " • " + row.tipo_cvm + " • " + row.situacao, "text-sm text-muted");
    if (data.taxas?.administracao) {
      const fee = data.taxas.administracao;
      const para = text(info, "p", "", "rounded-lg border border-line bg-tint p-3 text-sm");
      text(para, "strong", "Administração: " + formatRate(fee.percentual_aa));
      text(para, "span", " • " + fee.referencia + ". É despesa do fundo.", "text-muted");
      text(info, "p", "Taxa de resgate não se aplica à venda em bolsa. Despesas de negociação dependem da operação.", "text-sm text-muted");
      source(sources, "Relatório do fundo: taxa de administração", fee.fonte);
    } else {
      text(info, "p", "Taxas ainda não verificadas nesta POC. Consulte os informes e o regulamento do fundo.", "text-sm text-muted");
    }
    text(info, "p", data.reforma.fundo.resumo, "text-sm leading-relaxed text-muted");
    text(info, "p", data.reforma.prestador.resumo, "text-sm leading-relaxed text-muted");
    source(sources, "Cadastro na CVM", data.cadastro.fonte);
    source(sources, "LC 214: regras de enquadramento do fundo", data.reforma.fundo.fonte);
    el("guiaFundos").hidden = true;
    el("perfil").hidden = false;
    el("simulador").hidden = selected !== "MXRF11";
    el("nomeAtivo").tabIndex = -1; el("nomeAtivo").focus({ preventScroll: true });
    if (!window.matchMedia("(min-width: 1024px)").matches) el("perfil").scrollIntoView({ block: "start" });
    message("estadoBusca", "Fundo selecionado.");
  } catch (err) {
    if (id === profileId) message("estadoBusca", err.message);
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

async function loadTreasury() {
  const id = ++treasuryId;
  treasuryRequested = true;
  el("atualizarTesouro").disabled = true;
  el("tabelaArea").hidden = true; el("linhasTesouro").replaceChildren();
  message("estadoTesouro", "Consultando os títulos publicados pelo Tesouro Nacional…");
  try {
    const data = await api("/tesouro/titulos");
    if (id !== treasuryId) return;
    const bonds = Array.isArray(data.titulos) ? data.titulos : [];
    message("estadoTesouro", bonds.length ? "Data-base: " + date(data.data_base) + " • " + bonds.length + " título(s)" + (data.cache_desatualizado ? " • últimos dados em cache" : "") : "Nenhum título disponível no último arquivo publicado.");
    for (const bond of bonds) {
      const row = text(el("linhasTesouro"), "tr", "", "border-b border-line");
      text(row, "th", bond.titulo, "p-3 font-semibold").scope = "row";
      text(row, "td", date(bond.vencimento), "p-3 text-muted");
      text(row, "td", formatRate(bond.taxa_compra_aa), "p-3 text-right tabular-nums");
      text(row, "td", formatBRL(bond.preco_compra_brl), "p-3 text-right tabular-nums");
    }
    el("tabelaArea").hidden = !bonds.length;
  } catch (err) {
    if (id === treasuryId) message("estadoTesouro", err.message + " Use “Consultar novamente” para tentar outra vez.");
  } finally {
    if (id === treasuryId) el("atualizarTesouro").disabled = false;
  }
}
el("atualizarTesouro").addEventListener("click", loadTreasury);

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
