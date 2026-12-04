import io
import zipfile
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import app
from fundos import carregar_cadastro, normalizar_cnpj

client = TestClient(app)
CNPJ = "12005956000165"


def fixture_publica():
    memoria = io.BytesIO()
    with zipfile.ZipFile(memoria, "w") as z:
        z.writestr("registro_fundo.csv", f"ID_Registro_Fundo;CNPJ_Fundo;Tipo_Fundo;Denominacao_Social;Situacao;Diretor\n1;{CNPJ};FII;Exemplo sintético;Em Funcionamento Normal;Dado omitido\n".encode("latin-1"))
        z.writestr("registro_classe.csv", f"ID_Registro_Fundo;CNPJ_Classe;Tipo_Classe;Denominacao_Social;Situacao\n1;{CNPJ};Classes de Cotas de Fundos FII;Classe teste;Em Funcionamento Normal\n".encode("latin-1"))
    return memoria.getvalue()


def test_registro_e_separacao_legal():
    dados = carregar_cadastro(fixture_publica())
    with patch("fundos.obter_snapshot", return_value=((dados, "data de teste", None), False)):
        response = client.get(f"/fundos/{CNPJ}/reforma")
    assert response.status_code == 200, response.text
    b = response.json()
    assert {row["registro"] for row in b["registros_cvm"]} == {"fundo", "classe"}
    assert b["registros_cvm"][1]["cnpj_fundo"] == CNPJ
    assert "Diretor" not in response.text and "Dado omitido" not in response.text
    assert b["reforma"]["fundo"]["enquadramento"] == "nao_determinado_pelo_cadastro"
    assert "FII" in b["reforma"]["fundo"]["resumo"]
    assert b["reforma"]["calculadora_receita"]["status"] == "nao_executada"
    assert b["reforma"]["cotista"]["fonte"].endswith("#art209")


def test_invalidos_antes_de_acessar_rede():
    with patch("fundos.obter_snapshot") as p:
        assert client.get("/fundos/abc/reforma").status_code == 422
        assert client.get("/fundos/12005956000166/reforma").status_code == 422
        p.assert_not_called()
    assert normalizar_cnpj("12.005.956/0001-65") == CNPJ
    assert normalizar_cnpj("12.ABC.345/01DE-35") == "12ABC34501DE35"


def test_nao_encontrado_e_cvm_fora():
    with patch("fundos.obter_snapshot", return_value=(({}, "data de teste", None), False)):
        assert client.get(f"/fundos/{CNPJ}/reforma").status_code == 404
    with patch("fundos.urlopen", side_effect=OSError("offline")), patch("fundos._snapshot", None):
        assert client.get(f"/fundos/{CNPJ}/reforma").status_code == 503
