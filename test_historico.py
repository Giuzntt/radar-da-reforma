import io
import zipfile
from unittest.mock import patch

from fastapi.testclient import TestClient
from app import app
from historico import indexar

client=TestClient(app)
CNPJ="97521225000125"

def test_versao_e_mes_da_cvm():
    b=io.BytesIO()
    with zipfile.ZipFile(b,"w") as z:
        z.writestr("inf_mensal_fii_complemento_2026.csv",
            "CNPJ_Fundo_Classe;Data_Referencia;Versao;Valor_Patrimonial_Cotas;Patrimonio_Liquido;Total_Numero_Cotistas\n"
            "97.521.225/0001-25;2026-10-29;2;9.16;5500.12;500\n"
            "97.521.225/0001-25;2026-10-01;1;9.15;5500.12;490\n"
            "97.521.225/0001-25;2026-09-01;1;9.34;5600.12;490\n")
    i=indexar(b.getvalue(),2026)
    with patch("historico.dados_ano", return_value=(i,"teste","consulta_cvm",False)):
        r=client.get(f"/fundos/{CNPJ}/historico?ano=2026")
        assert r.status_code==200
        d=r.json()
        assert d["serie"]==[{"data":"2026-09-01","valor":"9.34"},{"data":"2026-10-01","valor":"9.16"}]
        assert d["ultimo_informe"]["cotistas"]==500 and d["ultimo_informe"]["versao"]==2
        assert d["serie_patrimonio"][-1]=={"data":"2026-10-01","valor":"5500.12"}
        assert d["serie_cotistas"][-1]=={"data":"2026-10-01","valor":500}
        assert "não é cotação" in d["aviso"]


def test_ausencia_e_validacao_do_historico():
    with patch("historico.dados_ano",return_value=({},"teste","consulta_cvm",False)) as mock:
        assert client.get("/fundos/abc/historico").status_code==422
        assert client.get(f"/fundos/{CNPJ}/historico?ano=2100").status_code==422
        mock.assert_not_called()
        r=client.get("/fundos/27538303000119/historico?ano=2026")
        assert r.status_code==200 and r.json()["disponivel"] is False


def test_snapshot_so_para_ano_e_degrada_com_transparencia():
    with patch("historico._CACHE",{}), patch("historico.urlopen",side_effect=OSError("offline")):
        r=client.get(f"/fundos/{CNPJ}/historico?ano=2026")
        assert r.status_code==200 and r.json()["modo"]=="snapshot_cvm"
        assert r.json()["ultimo_dado"]=="2026-10-01" and r.json()["cache_desatualizado"]
        assert client.get(f"/fundos/{CNPJ}/historico?ano=2025").status_code==503
