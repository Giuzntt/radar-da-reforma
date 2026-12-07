from unittest.mock import patch
from fastapi.testclient import TestClient
from app import app

client=TestClient(app)
CNPJ="97521225000125"
FII={"registro":"fundo","cnpj":CNPJ,"nome":"MAXI RENDA FUNDO DE INVESTIMENTO IMOBILIÁRIO","tipo_cvm":"FII","situacao":"Em Funcionamento Normal"}
OUTRO={"registro":"fundo","cnpj":"10397614000102","nome":"ITAÚ MAXI RENDA FIXA","tipo_cvm":"FIF","situacao":"Em Funcionamento Normal"}
INPUT={"ticker":"MXRF11","valor_bruto_venda":"11000","custo_total_aquisicao":"10000"}


def test_ticker_busca_e_tipo():
    with patch("ativos.obter_snapshot",return_value=(({"97521225000125":[FII],"10397614000102":[OUTRO]},"teste",None),False)):
        r=client.get("/fundos/busca",params={"nome":"mxrf11"}).json()
        assert r["total"]==1 and r["resultados"][0]["cnpj"]==CNPJ
        r=client.get("/fundos/busca",params={"nome":"máxi renda","tipo":"FII"}).json()
        assert r["total"]==1 and r["resultados"][0]["ticker_verificado"]=="MXRF11"
        assert client.get("/fundos/busca",params={"nome":"!!!"}).status_code==422


def test_taxas_do_ativo():
    with patch("ativos.consultar",return_value={"registros_cvm":[FII]}):
        r=client.get("/ativos/MXRF11")
    assert r.status_code==200 and r.json()["taxas"]["administracao"]["percentual_aa"]=="0.90"
    assert client.get("/ativos/MXRF12").status_code==404


def test_simulador_lucro_perda_e_gastos():
    r=client.post("/simulacoes/venda-fii",json=INPUT).json()
    assert r["valores_brl"]["ir_bruto_estimado"]=="200.00"
    assert r["valores_brl"]["recebimento_estimado_apos_despesas_e_ir_bruto"]=="10800.00"
    assert r["ibs_cbs"]["valor"] is None and r["taxas"]["administracao"]["percentual_aa"]=="0.90"
    r=client.post("/simulacoes/venda-fii",json=INPUT|{"despesas_venda":"30.00"}).json()
    assert r["valores_brl"]["ir_bruto_estimado"]=="194.00"
    r=client.post("/simulacoes/venda-fii",json=INPUT|{"valor_bruto_venda":"9500.00"}).json()
    assert r["valores_brl"]["ir_bruto_estimado"]=="0.00" and r["valores_brl"]["ganho_ou_perda"]=="-500.00"


def test_resgate_amortizacao_e_valores_invalidos():
    for dados in ({"operacao":"resgate"},{"operacao":"amortizacao"},{"despesas_venda":"11100"},{"ticker":"ABCD11"},{"valor_bruto_venda":"0"},{"custo_total_aquisicao":"-1"}):
        assert client.post("/simulacoes/venda-fii",json=INPUT|dados).status_code==422


def test_demo_e_swagger():
    assert client.get("/",follow_redirects=False).headers["location"]=="/painel"
    assert "Simule uma venda" in client.get("/demo").text
    assert client.get("/docs").status_code==200


def test_busca_cnpj_e_prefixo_com_filtro_de_ativos():
    cancelado=OUTRO|{"situacao":"Cancelado"}
    with patch("ativos.obter_snapshot",return_value=(({"97521225000125":[FII],"10397614000102":[cancelado]},"teste",None),False)):
        r=client.get("/fundos/busca",params={"nome":"97.521.225/0001-25","somente_ativos":True}).json()
        assert r["total"]==1 and r["resultados"][0]["ticker_verificado"]=="MXRF11"
        r=client.get("/fundos/busca",params={"nome":"Maxi Re","somente_ativos":True}).json()
        assert r["total"]==1 and r["resultados"][0]["cnpj"]==CNPJ


def test_hglg11_nao_herda_taxas_e_simulacao_do_mxrf11():
    with patch("ativos.consultar",return_value={"registros_cvm":[]}):
        r=client.get("/ativos/HGLG11")
    assert r.status_code==200 and r.json()["taxas"] is None
    assert r.json()["ativo"]["cnpj"]=="11728688000147"
    assert client.post("/simulacoes/venda-fii",json=INPUT|{"ticker":"HGLG11"}).status_code==422
