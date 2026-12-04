import json
import re
import unicodedata
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import FastAPI
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

app = FastAPI(
    title="Radar da Reforma",
    version="0.2.0",
    description="POC informativa com corpus oficial curado. Não é orientação fiscal. Não envie dados pessoais.",
)
CORPUS = tuple(json.loads(line) for line in Path(__file__).with_name("corpus.jsonl").read_text(encoding="utf-8").splitlines() if line.strip())
STOP = set("a o os as de do da dos das no na que para por e em ao um uma qual quais como sobre meu minha me diz fala diz".split())


class Pergunta(BaseModel):
    pergunta: str = Field(min_length=3, max_length=800)
    data_referencia: date | None = None


def normalizar(texto):
    return "".join(c for c in unicodedata.normalize("NFKD", texto.casefold()) if not unicodedata.combining(c))


def termos(texto):
    return set(re.findall(r"[a-z]+", normalizar(texto))) - STOP


def topico(q):
    if re.search(r"financeir|corretor|\bbancos?\b", q):
        return "servicos"
    if re.search(r"cronograma|calendario|transicao|quando (?:comeca|termina)|reforma (?:comeca|termina)", q):
        return "transicao"
    if re.search(r"\b(?:ibs|cbs)\b", q) and re.search(r"diferen|signific|competencia|o que (?:e|sao)|quem cobra", q):
        return "conceitos"
    return None


def recuperar(q, artigo):
    if artigo is not None:
        return [d for d in CORPUS if d["artigo"] == artigo]
    top = topico(q)
    if top is None:
        return []
    qs = termos(q)
    docs = [d for d in CORPUS if d["topico"] == top]
    return sorted(docs, key=lambda d: (len(qs & termos(d["termos"])), d["tipo"] == "lei", -int(d["artigo"] or 0)), reverse=True)[:2]


def fontes(docs):
    return [{k: d[k] for k in ("id", "tipo", "titulo", "artigo", "url", "evidencia", "coletado_em", "literal")} for d in docs]


@app.post("/perguntar")
def perguntar(entrada: Pergunta):
    q = normalizar(entrada.pergunta)
    anos = sorted({int(a) for a in re.findall(r"\b20\d{2}\b", q)})
    hoje = datetime.now(ZoneInfo("America/Sao_Paulo")).date()
    r = {"data_referencia": entrada.data_referencia or (None if anos else hoje),
         "anos_mencionados": anos, "fontes": [], "versao_base": "2026-12-04"}
    if re.search(r"\b(ir|irpf|irpj|cdb|imposto de renda)\b|\bquanto (?:vou|devo) pagar\b", q):
        return r | {"status":"fora_do_escopo","resposta":"A base cobre consultas informativas de IBS/CBS, não imposto de renda sobre investimentos nem cálculos individuais."}
    artigo = re.search(r"\b(?:artigo|art\.?)\s*(\d+)\b", q)
    docs = recuperar(q, int(artigo[1]) if artigo else None)
    if not docs:
        return r | {"status":"sem_evidencia","resposta":"Não encontrei uma fonte verificada no recorte atual que responda à pergunta."}
    r["fontes"] = fontes(docs)
    temporal = bool(entrada.data_referencia or anos or re.search(r"vigencia|quando|\bvale\b|valer|transicao|em vigor|comeca|aplicacao|mudou", q))
    if (temporal and docs[0]["topico"] == "servicos") or (temporal and (anos or entrada.data_referencia) and docs[0]["topico"] == "transicao"):
        return r | {"status":"sem_evidencia","resposta":"Encontrei material relacionado, mas esta base não confirma a regra para a data ou período consultado."}
    if re.search(r"\baliquota\b|quanto|percentual|credito|base de calculo|obrigat", q):
        return r | {"status":"sem_evidencia","resposta":"A fonte é relacionada, mas o recorte atual não sustenta esse detalhe operacional."}
    return r | {"status":"respondida","resposta":" ".join(d["evidencia"] for d in docs)}


@app.get("/", include_in_schema=False)
def inicio():
    return RedirectResponse("/docs", status_code=307)


@app.get("/health")
def health():
    return {"status":"ok","versao":"0.2.0","fontes":len(CORPUS),"modelo_externo":False}
