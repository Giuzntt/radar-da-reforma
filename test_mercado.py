import io
import zipfile
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import app
from mercado import ler_administradores
from scripts.atualizar_tesouro import extrair

client = TestClient(app)


def test_dados_tesouro_ordenacao_e_ultimo_dia():
    dump = ("Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;PU Compra Manha\n"
            "Tesouro Selic;01/03/2029;01/12/2026;0,06;20409,10\n"
            "Tesouro Prefixado;01/01/2030;03/12/2026;13,00;700,11\n"
            "Tesouro IPCA+;01/01/2035;02/12/2026;7,01;2090,10\n"
            "Tesouro Selic;10/01/2027;03/12/2026;0,08;20001,15\n")
    res = extrair(io.StringIO(dump))
    assert res["data_base"] == "2026-12-03"
    assert len(res["titulos"]) == 2
    assert res["titulos"][1]["preco_compra_brl"] == "20001.15"


def test_tesouro_snapshot_publicado():
    res = client.get("/tesouro/titulos", params={"nome":"Selic"})
    assert res.status_code == 200
    d = res.json()
    assert d["modo"] == "snapshot" and d["data_base"]
    assert d["titulos"] and all("Selic" in t["titulo"] for t in d["titulos"])


def test_pj_cvm_minimizacao():
    z = io.BytesIO()
    with zipfile.ZipFile(z,"w") as f:
        f.writestr("cad_adm_cart_pj.csv","CNPJ;DENOM_SOCIAL;SIT;CATEG_REG;EMAIL\n16.789.525/0001-98;XP VISTA ASSET MANAGEMENT LTDA.;EM FUNCIONAMENTO NORMAL;Gestor de Carteira;privado\n")
    rows = ler_administradores(z.getvalue())
    with patch("mercado.obter_administradores",return_value=((rows,"hoje",None),False)):
        res = client.get("/carteiras/administradores",params={"nome":"XP Vista"})
    assert res.status_code == 200
    assert res.json()["resultados"] == [{"cnpj":"16789525000198","nome":"XP VISTA ASSET MANAGEMENT LTDA.","situacao":"EM FUNCIONAMENTO NORMAL","categoria":"Gestor de Carteira"}]
    assert "privado" not in res.text


def test_b3_apenas_como_referencia():
    b = client.get("/fontes").json()["fontes"]
    hub = next(x for x in b if x["nome"].startswith("B3") and x["modo"]=="consulta_manual")
    assert "rota" not in hub
