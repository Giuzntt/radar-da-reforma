from datetime import date
from unittest.mock import patch
from urllib.parse import urlparse

import pytest
from fastapi.testclient import TestClient

from app import app
from newsletter import BOLETINS, construir_newsletter
from fontes_aprovadas import fonte_aprovada

client = TestClient(app)


def test_kncr11_direto_do_aviso_da_gestora():
    d = construir_newsletter("kncr11", date(2026,12,7))
    a = d["agenda"]
    p = a["destaque"]
    assert d["ativo"]["ticker"] == "KNCR11"
    assert d["cobertura"] == {"modo":"curadoria","verificado_em":"2026-12-07","exaustiva":False}
    assert a["mes_pagamento"] == "2026-12" and a["status"] == "agenda_publicada"
    assert p["pagamento"] == "2026-12-11" and p["valor_por_cota"] == "1.00"
    assert p["competencia"] == "2026-11" and p["data_base"] == "2026-11-30"
    assert p["origem_dados"] == "gestora_verificada"
    assert urlparse(p["fonte"]["url"]).hostname == "www.kinea.com.br"


@pytest.mark.parametrize("ticker",["MXRF11","HGLG11"])
def test_nao_republica_aviso_sem_fonte_alternativa(ticker):
    d = construir_newsletter(ticker, date(2026,12,7))
    assert d["agenda"]["status"] == "sem_anuncio_verificado"
    assert d["agenda"]["destaque"] is None and not d["proventos"]
    assert d["documentos"] and all(fonte_aprovada(r["fonte"]["url"]) for r in d["documentos"])


def test_status_distingue_data_passada_de_mes_sem_aviso():
    dia = construir_newsletter("KNCR11", date(2026,12,11))
    posterior = construir_newsletter("KNCR11", date(2026,12,12))
    novo_mes = construir_newsletter("KNCR11", date(2027,1,1))
    assert dia["agenda"]["status"] == "agenda_publicada"
    assert posterior["agenda"]["status"] == "data_passada"
    assert novo_mes["agenda"]["status"] == "sem_anuncio_verificado"
    assert novo_mes["proventos"][0]["valor_por_cota"] == "1.00"


def test_rotas_sem_pesquisa_externa_e_sem_link_nao_aprovado():
    assert client.get("/newsletter").status_code == 200
    assert 'data-boletim="KNCR11"' in client.get("/newsletter/kncr11").text
    assert client.get("/newsletter/PETR4").status_code == 404
    assert client.get("/api/newsletter/PETR4").status_code == 404
    with patch("socket.create_connection",side_effect=AssertionError("Não consultar rede no boletim")):
        for ticker in BOLETINS:
            d = client.get(f"/api/newsletter/{ticker}").json()
            assert d["ativo"]["ticker"] == ticker
            assert fonte_aprovada(d["ativo"]["fonte_identificacao"])
            assert all(fonte_aprovada(i["fonte"]["url"]) for i in [*d["documentos"],*d["proventos"]])


@pytest.mark.parametrize("url", [
    "https://nao-revisado.example/",
    "https://www.kinea.com.br.nao-revisado.example/",
    "https://www.kinea.com.br@nao-revisado.example/",
    "https://nao-revisado.example@www.kinea.com.br/",
    "http://www.kinea.com.br/",
    "https://www.kinea.com.br:444/",
    "https://www.kinea.com.br:xxx/",
])
def test_fontes_nao_aprovadas_sao_recusadas(url):
    assert not fonte_aprovada(url)
