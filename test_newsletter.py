from datetime import date
from decimal import Decimal
from urllib.parse import urlparse
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app import app
from newsletter import BOLETINS, construir_newsletter
from proventos_publicos import extrair_aviso

client = TestClient(app)


@pytest.mark.parametrize("ticker,valor,dia", [
    ("kncr11", "1.00", "2026-12-11"),
    ("MXRF11", "0.095", "2026-12-14"),
    ("HGLG11", "1.17", "2026-12-14"),
])
def test_aviso_deste_mes_preserva_precisao_identidade_e_referencia(ticker, valor, dia):
    d = construir_newsletter(ticker, date(2026, 12, 7))
    a = d["agenda"]
    p = a["destaque"]
    assert d["ativo"]["ticker"] == ticker.upper()
    assert d["cobertura"] == {"modo":"curadoria","verificado_em":"2026-12-07","exaustiva":False}
    assert a["mes_pagamento"] == "2026-12" and a["status"] == "agenda_publicada"
    assert p["pagamento"] == dia and p["valor_por_cota"] == valor
    assert p["competencia"] == "2026-11" and p["data_base"] == "2026-11-30"
    assert d["historico_cvm"] == f"/fundos/{d['ativo']['cnpj']}/historico"
    for evento in [*d["proventos"], *d["documentos"]]:
        source = urlparse(evento["fonte"]["url"])
        assert source.scheme == "https" and source.hostname in {"fnet.bmfbovespa.com.br", "www.kinea.com.br"}


def test_nao_transformar_historico_em_previsao_nem_pagamento_liquidado():
    dia = construir_newsletter("KNCR11", date(2026, 12, 11))
    posterior = construir_newsletter("KNCR11", date(2026, 12, 12))
    novo_mes = construir_newsletter("KNCR11", date(2027, 1, 1))
    assert dia["agenda"]["status"] == "agenda_publicada"
    assert posterior["agenda"]["status"] == "data_passada"
    assert novo_mes["agenda"] == {
        "mes_pagamento":"2027-01", "status":"sem_anuncio_verificado", "destaque":None, "pagamentos_no_mes":[],
    }
    assert Decimal(novo_mes["proventos"][0]["valor_por_cota"]) == Decimal("1")
    assert novo_mes["documentos"]


def test_rotas_e_ativos_sem_cobertura():
    assert client.get("/newsletter").status_code == 200
    assert 'data-boletim="KNCR11"' in client.get("/newsletter/kncr11").text
    assert 'data-boletim="indisponivel"' in client.get("/newsletter/PETR4").text
    assert client.get("/newsletter/PETR4").status_code == 404
    assert client.get("/api/newsletter/PETR4").status_code == 404
    for ticker in BOLETINS:
        with patch("newsletter.consultar_publicado",return_value=None):
            d = client.get(f"/api/newsletter/{ticker}")
        assert d.status_code == 200 and d.json()["ativo"]["ticker"] == ticker
    assert client.get("/painel").status_code == 200
    assert client.get("/demo?painel=KNCR11").status_code == 200

def _linha(*celulas):
    return "<tr>" + "".join(f"<td>{v}</td>" for v in celulas) + "</tr>"


def _aviso():
    header = _linha("CNPJ do Fundo:", "16.706.958/0001-32") + _linha("Data da Informação:", "30/11/2026")
    def linha_ativo(isin, ticker, valor):
        return (_linha("Código ISIN:", isin, "Código de negociação:", ticker, "Rendimento", "Amortização")
                + _linha("Data-base (último dia)", "30/11/2026", "30/11/2026")
                + _linha("Valor do provento (R$/unidade)", valor, "55,00")
                + _linha("Data do pagamento", "11/12/2026", "19/12/2026")
                + _linha("Período de referência", "Novembro 2026", ""))
    return "<table>" + header + linha_ativo("BRKNCRR44M19","KNCR13","2,00") + linha_ativo("BRKNCRCTF000","KNCR11","0,095") + "</table>"


def test_extracao_rendimento_exclui_amortizacao_e_outros_tickers():
    p = extrair_aviso(_aviso(),"KNCR11")
    assert p == {"valor_por_cota":"0.095","competencia":"2026-11","data_base":"2026-11-30",
                 "pagamento":"2026-12-11","data_informacao":"2026-11-30"}


@pytest.mark.parametrize("original,alterado", [
    ("16.706.958/0001-32", "16.706.958/0001-34"),
    ("BRKNCRCTF000", "BRKNCRR44M19"),
    ("11/12/2026", "11/11/2026"),
    ("0,095", ""),
])
def test_extracao_recusa_identidade_ou_campos_inconsistentes(original, alterado):
    with pytest.raises(ValueError):
        extrair_aviso(_aviso().replace(original,alterado),"KNCR11")


def test_api_sinaliza_fonte_quando_leitura_funciona_e_copia_quando_falha():
    original = extrair_aviso(_aviso(),"KNCR11") | {"documento_id":1397542,"origem_dados":"aviso_original","extraido_em":"2026-12-07T13:00:00+00:00"}
    with patch("newsletter.consultar_publicado",return_value=original):
        d = client.get("/api/newsletter/KNCR11").json()
        assert d["proventos"][0]["origem_dados"] == "aviso_original"
        assert d["proventos"][0]["valor_por_cota"] == "0.095"
    with patch("newsletter.consultar_publicado",return_value=None):
        d = client.get("/api/newsletter/KNCR11").json()
        assert d["proventos"][0]["origem_dados"] == "copia_verificada"
        assert d["proventos"][0]["valor_por_cota"] == "1.00"
