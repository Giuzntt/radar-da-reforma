"""Adapter for one synthetic operation using Receita Federal's regular-regime calculator."""
import hashlib
import json
import os
import re
from datetime import datetime, timezone
from threading import Lock
from time import monotonic
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict

router = APIRouter(tags=["Calculadora da Receita"])
REPO = "https://github.com/ReceitaFederal/calculadora-rtc-regime-regular"
REVISAO = "354241487cc78173aa4836084b4a29c4da29d353"
EXEMPLO = f"{REPO}/blob/{REVISAO}/docs/exemplos.md"
CAMINHO = "/api/calculadora/regime-geral"
BASE_OFICIAL = "https://piloto-cbs.tributos.gov.br/servico/calculadora-consumo"
URL_OFICIAL = BASE_OFICIAL + CAMINHO
SNAPSHOT = Path(__file__).with_name("rtc_snapshot.json")
LIMITE_RESPOSTA = 256 * 1024
TTL_CACHE_SEGUNDOS = 900
ESPERA_FALHA_SEGUNDOS = 60
_lock = Lock()
_cache = None
ENTRADA = {
    "id": "radar-demo-educacao",
    "versao": "1.0.0",
    "dhFatoGerador": "2027-03-10T10:00:00-03:00",
    "municipio": 4314902,
    "uf": "RS",
    "itens": [{
        "numero": 1,
        "nbs": "122011200",
        "cst": "200",
        "cClassTrib": "200028",
        "baseCalculo": 1200,
        "aliquotasNominais": {"cbs": 8.8, "ibsEstadual": 0.05, "ibsMunicipal": 0.05},
    }],
}
AVISO = (
    "Exemplo fictício de serviço de educação no regime regular, com alíquotas "
    "nominais hipotéticas fornecidas à calculadora. Não representa alíquotas oficiais de "
    "2027 e não se aplica a IR, venda, resgate ou rendimento de cotas de fundos."
)


class CorpoDemo(BaseModel):
    """A operação é fixa: não são aceitos dados de contribuinte."""
    model_config = ConfigDict(extra="forbid")


class SemRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _url_motor(url):
    """O destino é configurado pelo operador, nunca pelo corpo da requisição."""
    if url.rstrip("/") == BASE_OFICIAL:
        return URL_OFICIAL
    u = urlsplit(url)
    if (not u.hostname or u.username is not None or u.password is not None or u.query or u.fragment
        or u.path not in ("", "/")
        or u.scheme not in {"http", "https"}
        or (u.scheme == "http" and u.hostname not in {"127.0.0.1", "::1", "localhost"})):
        raise ValueError("Endereço do motor inválido")
    return url.rstrip("/") + CAMINHO


def _valor(value):
    if value is None:
        return None
    s = str(value)
    if not re.fullmatch(r"-?\d{1,19}(?:\.\d{1,10})?", s):
        raise ValueError("Valor fora do formato do motor")
    return s


def _resumir(resultado):
    item = resultado["objetos"][0]
    if len(resultado["objetos"]) != 1:
        raise ValueError("Quantidade de itens divergente")
    trib = item["tribCalc"]
    grupo = trib["IBSCBS"]["gIBSCBS"]
    base = _valor(grupo["vBC"])
    cbs = _valor(grupo["gCBS"]["vCBS"])
    ibs = _valor(grupo["vIBS"])
    if None in (base, cbs, ibs):
        raise ValueError("Resposta do motor incompleta")
    return {
        "base_calculo": base,
        "cbs": cbs,
        "ibs": ibs,
        "imposto_seletivo": _valor((trib.get("IS") or {}).get("vIS")),
    }


def _versao(valor):
    # Nunca divulga campos arbitrários vindos do upstream.
    return valor if isinstance(valor, str) and re.fullmatch(r"[a-zA-Z0-9._+:-]{1,60}", valor) else None


def _chamar_motor(base_url, entrada=ENTRADA, *, timeout=None):
    req = Request(
        _url_motor(base_url),
        data=json.dumps(entrada, ensure_ascii=False).encode("utf-8"),
        method="POST",
        headers={"Content-Type": "application/json", "Accept": "application/json"},
    )
    with build_opener(SemRedirect).open(req, timeout=timeout if timeout is not None else (6 if base_url.rstrip("/") == BASE_OFICIAL else 25)) as response:
        if response.headers.get_content_type() != "application/json":
            raise ValueError("Tipo de resposta inesperado")
        data = response.read(LIMITE_RESPOSTA + 1)
        if len(data) > LIMITE_RESPOSTA:
            raise ValueError("Resposta do motor muito grande")
        return (
            json.loads(data),
            _versao(response.headers.get("X-CALC-APP-VERSION")),
            _versao(response.headers.get("X-CALC-DB-VERSION")),
            _versao(response.headers.get("x-warning-dados-simulados")),
        )


def _hash_resultado(resultado):
    canonico = json.dumps(resultado, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonico.encode("utf-8")).hexdigest()


def _snapshot():
    dado = json.loads(SNAPSHOT.read_text(encoding="utf-8"))
    if (dado["entrada"] != ENTRADA or dado["revisao_exemplo"] != REVISAO
        or dado["proveniencia"] != "POST HTTPS no ambiente oficial da Receita Federal"
        or dado["url_motor"] != URL_OFICIAL
        or dado["sha256_resultado_canonico"] != _hash_resultado(dado["resultado"])
        or dado["status_upstream"] != 200
        or not dado.get("capturado_em") or not dado.get("versao_motor")):
        raise ValueError("Proveniência inválida")
    _resumir(dado["resultado"])
    return dado


def _saidas_publicas(resultado):
    # O contrato publica apenas itens/totais do exemplo, não metadados da operação.
    return {key: resultado[key] for key in ("objetos", "total") if key in resultado}


def _online(base):
    global _cache
    with _lock:
        agora = monotonic()
        if _cache is not None and _cache[0] == base and agora < _cache[1]:
            return _cache[2], False
        try:
            resultado, versao_motor, versao_base, aviso_motor = _chamar_motor(base)
            resumo = _resumir(resultado)
            resposta = {
                "status": "ok", "versao_motor": versao_motor, "versao_base": versao_base,
                "origem_motor": "piloto_oficial_rfb" if base.rstrip("/") == BASE_OFICIAL else "instancia_configurada",
                "capturado_em": datetime.now(timezone.utc).isoformat(),
                "fonte": EXEMPLO, "entrada": ENTRADA, "resultado": _saidas_publicas(resultado),
                "resumo": resumo, "aviso_motor": aviso_motor,
            }
            _cache = (base, monotonic() + TTL_CACHE_SEGUNDOS, resposta)
            return resposta, True
        except (OSError, HTTPError, URLError, ValueError, KeyError, IndexError, TypeError):
            _cache = (base, monotonic() + ESPERA_FALHA_SEGUNDOS, None)
            return None, False


@router.post("/rtc/regime-geral/demo")
def calcular_demo(corpo: CorpoDemo | None = None):  # noqa: ARG001, somente objeto vazio permitido
    """Execute um exemplo fixo de IBS/CBS ou reveja um resultado anterior identificado."""
    base = os.getenv("RTC_ENGINE_URL", "").strip() or BASE_OFICIAL
    online, novo = _online(base)
    if online is not None:
        return {
            **online,
            "modo": "motor_online" if novo else "cache_motor_online",
            "aviso": AVISO + ("" if novo else " Resultado temporário de chamada anterior ao motor; não houve nova execução."),
            "executado_nesta_requisicao": novo,
        }
    try:
        salvo = _snapshot()
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        raise HTTPException(status_code=503, detail="Motor oficial indisponível; nenhuma conta foi estimada pelo Radar.") from None
    resultado = salvo["resultado"]
    return {
        "status": "ok", "modo": "snapshot_motor_oficial", "versao_motor": salvo["versao_motor"],
        "versao_base": salvo.get("versao_base"), "origem_motor": "piloto_oficial_rfb",
        "revisao_exemplo": salvo["revisao_exemplo"],
        "capturado_em": salvo["capturado_em"], "fonte": EXEMPLO, "entrada": ENTRADA,
        "resultado": _saidas_publicas(resultado), "resumo": _resumir(resultado),
        "aviso": AVISO + " Motor indisponível nesta instância. Resultado registrado anteriormente no piloto oficial; não é cálculo ao vivo.",
        "aviso_motor": salvo.get("aviso_motor"), "executado_nesta_requisicao": False,
    }
