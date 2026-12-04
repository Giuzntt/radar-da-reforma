"""Dados públicos: recorte do Tesouro e cadastro de administradores PJ da CVM."""
import csv
import io
import json
import re
import threading
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException, Query

from busca import normalizar
from fundos import normalizar_cnpj

router = APIRouter(tags=["Dados de mercado"])
TESOURO = "https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto"
TESOURO_CSV = "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv"
ADM = "https://dados.cvm.gov.br/dataset/adm_cart-cad"
ADM_ZIP = "https://dados.cvm.gov.br/dados/ADM_CART/CAD/DADOS/cad_adm_cart.zip"
CDA = "https://dados.cvm.gov.br/dataset/fi-doc-cda"
FII_MENSAL = "https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal"
B3_HUB = "https://www.b3.com.br/pt_br/dados/hub-de-dados-publicos/"
B3_DATA = "https://www.b3.com.br/pt_br/market-data-e-indices/servicos-de-dados/up2data/central-de-ajuda/servico-e-arquivos.htm"
ARCHIVE_LIMIT = 3 * 1024 * 1024
ADM_TTL = 6 * 60 * 60
_adm_guard = threading.Lock()
_adm_snapshot = None
_adm_mono = 0.0


@router.get("/fontes")
def fontes_mercado():
    return {"fontes": [
        {"nome": "CVM · cadastro de fundos e classes", "modo": "integrado", "url": "https://dados.cvm.gov.br/dataset/fi-cad", "rota": "/fundos/busca"},
        {"nome": "CVM · administradores de carteira PJ", "modo": "integrado", "url": ADM, "rota": "/carteiras/administradores", "limite": "Cadastro de instituições, não posições de clientes."},
        {"nome": "Tesouro Transparente · taxas e preços", "modo": "snapshot", "url": TESOURO, "rota": "/tesouro/titulos", "limite": "Data-base registrada, não cotação em tempo real."},
        {"nome": "CVM · composição de carteiras de fundos", "modo": "referencia", "url": CDA},
        {"nome": "CVM · informes mensais de FIIs", "modo": "referencia", "url": FII_MENSAL},
        {"nome": "B3 · Hub de Dados Públicos", "modo": "consulta_manual", "url": B3_HUB, "limite": "O Hub veda coleta automatizada."},
        {"nome": "B3 · UP2DATA", "modo": "servico_distinto", "url": B3_DATA, "limite": "Integrações dependem do acesso e da licença do serviço."},
    ]}


@router.get("/tesouro/titulos")
def titulos_tesouro(nome: str | None = Query(default=None, max_length=80)):
    """Última data-base encontrada no CSV oficial processado, não em tempo real."""
    raw = json.loads(Path(__file__).with_name("tesouro_snapshot.json").read_text(encoding="utf-8"))
    titulos = raw["titulos"]
    if nome and (term := normalizar(nome).strip()):
        titulos = [t for t in titulos if term in normalizar(t["titulo"])]
    return {**raw, "fonte": TESOURO, "arquivo_oficial": TESOURO_CSV,
            "modo": "snapshot", "titulos": titulos, "total": len(titulos),
            "aviso": "Taxas e preços de compra da manhã, na data-base. Para papéis indexados, o campo de taxa não representa o retorno total."}


def ler_administradores(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        info = z.getinfo("cad_adm_cart_pj.csv")
        if info.file_size > 5 * 1024 * 1024:
            raise ValueError("CSV acima do limite")
        with z.open(info) as arq:
            rows = csv.DictReader(io.TextIOWrapper(arq, encoding="latin-1"), delimiter=";")
            if not {"CNPJ","DENOM_SOCIAL","SIT","CATEG_REG"}.issubset(rows.fieldnames or []):
                raise ValueError("Esquema CVM inesperado")
            return [
                {"cnpj": cnpj, "nome": row["DENOM_SOCIAL"], "situacao": row["SIT"], "categoria": row["CATEG_REG"]}
                for row in rows if (cnpj := normalizar_cnpj(row["CNPJ"] or ""))
            ]


def obter_administradores():
    global _adm_snapshot, _adm_mono
    with _adm_guard:
        agora = time.monotonic()
        if _adm_snapshot and agora - _adm_mono < ADM_TTL:
            return _adm_snapshot, False
        try:
            req = Request(ADM_ZIP, headers={"User-Agent":"Radar-da-Reforma/0.6"})
            with urlopen(req, timeout=12) as response:
                if response.geturl() != ADM_ZIP:
                    raise ValueError("Redirecionamento fora do endpoint esperado")
                raw = response.read(ARCHIVE_LIMIT + 1)
                last_modified = response.headers.get("Last-Modified")
            if len(raw) > ARCHIVE_LIMIT:
                raise ValueError("ZIP acima do limite")
            rows = ler_administradores(raw)
            if not rows:
                raise ValueError("Cadastro vazio")
            _adm_snapshot = (rows, datetime.now(timezone.utc).isoformat(), last_modified)
            _adm_mono = time.monotonic()
            return _adm_snapshot, False
        except (OSError, ValueError, KeyError, csv.Error, zipfile.BadZipFile):
            if _adm_snapshot and agora - _adm_mono < 24 * 3600:
                return _adm_snapshot, True
            raise HTTPException(503, "O cadastro público da CVM está indisponível nesta consulta.") from None


@router.get("/carteiras/administradores")
def buscar_administradores(nome: str = Query(min_length=2, max_length=80), limite: int = Query(default=12, ge=1, le=30)):
    """Pesquisa administradores de carteira pessoa jurídica por nome ou CNPJ."""
    consulta = normalizar(nome).strip()
    cnpj = normalizar_cnpj(nome)
    tokens = set(re.findall(r"[a-z0-9]+", consulta))
    if not tokens:
        raise HTTPException(422, "Informe nome ou CNPJ.")
    (registros, coleta, modificado), stale = obter_administradores()
    if cnpj:
        encontrados = [r for r in registros if r["cnpj"] == cnpj]
    else:
        encontrados = [r for r in registros if tokens.issubset(re.findall(r"[a-z0-9]+", normalizar(r["nome"])))]
    encontrados.sort(key=lambda r: (r["situacao"] != "EM FUNCIONAMENTO NORMAL", not normalizar(r["nome"]).startswith(consulta), r["nome"]))
    return {"resultados": encontrados[:limite], "total": len(encontrados), "fonte": ADM,
            "coletado_em": coleta, "last_modified": modificado, "cache_desatualizado": stale,
            "aviso": "Cadastro de administradores PJ, sem posições de clientes, dados de contato ou recomendação."}
