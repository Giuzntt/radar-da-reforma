"use strict";

const el = (id) => document.getElementById(id);
const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const perc = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const panels = { fundos: "painelFundos", tesouro: "painelTesouro", fontes: "painelFontes", calculadora: "painelCalculadora" };
const hosts = new Set(["fnet.bmfbovespa.com.br", "www.xpasset.com.br", "www.planalto.gov.br", "planalto.gov.br", "dados.cvm.gov.br", "www.tesourotransparente.gov.br"]);
let selected = "", searchId = 0, profileId = 0, simulationId = 0, treasuryId = 0, managerId = 0;
let treasuryRequested = false;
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

for (const tab of document.querySelectorAll("[data-page]")) {
  tab.addEventListener("click", () => {
    const page = tab.dataset.page;
    for (const option of document.querySelectorAll("[data-page]")) {
      option.setAttribute("aria-pressed", String(option === tab));
    }
    for (const [key, id] of Object.entries(panels)) el(id).hidden = key !== page;
    el("busca").hidden = page !== "fundos";
    if (page === "tesouro" && !treasuryRequested) loadTreasury();
  });
}

function clearProfile() {
  selected = ""; profileId++; simulationId++;
  el("perfil").hidden = true;
  el("simulador").hidden = true; el("detalhes").hidden = true;
  el("valores").replaceChildren(); message("estadoSim", "");
}

for (const button of document.querySelectorAll("[data-featured]")) {
  button.addEventListener("click", () => openProfile(examples[button.dataset.featured], "estadoDestaques"));
}

el("busca").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = ++searchId;
  clearProfile(); el("lista").replaceChildren(); el("buscaResultados").hidden = false;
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

async function openProfile(row, statusId = "estadoBusca") {
  clearProfile();
  const id = profileId;
  message(statusId, "Abrindo o fundo selecionado…");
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
      source(sources, "Relatório do fundo: taxa de administração", fee.fonte);
    } else {
      text(info, "p", "Taxas ainda não verificadas nesta POC. Consulte os informes e o regulamento do fundo.", "text-sm text-muted");
    }
    text(info, "p", data.reforma.fundo.resumo, "text-sm leading-relaxed text-muted");
    text(info, "p", data.reforma.prestador.resumo, "text-sm leading-relaxed text-muted");
    source(sources, "Cadastro na CVM", data.cadastro.fonte);
    source(sources, "LC 214: regras de enquadramento do fundo", data.reforma.fundo.fonte);
    el("perfil").hidden = false;
    el("simulador").hidden = selected !== "MXRF11";
    el("nomeAtivo").tabIndex = -1; el("nomeAtivo").focus({ preventScroll: true });
    if (!window.matchMedia("(min-width: 1024px)").matches) el("perfil").scrollIntoView({ block: "start" });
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

function drawHistory(series, metricLabel, format, formatDate = date) {
  const holder = el("graficoHistorico");
  const view = svgElement(holder, "svg", { viewBox: "0 0 600 214", role: "img", "aria-labelledby": "chart-title chart-description", class: "block w-full" });
  svgElement(view, "title", { id: "chart-title" }).textContent = "Histórico: " + metricLabel;
  const first = series[0], last = series.at(-1);
  svgElement(view, "desc", { id: "chart-description" }).textContent = series.length + " observações, de " + formatDate(first.data) + " a " + formatDate(last.data) + ". Primeiro valor: " + format(first.valor) + ". Último: " + format(last.valor) + ".";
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
    svgElement(view, "text", { x: left - 10, y: y + 4, "text-anchor": "end", class: "chart-label" }).textContent = format(max - i * (max - min) / 3);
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
}

async function loadHistory(cnpj, id) {
  const graph = el("graficoHistorico"), context = el("resumoHistorico"), sources = el("fontesHistorico");
  graph.hidden = true; graph.replaceChildren(); context.replaceChildren(); sources.replaceChildren();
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
      drawHistory(series, metric, format, formatDate);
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
    const mode = { motor_online: "Calculado no motor oficial", cache_motor_online: "Resposta oficial online em cache", snapshot_motor_oficial: "Resultado previamente executado no motor oficial" };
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
