import gzip
import json
import re
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import FastAPI, Request
from fastapi.responses import RedirectResponse, HTMLResponse, FileResponse, Response
from pydantic import BaseModel, Field

from busca import normalizar, recuperar_hibrida
from fundos import router as fundos_router
from ativos import router as ativos_router
from mercado import router as mercado_router
from historico import router as historico_router
from rtc import router as rtc_router
from carteira import router as carteira_router
from descoberta import router as descoberta_router
from projecao import router as projecao_router
from coleta_publica import router as coleta_router
from brapi_fii import router as brapi_fii_router
from painel_mercado import router as painel_router
from newsletter import router as newsletter_router

app = FastAPI(
    title="Radar da Reforma",
    version="0.9.4",
    description="POC informativa com corpus oficial curado. Não é orientação fiscal. Não envie dados pessoais.",
)
app.include_router(fundos_router)
app.include_router(ativos_router)
app.include_router(mercado_router)
app.include_router(historico_router)
app.include_router(rtc_router)
app.include_router(carteira_router)
app.include_router(descoberta_router)
app.include_router(projecao_router)
app.include_router(coleta_router)
app.include_router(brapi_fii_router)
app.include_router(painel_router)
app.include_router(newsletter_router)
CORPUS = tuple(json.loads(line) for line in Path(__file__).with_name("corpus.jsonl").read_text(encoding="utf-8").splitlines() if line.strip())
class Pergunta(BaseModel):
    pergunta: str = Field(min_length=3, max_length=800)
    data_referencia: date | None = None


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
    docs = recuperar_hibrida(q, int(artigo[1]) if artigo else None, CORPUS)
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
    return RedirectResponse("/painel", status_code=307)


@app.get("/painel", response_class=HTMLResponse, include_in_schema=False)
def painel():
    return HTMLResponse(Path(__file__).with_name("painel.html").read_text(encoding="utf-8"))


@app.get("/demo", response_class=HTMLResponse, include_in_schema=False)
def demo():
    return HTMLResponse(Path(__file__).with_name("demo.html").read_text(encoding="utf-8"))


@app.get("/health")
def health():
    return {"status":"ok","versao":"0.9.4","fontes":len(CORPUS),"busca":"bm25_com_aliases","modelo_externo":False}


@app.get("/assets/radar.svg", include_in_schema=False)
def radar_icone():
    return FileResponse(Path(__file__).with_name("radar.svg"), media_type="image/svg+xml")


@app.get("/assets/demo.css", include_in_schema=False)
def demo_css():
    return FileResponse(Path(__file__).with_name("demo.css"), media_type="text/css")


@app.get("/assets/chatbot.css", include_in_schema=False)
def chatbot_css():
    return FileResponse(Path(__file__).with_name("chatbot.css"), media_type="text/css")


@app.get("/assets/demo.js", include_in_schema=False)
def demo_js():
    return FileResponse(Path(__file__).with_name("demo.js"), media_type="text/javascript", headers={"Cache-Control":"no-cache"})


@app.get("/como-usar", response_class=HTMLResponse, include_in_schema=False)
def como_usar():
    return HTMLResponse(Path(__file__).with_name("como_usar.html").read_text(encoding="utf-8"))


@app.get("/assets/enhancements.js", include_in_schema=False)
def enhancements_js(request: Request):
    return _javascript(request, "enhancements.js")


@app.get("/assets/painel.js", include_in_schema=False)
def painel_js(request: Request):
    return _javascript(request, "painel.js")


def _javascript(request: Request, nome: str):
    base = Path(__file__).with_name(nome)
    headers = {"Cache-Control":"no-cache","Vary":"Accept-Encoding"}
    compactado = base.with_suffix(".js.gz")
    if compactado.is_file():
        codificacoes = request.headers.get("accept-encoding","").lower().split(",")
        aceita_gzip = any(enc.strip()=="gzip" or (enc.strip().startswith("gzip;") and re.search(r"q=0(?:\.0+)?(?:$|;)",enc) is None)
                          for enc in codificacoes)
        if aceita_gzip:
            return FileResponse(compactado,media_type="text/javascript",headers={**headers,"Content-Encoding":"gzip"})
        return Response(gzip.decompress(compactado.read_bytes()),media_type="text/javascript",headers=headers)
    return FileResponse(base,media_type="text/javascript",headers=headers)
