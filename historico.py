"""Indicadores do informe mensal da CVM. Não são cotações negociadas."""
import csv
import io
import json
import threading
import time
import zipfile
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException, Query

from fundos import normalizar_cnpj

router = APIRouter(tags=["Histórico de fundos"])
CVM = "https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal"
RAIZ = "https://dados.cvm.gov.br/dados/FII/DOC/INF_MENSAL/DADOS/"
LIMITE_ZIP = 7 * 1024 * 1024
LIMITE_CSV = 16 * 1024 * 1024
TTL = 8 * 60 * 60
_LOCK = threading.Lock()
_CACHE = {}
SNAPSHOT = Path(__file__).with_name("historico_fii_demo.json")


def decimal_cvm(numero):
    try:
        d = Decimal(numero or "")
        return format(d, "f") if d.is_finite() and d > 0 and d.adjusted() < 18 else None
    except InvalidOperation:
        return None


def indexar(raw, ano):
    nome = f"inf_mensal_fii_complemento_{ano}.csv"
    agrupado = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        info = z.getinfo(nome)
        if info.file_size > LIMITE_CSV:
            raise ValueError("Arquivo CVM acima do limite")
        with z.open(info) as f:
            reader = csv.DictReader(io.TextIOWrapper(f, encoding="latin-1"), delimiter=";")
            campos = {"CNPJ_Fundo_Classe","Data_Referencia","Versao","Valor_Patrimonial_Cotas","Patrimonio_Liquido","Total_Numero_Cotistas"}
            if not campos.issubset(reader.fieldnames or []):
                raise ValueError("Formato CVM inesperado")
            for row in reader:
                cnpj = normalizar_cnpj(row["CNPJ_Fundo_Classe"] or "")
                valor = decimal_cvm(row["Valor_Patrimonial_Cotas"])
                if not cnpj or not valor:
                    continue
                try:
                    dt = date.fromisoformat(row["Data_Referencia"]).replace(day=1)
                    versao = int(row["Versao"])
                except (ValueError, TypeError):
                    continue
                if dt.year != ano:
                    continue
                chave = dt.isoformat()
                pontos = agrupado.setdefault(cnpj,{})
                ultimo = pontos.get(chave)
                if ultimo is None or versao >= ultimo["versao"]:
                    total = row["Total_Numero_Cotistas"] or ""
                    pontos[chave] = {"data":chave,"valor":valor,"versao":versao,
                                     "patrimonio_liquido": decimal_cvm(row["Patrimonio_Liquido"]),
                                     "cotistas": int(total) if total.isdigit() and len(total)<12 else None}
    return {c: sorted(p.values(), key=lambda x:x["data"]) for c,p in agrupado.items()}


def dados_ano(ano):
    with _LOCK:
        agora = time.monotonic()
        anterior = _CACHE.get(ano)
        if anterior and agora-anterior[0] < TTL:
            return anterior[1], anterior[2], "consulta_cvm", False
        url = f"{RAIZ}inf_mensal_fii_{ano}.zip"
        try:
            req = Request(url, headers={"User-Agent":"Radar-da-Reforma/0.7"})
            with urlopen(req, timeout=10) as r:
                if r.geturl() != url:
                    raise ValueError("Origem não esperada")
                raw = r.read(LIMITE_ZIP+1)
            if len(raw)>LIMITE_ZIP:
                raise ValueError("ZIP acima do limite")
            ds = indexar(raw, ano)
            if not ds:
                raise ValueError("Não há registros")
            timestamp = datetime.now(timezone.utc).isoformat()
            _CACHE[ano] = (time.monotonic(),ds,timestamp)
            return ds,timestamp,"consulta_cvm",False
        except (OSError, ValueError, KeyError, csv.Error, zipfile.BadZipFile):
            if anterior and agora-anterior[0] < 24*3600:
                return anterior[1],anterior[2],"cache_cvm",True
            snapshot = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
            if snapshot["ano"] == ano:
                return snapshot["fundos"],snapshot["coletado_em"],"snapshot_cvm",True
            raise HTTPException(503,"Não foi possível consultar o informe mensal da CVM para esse ano.") from None


@router.get("/fundos/{cnpj}/historico")
def historico(cnpj:str, ano:int | None = Query(default=None,ge=2024,le=2100)):
    """Valor patrimonial por cota e último informe mensal de FII."""
    identificador = normalizar_cnpj(cnpj)
    if not identificador:
        raise HTTPException(422,"Informe um CNPJ válido.")
    corrente = datetime.now(timezone.utc).year
    ano = ano or corrente
    if ano>corrente:
        raise HTTPException(422,"O ano não pode ser futuro.")
    fundos, coleta, modo, desatualizado = dados_ano(ano)
    lista = fundos.get(identificador,[])
    pontos = [{"data":p["data"],"valor":p["valor"]} for p in lista]
    patrimonio = [{"data":p["data"],"valor":p["patrimonio_liquido"]} for p in lista if p.get("patrimonio_liquido") is not None]
    cotistas = [{"data":p["data"],"valor":p["cotistas"]} for p in lista if p.get("cotistas") is not None]
    ultimo = lista[-1] if lista else None
    return {
        "disponivel":bool(pontos),"cnpj":identificador,"serie":pontos,"serie_patrimonio":patrimonio,"serie_cotistas":cotistas,"metrica":"Valor patrimonial por cota",
        "unidade":"BRL","frequencia":"mensal","ultimo_dado":ultimo["data"] if ultimo else None,
        "ultimo_informe":{k:ultimo[k] for k in ("patrimonio_liquido","cotistas","versao")} if ultimo else None,
        "fonte":CVM,"fonte_arquivo":f"{RAIZ}inf_mensal_fii_{ano}.zip",
        "coletado_em":coleta,"modo":modo,"cache_desatualizado":desatualizado,
        "aviso":("A data indica o mês de referência do informe, não a data de uma negociação. Patrimônio por cota não é cotação, preço de mercado ou retorno total."
                 if pontos else "Não encontrei informe mensal de FII para esse CNPJ e ano na base consultada. A série não cobre outras categorias de fundo."),
    }
