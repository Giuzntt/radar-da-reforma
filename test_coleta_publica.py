from fastapi import FastAPI
from fastapi.testclient import TestClient

from coleta_publica import FONTES, _coletar_fonte, _url_robots, extrair, router


def _html(data):
    return '''<h1>Portal</h1><h1 class="heading">Fundos: Ações &amp; Renda</h1>
    <table><tr><th class="dataset-label">Criado</th><td class="dataset-details">2018</td></tr>
    <tr><th scope="row" class="dataset-label">Última Atualização</th><td class="dataset-details">''' + data + '</td></tr></table>'


def test_extrai_html_cvm_e_tesouro():
    iso = '<span class="automatic-local-datetime" data-datetime="2026-12-04T11:00:35+0000">dezembro 4, 2026</span>'
    titulo = "Fundos: Ações & Renda"
    assert extrair(_html(iso)) == (titulo, "2026-12-04T11:00:35+00:00")
    assert extrair(_html("4 de Dezembro de 2026, 10:21 (UTC)")) == (titulo, "2026-12-04T10:21:00+00:00")
    assert extrair(_html("não informada")) == (titulo, None)


def test_robots_e_atraso():
    fonte, url = FONTES[0]
    calls = []

    def baixar(url_atual, tipo, limite):
        calls.append(url_atual)
        if url_atual == _url_robots(url):
            return "User-agent: *\nDisallow: /api/\nCrawl-delay: 12"
        return _html("4 de Dezembro de 2026, 10:21 (UTC)")

    row = _coletar_fonte(fonte, url, baixar=baixar, dormir=lambda s: calls.append(s))
    assert calls == [_url_robots(url), 12, url]
    assert row["fonte"] == "CVM" and row["licenca"] == "ODbL 1.0"

    def negar(url_atual, tipo, limite):
        assert url_atual == _url_robots(url)
        return "User-agent: *\nDisallow: /dataset/"

    try:
        _coletar_fonte(fonte, url, baixar=negar, dormir=lambda _: (_ for _ in ()).throw(AssertionError()))
    except PermissionError:
        pass
    else:
        raise AssertionError("O coletor ignorou o robots.txt")


def test_endpoint_snapshot_real():
    app = FastAPI()
    app.include_router(router)
    with TestClient(app) as client:
        r = client.get("/fontes/publicacoes")
        assert r.status_code == 200
        resp = r.json()
        assert resp["status"] == "snapshot_verificado"
        assert resp["consulta_ao_vivo"] is False
        assert [(x["fonte"], x["url"]) for x in resp["publicacoes"]] == list(FONTES)
        assert all(x["coletado_em"] and x["atualizado_em"] for x in resp["publicacoes"])
        assert "max-age=" in r.headers["Cache-Control"]
