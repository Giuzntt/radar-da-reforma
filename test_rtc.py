import json
from unittest.mock import patch

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from rtc import BASE_OFICIAL, ENTRADA, SNAPSHOT, URL_OFICIAL, _resumir, _snapshot, _url_motor, router

app = FastAPI()
app.include_router(router)
client = TestClient(app)
URL = "/rtc/regime-geral/demo"


def test_fixture_do_motor_e_premissas():
    salvo = _snapshot()
    assert salvo["url_motor"] == URL_OFICIAL
    assert salvo["entrada"] == ENTRADA
    assert salvo["status_upstream"] == 200
    assert salvo["aviso_motor"] == "6"
    assert salvo["resultado"]["objetos"][0]["calculoSimulado"]
    assert _resumir(salvo["resultado"]) == {"base_calculo":"1200.00", "cbs":"42.24", "ibs":"0.48", "imposto_seletivo":None}


def test_online_aponta_execucao_e_reutiliza_resultado():
    salvo = _snapshot()
    response = (salvo["resultado"], salvo["versao_motor"], salvo["versao_base"], salvo["aviso_motor"])
    with patch.dict("os.environ", {"RTC_ENGINE_URL": ""}), patch("rtc._cache", None), patch("rtc._chamar_motor", return_value=response) as fn:
        a = client.post(URL).json()
        b = client.post(URL, json={}).json()
        fn.assert_called_once_with(BASE_OFICIAL)
    assert a["modo"] == "motor_online" and a["executado_nesta_requisicao"] is True
    assert b["modo"] == "cache_motor_online" and b["executado_nesta_requisicao"] is False
    assert a["resumo"] == b["resumo"]


def test_falha_com_snapshot_sem_repetir_chamada():
    with patch("rtc._cache", None), patch("rtc._chamar_motor", side_effect=OSError) as fn:
        a = client.post(URL).json()
        b = client.post(URL).json()
        fn.assert_called_once()
    assert a["modo"] == b["modo"] == "snapshot_motor_oficial"
    assert a["executado_nesta_requisicao"] is False
    assert a["capturado_em"] == _snapshot()["capturado_em"]


def test_falha_sem_snapshot_e_entrada_extra():
    with patch("rtc._cache", None), patch("rtc._snapshot", side_effect=OSError), patch("rtc._chamar_motor", side_effect=OSError):
        assert client.post(URL).status_code == 503
    assert client.post(URL, json={"valor": 1000, "cnpj": "qualquer"}).status_code == 422
    assert client.post(URL, json={"operacao": "resgate"}).status_code == 422


def test_so_configuracao_e_sem_credencial_na_url():
    assert _url_motor(BASE_OFICIAL) == URL_OFICIAL
    assert _url_motor("http://127.0.0.1:18432").endswith("/api/calculadora/regime-geral")
    for suspeito in ("file:///etc/passwd", "http://qualquer.com", "https://user:pass@example.com",
                     "https://example.com?token=abc", "https://example.com/#fragmento"):
        with pytest.raises(ValueError):
            _url_motor(suspeito)


def test_snapshot_com_conteudo_alterado_gera_erro(tmp_path):
    copia = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    copia["resultado"]["objetos"][0]["tribCalc"]["IBSCBS"]["gIBSCBS"]["vIBS"] = "9.00"
    path = tmp_path / "snapshot.json"
    path.write_text(json.dumps(copia), encoding="utf-8")
    with patch("rtc.SNAPSHOT", path), pytest.raises(ValueError):
        _snapshot()
