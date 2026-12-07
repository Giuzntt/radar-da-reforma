from datetime import datetime
from fastapi.testclient import TestClient

from app import app
from painel_mercado import estado_previsto

client = TestClient(app)


def test_estado_previsto_reconhece_fases_de_dezembro_no_fuso_de_sao_paulo():
    momentos = {
        "2026-12-07T12:44:59+00:00": "fechado",
        "2026-12-07T12:45:00+00:00": "pre_abertura",
        "2026-12-07T13:00:00+00:00": "aberto",
        "2026-12-07T20:55:00+00:00": "fechamento",
        "2026-12-07T21:00:00+00:00": "fechado",
        "2026-12-05T14:00:00+00:00": "fechado",
        "2026-12-24T14:00:00+00:00": "fechado",
        "2026-12-25T14:00:00+00:00": "fechado",
        "2026-12-31T14:00:00+00:00": "fechado",
        "2027-01-04T14:00:00+00:00": "indisponivel",
    }
    for momento, estado in momentos.items():
        resultado = estado_previsto(datetime.fromisoformat(momento))
        assert resultado["status"] == estado
        assert resultado["tempo_real"] is False
        assert resultado["observado_em"].endswith("-03:00")
        assert resultado["grade"] and resultado["calendario"]


def test_agenda_nao_mistura_documentos_e_exemplos():
    resposta = client.get("/radar/eventos")
    assert resposta.status_code == 200
    body = resposta.json()
    assert body["modo"] == "curadoria"
    assert len({e["id"] for e in body["eventos"]}) == 3
    real = [e for e in body["eventos"] if e["natureza"] == "oficial"]
    simulados = [e for e in body["eventos"] if e["natureza"] == "simulado"]
    assert len(real) == 1 and real[0]["ativo"] == "HGLG11"
    assert real[0]["referencia"] is None
    assert real[0]["url"] == "https://realestate.patria.com/tijolo/hglg11/documentos/"
    assert len(simulados) == 2 and all(e["url"] is None for e in simulados)


def test_painel_vira_entrada_sem_remover_a_demo():
    inicio = client.get("/", follow_redirects=False)
    assert inicio.headers["location"] == "/painel"
    painel = client.get("/painel")
    assert painel.status_code == 200 and "<title>Radar | Visão de ativos</title>" in painel.text
    assert client.get("/assets/radar.svg").status_code == 200
    assert "formCarteira" in client.get("/demo?painel=MXRF11").text
    assert client.get("/radar/pregao").json()["tempo_real"] is False
