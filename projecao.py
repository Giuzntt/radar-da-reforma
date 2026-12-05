"""Projeção hipotética e bruta de aportes, não preço ou ordem do Tesouro."""
from decimal import Decimal, ROUND_HALF_UP, localcontext

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

router = APIRouter(tags=["Dados de mercado"])


class Aportes(BaseModel):
    model_config = ConfigDict(extra="forbid")
    aporte_inicial: Decimal = Field(ge=0, le=50_000_000, max_digits=10, decimal_places=2)
    reforco_mensal: Decimal = Field(default=Decimal(0), ge=0, le=50_000_000, max_digits=10, decimal_places=2)
    meses: int = Field(ge=1, le=360)
    taxa_aa: Decimal = Field(ge=-50, le=100, max_digits=6, decimal_places=3)


def moeda(num):
    return str(num.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


@router.post("/tesouro/simulacao")
def simular_aportes(entrada:Aportes):
    """Simulação matemática, sem precificação, tributos ou taxas do Tesouro."""
    if not entrada.aporte_inicial and not entrada.reforco_mensal:
        raise HTTPException(422,"Informe um aporte inicial ou um reforço mensal acima de zero.")
    with localcontext() as ctx:
        ctx.prec = 45
        fator_mensal = ctx.power(1+entrada.taxa_aa/100, Decimal(1)/12)
        saldo = entrada.aporte_inicial
        percurso = [{"mes":0,"saldo":moeda(saldo)}]
        for mes in range(1,entrada.meses+1):
            saldo = saldo*fator_mensal+entrada.reforco_mensal
            percurso.append({"mes":mes,"saldo":moeda(saldo)})
        aportes = entrada.aporte_inicial + entrada.reforco_mensal*entrada.meses
        taxa_mensal = ((fator_mensal-1)*100).quantize(Decimal("0.000001"),rounding=ROUND_HALF_UP)
        return {
            "montante_bruto":moeda(saldo),"aportes_totais":moeda(aportes),"ganho_bruto":moeda(saldo-aportes),
            "taxa_mensal_percentual":str(taxa_mensal),"percurso":percurso,
            "premissas":{"taxa_aa_percentual":str(entrada.taxa_aa),"reforco":"fim_de_cada_mes","tipo":"taxa_hipotetica_constante"},
            "ibs_cbs":{"status":"nao_calculado","valor":None,"rota_cenario":"/carteiras/simulacao",
                       "motivo":"Aporte e saldo projetado não são base desta calculadora de regime regular. Simule apenas um serviço não financeiro separado, se aplicável."},
            "aviso":"Projeção bruta e hipotética. A taxa foi escolhida por você; não é taxa futura do Tesouro. Não considera IR, IOF, custódia, inflação ou marcação a mercado.",
        }
