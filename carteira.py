"""Cenários de carteira e, separadamente, de serviços não financeiros no regime regular."""
import os
from datetime import date
from decimal import Decimal
from threading import BoundedSemaphore
from typing import Annotated, Literal
from urllib.error import HTTPError

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

from projecao import moeda
from rtc import _chamar_motor, _resumir

router = APIRouter(tags=["Simulação de carteira"])
FORK = "https://calculadora-rtc-regime-regular-beta.vercel.app"
FONTE = "https://github.com/Giuzntt/calculadora-rtc-regime-regular"
LEI = "https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214compilado.htm"
NOTA = ("O Radar não calcula IBS ou CBS sobre o valor aportado, a venda ou o rendimento do ativo. "
        "O motor só simula a operação não financeira declarada no regime regular; "
        "administração, gestão e outros serviços financeiros exigem análise no regime próprio.")
_SLOTS = BoundedSemaphore(2)
# A primeira chamada pode pegar o container Java ainda iniciando.
TIMEOUT_MOTOR_CARTEIRA = 40
Dinheiro = Annotated[Decimal, Field(ge=0, le=50_000_000, max_digits=10, decimal_places=2)]
Taxa = Annotated[Decimal, Field(ge=0, le=100, max_digits=7, decimal_places=4)]


class AtivoCenario(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    nome: Annotated[str, StringConstraints(min_length=1, max_length=64)]
    aporte_inicial: Dinheiro
    reforco_mensal: Dinheiro = Decimal(0)
    base_servico: Dinheiro | None = None

    @field_validator("nome")
    @classmethod
    def limitar_rotulo(cls, nome):
        if not all(c.isalnum() or c in " -+./&()" for c in nome):
            raise ValueError("Use apenas o ticker ou nome público do ativo.")
        return nome


class ServicoRegular(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    data: date
    municipio: Annotated[int, Field(ge=1000000, le=9999999, strict=True)]
    uf: Literal["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"]
    nbs: Annotated[str, StringConstraints(pattern=r"^1[0-9]{8}$")]
    cst: Annotated[str, StringConstraints(pattern=r"^[0-9]{3}$")]
    cclass_trib: Annotated[str, StringConstraints(pattern=r"^[0-9]{6}$")]
    cbs: Taxa
    ibs_estadual: Taxa
    ibs_municipal: Taxa
    regime_regular_confirmado: Literal[True]

    @model_validator(mode="after")
    def restringir_escopo(self):
        if self.nbs.startswith("109"):
            raise ValueError("Esta simulação não aceita NBS de serviços financeiros.")
        if not self.cclass_trib.startswith(self.cst):
            raise ValueError("O cClassTrib precisa corresponder ao CST informado.")
        if not 2026 <= self.data.year <= 2099:
            raise ValueError("Informe uma data de cenário entre 2026 e 2099.")
        return self


class CarteiraCenario(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ativos: Annotated[list[AtivoCenario], Field(min_length=1, max_length=8)]
    meses: Annotated[int, Field(ge=1, le=360, strict=True)]
    servico: ServicoRegular | None = None

    @model_validator(mode="after")
    def conferir(self):
        if not any(a.aporte_inicial or a.reforco_mensal for a in self.ativos):
            raise ValueError("Informe algum aporte inicial ou mensal maior que zero.")
        if any(a.base_servico for a in self.ativos) != (self.servico is not None):
            raise ValueError("Informe o cenário de serviço junto com uma base separada positiva, ou deixe os dois em branco.")
        return self


def _enviar(s, bases):
    """Somente números fiscais são enviados, sem ticker, carteira ou dados pessoais."""
    entrada = {
        "id": "radar-carteira-cenario", "versao": "1.0.0",
        "dhFatoGerador": f"{s.data.isoformat()}T12:00:00-03:00", "municipio": s.municipio, "uf": s.uf,
        "itens": [{
            "numero": i, "nbs": s.nbs, "cst": s.cst, "cClassTrib": s.cclass_trib, "baseCalculo": float(base),
            "aliquotasNominais": {"cbs": float(s.cbs), "ibsEstadual": float(s.ibs_estadual),
                                  "ibsMunicipal": float(s.ibs_municipal)},
        } for i, base in bases],
    }
    base_url = os.getenv("RTC_CARTEIRA_ENGINE_URL", "").strip() or FORK
    if not _SLOTS.acquire(blocking=False):
        raise OSError("Limite de consultas simultâneas")
    try:
        resultado, versao, _, _ = _chamar_motor(base_url, entrada, timeout=TIMEOUT_MOTOR_CARTEIRA)
        objetos = resultado["objetos"]
        if len(objetos) != len(bases) or {item["nObj"] for item in objetos} != {i for i, _ in bases}:
            raise ValueError("Itens divergentes no retorno")
        saida = {item["nObj"]: _resumir({"objetos": [item]}) for item in objetos}
        for i, base in bases:
            if Decimal(saida[i]["base_calculo"]) != base or any(Decimal(saida[i][k]) < 0 for k in ("ibs", "cbs")):
                raise ValueError("Base ou valores incompatíveis com o cenário")
        return saida, versao
    finally:
        _SLOTS.release()


@router.post("/carteiras/simulacao")
def simular_carteira(entrada: CarteiraCenario):
    """Carteira hipotética; IBS/CBS somente para uma prestação regular separada."""
    aportes = [item.aporte_inicial + entrada.meses * item.reforco_mensal for item in entrada.ativos]
    bases = [(i, item.base_servico) for i, item in enumerate(entrada.ativos, 1) if item.base_servico]
    calculo, versao, status = None, None, "nao_simulado"
    if entrada.servico is not None:
        try:
            calculo, versao = _enviar(entrada.servico, bases)
            status = "calculado"
        except HTTPError as err:
            status = "rejeitado_pelo_motor" if err.code in {400, 404, 422} else "motor_indisponivel"
            err.close()
        except (OSError, ValueError, TypeError, KeyError, IndexError, ArithmeticError):
            status = "motor_indisponivel"
    return {
        "aportes_totais": moeda(sum(aportes, Decimal(0))),
        "linhas": [{"nome": item.nome, "total_aportes": moeda(aportes[i - 1]),
                    "base_servico": moeda(item.base_servico) if item.base_servico else None,
                    "ibs": calculo.get(i, {}).get("ibs") if calculo else None,
                    "cbs": calculo.get(i, {}).get("cbs") if calculo else None}
                   for i, item in enumerate(entrada.ativos, 1)],
        "tributos": {"status": status, "versao_motor": versao, "fonte": FONTE,
                     "ibs": moeda(sum(Decimal(v["ibs"]) for v in calculo.values())) if calculo else None,
                     "cbs": moeda(sum(Decimal(v["cbs"]) for v in calculo.values())) if calculo else None},
        "fonte_legal": LEI,
        "aviso": NOTA + " Alíquotas fornecidas são hipotéticas; não é orientação fiscal.",
    }
