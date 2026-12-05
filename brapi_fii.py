"""Dados de mercado de dois FIIs para a POC, com cache e proveniência por endpoint."""
import json
import math
import os
from concurrent.futures import ThreadPoolExecutor
from email.utils import parsedate_to_datetime
from datetime import date, datetime, timedelta, timezone
from threading import Lock
from time import monotonic
from itertools import combinations
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from fastapi import APIRouter, HTTPException, Response

router = APIRouter(tags=["Mercado de FIIs"])
BASE = "https://brapi.dev"
DOCUMENTACAO = "https://brapi.dev/docs/fiis"
ACOES = frozenset({"PETR4", "VALE3"})
TICKERS = frozenset({"MXRF11", "HGLG11"})
TIPOS = ("quote", "historical", "indicators")
TTL = {"quote": 900, "historical": 1800, "indicators": 21600}
MAXIMO_STALE = {"quote": 3600, "historical": 86400, "indicators": 86400}
TIMEOUT_SEGUNDOS = 8
LIMITE_BYTES = 512 * 1024
LIMITE_SERIE = 45
AVISO = "Dados da brapi.dev podem estar atrasados ou ausentes. Não são cotações em tempo real, retorno futuro nem recomendação."
_cache = {}
_locks = {(ticker, tipo): Lock() for ticker in TICKERS for tipo in TIPOS}


class _SemRedirecionar(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _url(ticker, tipo):
    if tipo == "stocks_quote":
        operadores = ticker.split(",")
        if not operadores or not set(operadores) <= ACOES:
            raise ValueError("Ação fora do catálogo")
        return f"{BASE}/api/v2/stocks/quote?{urlencode({'symbols': ticker})}"
    if ticker not in TICKERS:
        raise ValueError("Ticker fora do catálogo")
    if tipo == "quote":
        return f"{BASE}/api/v2/stocks/quote?{urlencode({'symbols': ticker})}"
    if tipo == "historical":
        inicio = date.today() - timedelta(days=45)
        return f"{BASE}/api/v2/fii/historical?{urlencode({'symbols': ticker, 'startDate': inicio.isoformat()})}"
    if tipo == "indicators":
        return f"{BASE}/api/v2/fii/indicators?{urlencode({'symbols': ticker})}"
    raise ValueError("Tipo de fonte desconhecido")


def _obter_json(ticker, tipo):
    url = _url(ticker, tipo)
    headers = {"Accept": "application/json", "User-Agent": "RadarDaReforma/1.0 (+https://github.com/Giuzntt/radar-da-reforma)"}
    token = os.getenv("BRAPI_TOKEN", "").strip()
    if token:
        headers["Authorization"] = "Bearer " + token
    request = Request(url, headers=headers)
    with build_opener(_SemRedirecionar).open(request, timeout=TIMEOUT_SEGUNDOS) as r:
        if r.headers.get_content_type() != "application/json":
            raise ValueError("Resposta não JSON")
        data = r.read(LIMITE_BYTES + 1)
        if len(data) > LIMITE_BYTES:
            raise ValueError("Resposta maior que o limite")
        payload = json.loads(data)
        if not isinstance(payload, dict):
            raise ValueError("Resposta da fonte fora do esquema")
        return payload


def _numero(value):
    if not isinstance(value, (str, float, int)) or isinstance(value, bool):
        return None
    try:
        n = float(value)
        return n if math.isfinite(n) else None
    except (ValueError, OverflowError):
        return None


def _positivo(value):
    n = _numero(value)
    return n if n is not None and n > 0 else None


def _datahora(value):
    try:
        if isinstance(value, int) and not isinstance(value, bool):
            return datetime.fromtimestamp(value, tz=timezone.utc).isoformat()
        if isinstance(value, str) and len(value) <= 40:
            ts = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if ts.tzinfo is not None:
                return ts.astimezone(timezone.utc).isoformat()
    except (ValueError, OverflowError, OSError):
        pass
    return None


def _dia(value):
    try:
        if isinstance(value, int) and not isinstance(value, bool):
            return datetime.fromtimestamp(value, tz=timezone.utc).date().isoformat()
        if isinstance(value, str) and len(value) >= 10:
            return date.fromisoformat(value[:10]).isoformat()
    except (ValueError, OverflowError, OSError):
        pass
    return None


def _item(payload, lista, ticker):
    valores = payload.get(lista)
    if not isinstance(valores, list):
        return {}
    return next((x for x in valores if isinstance(x, dict) and x.get("symbol") == ticker), {})


def _snapshot(payload, ticker):
    d = _item(payload, "results", ticker).get("data")
    return d if isinstance(d, dict) else {}


def _mapear(tipo, payload, ticker):
    if tipo == "stocks_quote":
        cotacoes = []
        for symbol in ticker.split(","):
            d = _snapshot(payload, symbol)
            if _item(payload, "results", symbol):
                moeda = "BRL" if d.get("currency") == "BRL" else None
                cotacoes.append({"ticker": symbol, "moeda": moeda,
                                 "preco_brl": _positivo(d.get("regularMarketPrice")) if moeda else None,
                                 "data_hora_provedor": _datahora(d.get("regularMarketTime"))})
        return cotacoes
    if tipo == "quote":
        d = _snapshot(payload, ticker)
        preco = _positivo(d.get("regularMarketPrice"))
        instante = _datahora(d.get("regularMarketTime"))
        if preco is None or d.get("currency") != "BRL":
            return None
        return {"preco_brl": preco, "data_hora_provedor": instante, "moeda": "BRL"}

    d = _item(payload, "fiis", ticker)
    if tipo == "historical":
        historico = d.get("historicalDataPrice")
        if not isinstance(historico, list):
            return []
        pontos = {}
        for p in historico:
            if not isinstance(p, dict):
                continue
            dia = _dia(p.get("date"))
            fechamento = _positivo(p.get("close"))
            if dia is not None and fechamento is not None:
                pontos[dia] = {"data": dia, "fechamento_brl": fechamento}
        return [pontos[dia] for dia in sorted(pontos)[-LIMITE_SERIE:]]

    dy = _numero(d.get("dividendYield12m"))
    indicadores = {
        "data_referencia": _dia(d.get("asOfDate")),
        "p_vp": _positivo(d.get("priceToNav")),
        "dividend_yield_12m_pct": round(dy * 100, 8) if dy is not None and math.isfinite(dy * 100) else None,
        "patrimonio_liquido_brl": _numero(d.get("equity")),
    }
    if all(indicadores[campo] is None for campo in ("p_vp", "dividend_yield_12m_pct", "patrimonio_liquido_brl")):
        return None
    return indicadores


def _registrar(candidato, dados, status, codigo=None, solicitado_em=None, coletado_em=None):
    return {
        "dados": dados, "status": status, "url": candidato,
        "coletado_em": coletado_em, "solicitado_em_provedor": solicitado_em,
        "codigo_http": codigo, "cache_desatualizado": False,
    }


def _retry_after(headers, padrao):
    try:
        valor = (headers.get("Retry-After") or "").strip()
        segundos = int(valor) if valor.isdecimal() else (
            parsedate_to_datetime(valor) - datetime.now(timezone.utc)
        ).total_seconds()
        return max(padrao, math.ceil(segundos))
    except (ValueError, TypeError, OverflowError):
        return padrao


_TIPOS_LISTA = {"historical", "stocks_quote"}
TTL["stocks_quote"] = TTL["quote"]
MAXIMO_STALE["stocks_quote"] = MAXIMO_STALE["quote"]
for n in range(1, len(ACOES) + 1):
    for tickers in combinations(sorted(ACOES), n):
        _locks[(",".join(tickers), "stocks_quote")] = Lock()


def _parte(ticker, tipo):
    chave = ticker, tipo
    candidato = _url(ticker, tipo)
    with _locks[chave]:
        agora = monotonic()
        anterior, proxima, retorno = _cache.get(chave, (None, 0, None))
        if retorno is not None and agora < proxima:
            return retorno
        retry_after = None
        try:
            payload = _obter_json(ticker, tipo)
            dados = _mapear(tipo, payload, ticker)
            if tipo == "quote" and dados and not dados["data_hora_provedor"]:
                dados = None
            resposta = _registrar(
                candidato, dados, "ok" if dados else "sem_dados",
                200, _datahora(payload.get("requestedAt")), datetime.now(timezone.utc).isoformat(timespec="seconds"),
            )
            gravado = monotonic()
            _cache[chave] = ((gravado, resposta) if dados else None, gravado + TTL[tipo], resposta)
            return resposta
        except HTTPError as e:
            codigo = e.code
            if codigo == 429:
                retry_after = _retry_after(e.headers or {}, 900)
            e.close()
        except (OSError, ValueError, TypeError, OverflowError):
            codigo = None
        pausa = retry_after or (900 if codigo in {401, 403} else 120)
        fallback = _registrar(candidato, [] if tipo in _TIPOS_LISTA else None, "indisponivel", codigo)
        if codigo not in {401, 403} and anterior is not None and agora - anterior[0] < MAXIMO_STALE[tipo]:
            fallback = {**anterior[1], "cache_desatualizado": True, "codigo_http": codigo}
        _cache[chave] = (anterior, monotonic() + pausa, fallback)
        return fallback


def _verificar_exibicao():
    ambiente = os.getenv("VERCEL_ENV", "").strip().lower()
    producao = ambiente == "production" or (os.getenv("VERCEL") == "1" and ambiente not in {"preview", "development"})
    if producao and os.getenv("BRAPI_PUBLIC_DISPLAY_ALLOWED") != "1":
        raise HTTPException(403, "Exibição pública da brapi.dev não habilitada neste ambiente.")


@router.get("/mercado/acoes/cotacoes")
def cotacoes_acoes(symbols: str, response: Response):
    """Cotação em lote para as duas ações de validação da POC."""
    _verificar_exibicao()
    ativos = sorted({ticker.strip().upper() for ticker in symbols.split(",")})
    if not ativos or not set(ativos) <= ACOES:
        raise HTTPException(404, "Ações disponíveis nesta POC: PETR4 e VALE3.")
    chave = ",".join(ativos)
    parte = _parte(chave, "stocks_quote")
    if not parte["dados"]:
        codigo = parte["codigo_http"]
        if codigo == 429:
            with _locks[(chave, "stocks_quote")]:
                restante = max(1, math.ceil(_cache[(chave, "stocks_quote")][1] - monotonic()))
            raise HTTPException(429, "Limite da fonte atingido.", headers={"Retry-After": str(restante)})
        if codigo == 401:
            raise HTTPException(401, "Autenticação da fonte indisponível.")
        if codigo == 403:
            raise HTTPException(403, "O plano da fonte não permite esta consulta.")
        if codigo == 404 or parte["status"] == "sem_dados":
            raise HTTPException(404, "A fonte não retornou cotação.")
        raise HTTPException(502, "Fonte de cotação indisponível.")
    response.headers["Cache-Control"] = "private, max-age=60"
    return {"fonte": "brapi.dev", "atraso": AVISO, "cotacoes": parte["dados"],
            "nao_retornados": [a for a in ativos if not any(c["ticker"] == a for c in parte["dados"])],
            "cache_desatualizado": parte["cache_desatualizado"]}


@router.get("/mercado/fiis/{ticker}")
def mercado_fii(ticker: str, response: Response):
    """Preço, fechamentos diários e indicadores, independentes entre si."""
    codigo = ticker.strip().upper()
    if codigo not in TICKERS:
        raise HTTPException(404, "Dados de mercado disponíveis nesta POC somente para MXRF11 e HGLG11.")
    _verificar_exibicao()
    with ThreadPoolExecutor(max_workers=3) as pool:
        tarefas = [pool.submit(_parte, codigo, tipo) for tipo in TIPOS]
        fontes = {tipo: tarefa.result() for tipo, tarefa in zip(TIPOS, tarefas)}
    historico = fontes["historical"]["dados"]
    response.headers["Cache-Control"] = "private, max-age=60"
    return {
        "ticker": codigo, "fonte": "brapi.dev", "documentacao": DOCUMENTACAO,
        "atualizado_em": max((p["coletado_em"] for p in fontes.values() if p["coletado_em"]), default=None),
        "atraso": "Possível atraso, sem garantia de atualização intradiária.",
        "quote": fontes["quote"]["dados"],
        "historical": historico,
        "ultimo_fechamento": historico[-1] if historico else None,
        "indicators": fontes["indicators"]["dados"],
        "fontes": {k: {campo: valor for campo, valor in parte.items() if campo != "dados"} for k, parte in fontes.items()},
        "aviso": AVISO,
    }
