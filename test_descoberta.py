from unittest.mock import patch
from fastapi.testclient import TestClient
from app import app

client=TestClient(app)


def test_sugestao_mxr_antes_da_rede():
    with patch("descoberta.obter_snapshot") as cvm:
        r=client.get("/fundos/sugestoes",params={"q":"MXR"})
        cvm.assert_not_called()
    assert r.status_code==200
    d=r.json()
    assert d["origem"]=="catalogo_verificado"
    assert d["sugestoes"][0]["ticker_verificado"]=="MXRF11"
    assert d["sugestoes"][0]["tipo_cvm"]=="FII"


def test_busca_prefixos_com_acento_e_sem_deduzir_ticker():
    base={"registro":"fundo","nome":"KÍNEA RENDA IMOBILIÁRIA","tipo_cvm":"FII","situacao":"Em Funcionamento Normal"}
    indice={"12005956000165":[base,base|{"registro":"classe"}],
            "97521225000125":[base|{"nome":"MAXI RENDA IMOBILIÁRIA","situacao":"Cancelado"}]}
    with patch("descoberta.obter_snapshot",return_value=((indice,"test",None),False)):
        r=client.get("/fundos/sugestoes",params={"q":"kinea ren"}).json()
    assert len(r["sugestoes"])==1
    assert r["sugestoes"][0]["cnpj"]=="12005956000165" and r["sugestoes"][0]["ticker_verificado"] is None
    assert client.get("/fundos/sugestoes",params={"q":"!!"}).status_code==422


def test_projecao_zero_e_aporte_no_fim_do_mes():
    r=client.post("/tesouro/simulacao",json={"aporte_inicial":"1000","reforco_mensal":"100","meses":12,"taxa_aa":"0"})
    assert r.status_code==200
    assert r.json()["montante_bruto"]=="2200.00" and r.json()["ganho_bruto"]=="0.00"
    r=client.post("/tesouro/simulacao",json={"aporte_inicial":"1000","reforco_mensal":"200","meses":1,"taxa_aa":"12"})
    d=r.json()
    assert d["montante_bruto"]=="1209.49" and d["aportes_totais"]=="1200.00"
    assert d["percurso"]==[{"mes":0,"saldo":"1000.00"},{"mes":1,"saldo":"1209.49"}]


def test_entradas_ruins_e_ajuda():
    base={"aporte_inicial":"1000","meses":12,"taxa_aa":"10"}
    for p in ({"meses":361},{"taxa_aa":"101"},{"aporte_inicial":"0"},{"reforco_mensal":"-1"},{"taxa_aa":"NaN"},{"cpf":"não aceito"}):
        assert client.post("/tesouro/simulacao",json=base|p).status_code==422,p
    assert "Como usar o Radar" in client.get("/como-usar").text


def test_sugestoes_respeitam_tipo_e_situacao():
    ativo={"registro":"fundo","nome":"MAXI RENDA IMOBILIÁRIA","tipo_cvm":"FII","situacao":"Em Funcionamento Normal"}
    cancelado={"registro":"fundo","nome":"MAXI RENDA FIXA","tipo_cvm":"FIF","situacao":"Cancelado"}
    indice={"97521225000125":[ativo],"10397614000102":[cancelado]}
    with patch("descoberta.obter_snapshot",return_value=((indice,"test",None),False)):
        r=client.get("/fundos/sugestoes",params={"q":"MAXI","tipo":"FIF","somente_ativos":True}).json()
        assert r["sugestoes"]==[]
        r=client.get("/fundos/sugestoes",params={"q":"MXR","tipo":"FII","somente_ativos":True}).json()
        assert r["sugestoes"][0]["ticker_verificado"]=="MXRF11"
        assert r["sugestoes"][0]["situacao"]=="Em Funcionamento Normal"


def test_ticker_pelo_catalogo_e_descricao_pra_interface():
    with patch("descoberta.obter_snapshot") as pedido_cvm:
        for termo in ("mxr","MXRF","MXRF11"):
            d=client.get("/fundos/sugestoes",params={"q":termo})
            assert d.status_code == 200
            assert d.json()["sugestoes"][0]["ticker_verificado"]=="MXRF11"
            assert d.json()["sugestoes"][0]["tipo_rotulo"]=="Fundo imobiliário"
        d=client.get("/fundos/sugestoes",params={"q":"HGL"})
        assert d.json()["sugestoes"][0]["ticker_verificado"]=="HGLG11"
        assert d.json()["sugestoes"][0]["cnpj"]=="11728688000147"
        pedido_cvm.assert_not_called()


def test_catalogo_fiis_lista_e_deduplica_fundo_e_classe():
    fii = {"registro": "fundo", "nome": "Maxi Renda FII", "tipo_cvm": "FII", "situacao": "Em Funcionamento Normal"}
    indice = {
        "97521225000125": [fii],
        "11111111000100": [fii | {"registro": "classe", "cnpj_fundo": "97521225000125"}],
        "22222222000100": [fii | {"nome": "Imobiliário sem ticker"}],
        "33333333000100": [fii | {"nome": "Cancelado", "situacao": "Cancelado"}],
        "44444444000100": [fii | {"nome": "Outro tipo", "tipo_cvm": "FIDC"}],
    }
    with patch("descoberta.obter_snapshot", return_value=((indice, "data-teste", None), False)):
        r = client.get("/fundos/catalogo-fiis?limite=1").json()
        assert r["status"] == "cvm" and r["tem_mais"]
        assert r["fundos"][0]["ticker_verificado"] == "MXRF11"
        r = client.get("/fundos/catalogo-fiis").json()
        assert len(r["fundos"]) == 2
        assert r["fundos"][1]["ticker_verificado"] is None
        for termo in ("imobiliario sem", "22.222.222/0001-00"):
            r = client.get("/fundos/catalogo-fiis", params={"q": termo}).json()
            assert [x["cnpj"] for x in r["fundos"]] == ["22222222000100"]


def test_catalogo_fiis_marca_cache_ou_fallback_sem_inventar_atualizacao():
    from fastapi import HTTPException
    with patch("descoberta.obter_snapshot", return_value=(({}, "data-teste", None), True)):
        assert client.get("/fundos/catalogo-fiis").json()["status"] == "cvm_desatualizada"
    with patch("descoberta.obter_snapshot", side_effect=HTTPException(503, "Indisponível")):
        r = client.get("/fundos/catalogo-fiis?q=mxr").json()
        assert r["status"] == "catalogo_verificado" and r["coletado_em"] is None
        assert [x["ticker_verificado"] for x in r["fundos"]] == ["MXRF11"]
        assert r["fundos"][0]["fonte_ticker"].startswith("https://fnet.bmfbovespa.com.br/")
        assert client.get("/fundos/catalogo-fiis?limite=41").status_code == 422
