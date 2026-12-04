"""Consulta pública de cadastro e orientação documental, não enquadramento fiscal."""
import csv
import io
import re
import threading
import time
import zipfile
from datetime import datetime, timezone
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException

router = APIRouter(tags=["Fundos de investimento"])
BASE = "https://dados.cvm.gov.br/dataset/fi-cad"
ARQUIVO = "https://dados.cvm.gov.br/dados/FI/CAD/DADOS/registro_fundo_classe.zip"
LEI = "https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm"
CALCULADORA = "https://github.com/ReceitaFederal/calculadora-rtc-regime-regular"
LIMITE_ZIP = 20 * 1024 * 1024
LIMITE_CSV = 80 * 1024 * 1024
TTL = 6 * 60 * 60
_lock = threading.Lock()
_snapshot = None
_atualizado = 0.0


def normalizar_cnpj(valor):
    if not re.fullmatch(r"[A-Za-z0-9./-]{14,18}", valor):
        return None
    canonico = re.sub(r"[./-]", "", valor).upper()
    if not re.fullmatch(r"[A-Z0-9]{12}[0-9]{2}", canonico) or len(set(canonico)) == 1:
        return None
    digitos = [ord(c) - ord("0") for c in canonico[:12]]
    for dv, pesos in zip(canonico[12:], ((5,4,3,2,9,8,7,6,5,4,3,2), (6,5,4,3,2,9,8,7,6,5,4,3,2))):
        resto = sum(v * p for v,p in zip(digitos,pesos)) % 11
        esperado = 0 if resto < 2 else 11-resto
        if int(dv) != esperado:
            return None
        digitos.append(esperado)
    return canonico


def carregar_cadastro(conteudo):
    indice = {}
    fundos = {}
    with zipfile.ZipFile(io.BytesIO(conteudo)) as z:
        for filename, registro, tipo in (
            ("registro_fundo.csv", "fundo", "Tipo_Fundo"),
            ("registro_classe.csv", "classe", "Tipo_Classe"),
        ):
            info = z.getinfo(filename)
            if info.file_size > LIMITE_CSV:
                raise ValueError("CSV excede o limite")
            campo_cnpj = "CNPJ_" + registro.capitalize()
            with z.open(info) as raw:
                reader = csv.DictReader(io.TextIOWrapper(raw, encoding="latin-1"), delimiter=";")
                requeridos = {campo_cnpj, tipo, "Denominacao_Social", "Situacao", "ID_Registro_Fundo"}
                if not requeridos.issubset(reader.fieldnames or []):
                    raise ValueError("Esquema CVM inesperado")
                for row in reader:
                    cnpj = normalizar_cnpj(row[campo_cnpj] or "")
                    if not cnpj:
                        continue
                    id_fundo = row["ID_Registro_Fundo"]
                    selecionado = {
                        "registro": registro, "cnpj": cnpj, "nome": row["Denominacao_Social"],
                        "tipo_cvm": row[tipo], "situacao": row["Situacao"],
                    }
                    if registro == "fundo":
                        fundos[id_fundo] = cnpj
                    else:
                        selecionado["cnpj_fundo"] = fundos.get(id_fundo)
                    indice.setdefault(cnpj, []).append(selecionado)
    if not indice:
        raise ValueError("Cadastro sem registros")
    return indice


def obter_snapshot():
    global _snapshot, _atualizado
    with _lock:
        agora = time.monotonic()
        if _snapshot is not None and agora - _atualizado < TTL:
            return _snapshot, False
        try:
            req = Request(ARQUIVO, headers={"User-Agent": "Radar-da-Reforma/0.4"})
            with urlopen(req, timeout=12) as response:
                if response.geturl() != ARQUIVO:
                    raise ValueError("URL final diferente da fonte esperada")
                data = response.read(LIMITE_ZIP + 1)
                modificacao = response.headers.get("Last-Modified")
            if len(data) > LIMITE_ZIP:
                raise ValueError("ZIP excede o limite")
            indice = carregar_cadastro(data)
            _snapshot = (indice, datetime.now(timezone.utc).isoformat(), modificacao)
            _atualizado = time.monotonic()
            return _snapshot, False
        except (OSError, ValueError, KeyError, zipfile.BadZipFile, csv.Error):
            if _snapshot is not None and agora - _atualizado < 24 * 3600:
                return _snapshot, True
            raise HTTPException(status_code=503, detail="Cadastro público da CVM indisponível nesta consulta.") from None


def artigo(n):
    return f"{LEI}#art{n}"


def explicar_registros(registros):
    tipos = " ".join(r["tipo_cvm"].upper() for r in registros)
    if re.search(r"\b(FII|FIAGRO)\b", tipos):
        contexto = ("Para FII e Fiagro com operações imobiliárias, o art. 26 tem critérios específicos, "
                    "ajustados pela LC 227/2026. O tipo cadastral não prova a operação, a composição dos cotistas "
                    "nem o enquadramento no regime regular.")
    elif re.search(r"\bFIDC\b", tipos):
        contexto = ("Para FIDC e outros fundos que liquidam recebíveis antecipadamente, o art. 26 prevê "
                    "hipóteses específicas ligadas à natureza da operação e à caracterização como entidade de investimento. "
                    "O CNPJ não basta para concluir a incidência.")
    else:
        contexto = ("O art. 26, V e seus parágrafos tratam dos fundos e das exceções. "
                    "A classificação cadastral, sozinha, não determina se o fundo é contribuinte.")
    return {
        "fundo": {"resumo": contexto, "fonte": artigo(26), "enquadramento": "nao_determinado_pelo_cadastro"},
        "prestador": {
            "resumo": "A gestão e a administração de recursos, inclusive de fundos, estão no regime específico de serviços financeiros. Serviços não financeiros prestados ao fundo seguem as regras gerais ou diferenciadas aplicáveis, conforme a operação.",
            "fontes": [artigo(182), artigo(207), artigo(208)],
        },
        "cotista": {
            "resumo": "O art. 209 restringe o aproveitamento de créditos de IBS/CBS pelo fundo e pelos cotistas nas compras do fundo, com exceção para o próprio fundo que seja contribuinte no regime regular, observadas as condições legais. Esta análise não determina IR sobre rendimentos ou resgates.",
            "fonte": artigo(209),
        },
        "calculadora_receita": {
            "repositorio": CALCULADORA,
            "status": "nao_executada",
            "motivo": "A calculadora é do regime regular e recebe dados de uma operação. O cadastro do fundo não fornece os dados nem comprova esse regime. Não usar para estimar IBS/CBS de gestão do fundo sob regime específico.",
        },
    }


@router.get("/fundos/{cnpj}/reforma")
def consultar(cnpj: str):
    """Consulte CNPJ de fundo ou classe (sem pontuação no caminho)."""
    numero = normalizar_cnpj(cnpj)
    if not numero:
        raise HTTPException(status_code=422, detail="Informe um CNPJ válido, de preferência sem pontuação.")
    (indice, coleta, modificacao), cache_desatualizado = obter_snapshot()
    registros = indice.get(numero)
    if not registros:
        raise HTTPException(status_code=404, detail="CNPJ não localizado no cadastro consultado da CVM.")
    return {
        "registros_cvm": registros,
        "cadastro": {"fonte": BASE, "arquivo": ARQUIVO, "coletado_em": coleta, "last_modified": modificacao, "cache_desatualizado": cache_desatualizado},
        "reforma": explicar_registros(registros),
        "aviso": "Consulta documental. Não calcula tributos, confirma vigência específica nem substitui parecer fiscal.",
    }
