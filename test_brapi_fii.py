import io
from concurrent.futures import ThreadPoolExecutor
from email.message import Message
from threading import Lock
from time import sleep
from unittest.mock import patch
from urllib.error import HTTPError

from fastapi import FastAPI
from fastapi.testclient import TestClient

import brapi_fii
from brapi_fii import router

app = FastAPI()
app.include_router(router)


def _payload(ticker, tipo):
    if tipo == "quote":
        return {"results": [{"symbol": ticker, "data": {"currency": "BRL", "regularMarketPrice": 9.20,
                             "regularMarketTime": "2026-12-01T19:00:00-03:00", "longName": "IGNORAR"}}],
                "requestedAt": "2026-12-01T22:01:00Z"}
    if tipo == "historical":
        return {"fiis": [{"symbol": ticker, "historicalDataPrice": [
            {"date": 1796266800, "close": 8.8},
            {"date": "2026-11-30", "close": 8.6},
            {"date": "2026-12-01", "close": "NaN"},
        ]}]}
    return {"fiis": [{"symbol": ticker, "asOfDate": "2026-10-01 00:00:00+00", "priceToNav": 0.96,
                      "dividendYield12m": 0.135, "equity": 5197799914.65,
                      "administratorEmail": "ignorar@example.invalid"}]}


def _falha(ticker, tipo):
    if tipo == "quote":
        raise HTTPError("https://brapi.dev", 401, "Campo sensível", {}, io.BytesIO(b"conteudo nao publico"))
    return _payload(ticker, tipo)


def test_quote_independente_do_historico_e_indicadores():
    with patch("brapi_fii._cache", {}), patch("brapi_fii._obter_json", side_effect=_falha), TestClient(app) as client:
        r = client.get("/mercado/fiis/mxrf11")
        b = r.json()
        assert r.status_code == 200
        assert b["quote"] is None
        assert b["fontes"]["quote"]["codigo_http"] == 401
        assert b["fontes"]["historical"]["status"] == "ok"
        assert b["historical"] == [{"data":"2026-11-30","fechamento_brl":8.6}, {"data":"2026-12-03","fechamento_brl":8.8}]
        assert b["ultimo_fechamento"] == b["historical"][-1]
        assert b["indicators"] == {"data_referencia":"2026-10-01","p_vp":0.96,"dividend_yield_12m_pct":13.5,
                                   "patrimonio_liquido_brl":5197799914.65}
        assert "atraso" in b and "não são cotações em tempo real" in b["aviso"].lower()
        assert "conteudo nao publico" not in r.text and "ignorar@example.invalid" not in r.text


def test_hglg_quote_valida_sem_indicadores():
    def upstream(ticker, tipo):
        if tipo == "indicators":
            raise OSError("indisponível")
        return _payload(ticker, tipo)

    with patch("brapi_fii._cache", {}), patch("brapi_fii._obter_json", side_effect=upstream), TestClient(app) as client:
        b = client.get("/mercado/fiis/HGLG11").json()
        assert b["ticker"] == "HGLG11"
        assert b["quote"] == {"preco_brl":9.2, "data_hora_provedor":"2026-12-01T22:00:00+00:00", "moeda":"BRL"}
        assert b["historical"]
        assert b["indicators"] is None
        assert b["fontes"]["indicators"]["status"] == "indisponivel"


def test_ticker_bloqueado_sem_rede():
    with patch("brapi_fii._obter_json") as mock, TestClient(app) as client:
        assert client.get("/mercado/fiis/PETR4").status_code == 404
        mock.assert_not_called()


def test_cache_compartilhado_entre_requisicoes_concorrentes():
    calls = []
    lock = Lock()
    def upstream(ticker, tipo):
        with lock:
            calls.append((ticker, tipo))
        sleep(0.015)
        return _payload(ticker, tipo)

    with patch("brapi_fii._cache", {}), patch("brapi_fii._obter_json", side_effect=upstream), TestClient(app) as client:
        with ThreadPoolExecutor(max_workers=4) as pool:
            respostas = list(pool.map(lambda _: client.get("/mercado/fiis/HGLG11"), range(4)))
        assert all(r.status_code == 200 for r in respostas)
        assert sorted(calls) == [("HGLG11", t) for t in sorted(brapi_fii.TIPOS)]


def test_bearer_so_no_backend_sem_token_na_url():
    class Resposta:
        headers = Message()
        headers["Content-Type"] = "application/json"
        def __enter__(self):
            return self
        def __exit__(self, *exc):
            return False
        def read(self, limite):
            return b"{}"

    with patch.dict("os.environ", {"BRAPI_TOKEN": "apenas-teste"}), patch("brapi_fii.build_opener") as opener:
        opener.return_value.open.return_value = Resposta()
        brapi_fii._obter_json("MXRF11", "historical")
        req = opener.return_value.open.call_args.args[0]
        assert req.get_header("Authorization") == "Bearer apenas-teste"
        assert req.full_url.startswith("https://brapi.dev/api/v2/fii/historical?symbols=MXRF11")
        assert "apenas-teste" not in req.full_url


def test_producao_sem_autorizacao_de_exibicao_bloqueia_antes_da_rede():
    with patch.dict("os.environ", {"VERCEL_ENV": "production", "BRAPI_PUBLIC_DISPLAY_ALLOWED": ""}), patch("brapi_fii._obter_json") as mock, TestClient(app) as client:
        assert client.get("/mercado/fiis/MXRF11").status_code == 403
        mock.assert_not_called()
    with patch.dict("os.environ", {"VERCEL": "1", "VERCEL_ENV": "", "BRAPI_PUBLIC_DISPLAY_ALLOWED": ""}), patch("brapi_fii._obter_json") as mock, TestClient(app) as client:
        assert client.get("/mercado/fiis/MXRF11").status_code == 403
        mock.assert_not_called()
    with patch.dict("os.environ", {"VERCEL_ENV": "preview", "BRAPI_PUBLIC_DISPLAY_ALLOWED": ""}), patch("brapi_fii._cache", {}), patch("brapi_fii._obter_json", side_effect=_payload) as mock, TestClient(app) as client:
        assert client.get("/mercado/fiis/MXRF11").status_code == 200
        assert mock.call_count == 3


def test_acoes_usam_um_lote_com_symbols_e_preservam_nulos():
    dados = {"results": [
        {"symbol": "PETR4", "data": {"currency": "BRL", "regularMarketPrice": 36.5, "regularMarketTime": None}},
        {"symbol": "VALE3", "data": {"currency": "BRL", "regularMarketPrice": None}},
    ]}
    with patch("brapi_fii._cache", {}), patch("brapi_fii._obter_json", return_value=dados) as upstream, TestClient(app) as client:
        r = client.get("/mercado/acoes/cotacoes?symbols=vale3,PETR4")
        assert r.status_code == 200
        upstream.assert_called_once_with("PETR4,VALE3", "stocks_quote")
        assert r.json()["cotacoes"] == [
            {"ticker": "PETR4", "moeda": "BRL", "preco_brl": 36.5, "data_hora_provedor": None},
            {"ticker": "VALE3", "moeda": "BRL", "preco_brl": None, "data_hora_provedor": None},
        ]
        assert client.get("/mercado/acoes/cotacoes?symbols=INVALIDO").status_code == 404


def test_acoes_preservam_erros_e_aguardam_retry_after_do_provedor():
    for status in (401, 404, 429):
        resposta = HTTPError("https://brapi.dev", status, "Informação privada", {"Retry-After": "2400"}, io.BytesIO())
        with patch("brapi_fii._cache", {}), patch("brapi_fii._obter_json", side_effect=resposta) as upstream, TestClient(app) as client:
            for _ in range(2):
                r = client.get("/mercado/acoes/cotacoes?symbols=PETR4,VALE3")
                assert r.status_code == status
                assert "Informação privada" not in r.text
                if status == 429:
                    assert 2399 <= int(r.headers["Retry-After"]) <= 2400
            upstream.assert_called_once()
