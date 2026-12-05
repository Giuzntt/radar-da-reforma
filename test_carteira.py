from copy import deepcopy
from decimal import Decimal
from unittest.mock import patch
from urllib.error import HTTPError

from fastapi.testclient import TestClient

from app import app
from carteira import FORK
from rtc import _snapshot

client = TestClient(app)
URL = "/carteiras/simulacao"
ATIVOS = [
    {"nome": "MXRF11", "aporte_inicial": "1000", "reforco_mensal": "100"},
    {"nome": "HGLG11", "aporte_inicial": "2000"},
]
SERVICO = {
    "data": "2027-03-10", "municipio": 4314902, "uf": "RS", "nbs": "122011200",
    "cst": "200", "cclass_trib": "200028", "cbs": "8.8", "ibs_estadual": "0.05",
    "ibs_municipal": "0.05", "regime_regular_confirmado": True,
}


def _cenario():
    return {"ativos": [ATIVOS[0] | {"base_servico": "1200"}, ATIVOS[1] | {"base_servico": "600"}],
            "meses": 12, "servico": SERVICO.copy()}


def test_carteira_sem_servico_nao_chama_motor_nem_inventa_zero():
    with patch("carteira._chamar_motor") as motor:
        r = client.post(URL, json={"ativos": ATIVOS, "meses": 12})
        motor.assert_not_called()
    assert r.status_code == 200
    b = r.json()
    assert b["aportes_totais"] == "4200.00"
    assert b["linhas"][0]["total_aportes"] == "2200.00"
    assert b["tributos"]["status"] == "nao_simulado"
    assert b["tributos"]["ibs"] is None and b["tributos"]["cbs"] is None


def test_chama_fork_uma_vez_sem_enviar_dados_da_carteira_e_usa_a_saida():
    original = _snapshot()["resultado"]["objetos"][0]
    segundo = deepcopy(original)
    segundo["nObj"] = 2
    grupo = segundo["tribCalc"]["IBSCBS"]["gIBSCBS"]
    grupo["vBC"], grupo["vIBS"], grupo["gCBS"]["vCBS"] = "600", "0.24", "21.12"
    with patch.dict("os.environ", {"RTC_CARTEIRA_ENGINE_URL": ""}), patch(
        "carteira._chamar_motor", return_value=({"objetos": [segundo, original]}, "1.7.3-teste", "base", None)
    ) as motor:
        r = client.post(URL, json=_cenario())
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["tributos"]["status"] == "calculado"
    assert b["tributos"]["cbs"] == "63.36" and b["tributos"]["ibs"] == "0.72"
    assert b["linhas"][0]["cbs"] == "42.24" and b["linhas"][1]["cbs"] == "21.12"
    assert motor.call_count == 1
    base, payload = motor.call_args.args
    assert base == FORK
    assert motor.call_args.kwargs["timeout"] == 40
    assert [Decimal(str(item["baseCalculo"])) for item in payload["itens"]] == [Decimal(1200), Decimal(600)]
    assert "MXRF11" not in str(payload) and "HGLG11" not in str(payload)
    assert "aporte" not in str(payload)


def test_rejeita_classificacao_financeira_e_campos_sensiveis_sem_chamar_motor():
    p = _cenario()
    p["servico"]["nbs"] = "109052200"
    with patch("carteira._chamar_motor") as motor:
        assert client.post(URL, json=p).status_code == 422
        p = _cenario()
        p["cpf"] = "00000000000"
        assert client.post(URL, json=p).status_code == 422
        p = _cenario()
        p["servico"] = None
        assert client.post(URL, json=p).status_code == 422
        motor.assert_not_called()


def test_falha_e_rejeicao_do_motor_preservam_aportes_sem_snapshot():
    for error, status in [
        (OSError("falha"), "motor_indisponivel"),
        (HTTPError(FORK, 422, "Classificação não aceita", {}, None), "rejeitado_pelo_motor"),
    ]:
        with patch("carteira._chamar_motor", side_effect=error), patch("rtc._snapshot") as snapshot:
            b = client.post(URL, json=_cenario()).json()
            snapshot.assert_not_called()
        assert b["aportes_totais"] == "4200.00"
        assert b["tributos"]["status"] == status
        assert b["tributos"]["cbs"] is None and b["linhas"][1]["ibs"] is None


def test_confere_base_e_itens_do_motor():
    resultado = _snapshot()["resultado"]
    with patch("carteira._chamar_motor", return_value=(resultado, "v", None, None)):
        b = client.post(URL, json=_cenario()).json()
    assert b["tributos"]["status"] == "motor_indisponivel"
    assert b["tributos"]["ibs"] is None
