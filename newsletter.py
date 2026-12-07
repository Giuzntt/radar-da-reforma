"""Boletim editorial datado de FIIs, com avisos de rendimentos verificáveis."""
from datetime import date, datetime
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse

from ativos import PERFIL, GESTORA_MXRF
from fontes_aprovadas import DOCUMENTOS_HGLG, fonte_aprovada

router = APIRouter(tags=["Newsletter de ativos"])
TZ = ZoneInfo("America/Sao_Paulo")
EDICAO = "2026-12-07"
AVISO_KNCR = "https://www.kinea.com.br/wp-content/uploads/2026/12/KNCR_Aviso-aos-Cotistas_11-2026.pdf#page=1"


def aviso_kinea():
    return {
        "documento_id": "kinea-kncr-aviso-2026-11", "tipo": "rendimento", "valor_por_cota": "1.00", "moeda": "BRL",
        "origem_dados": "gestora_verificada", "extraido_em": None,
        "data_informacao": "2026-11-30", "data_base": "2026-11-30", "pagamento": "2026-12-11",
        "competencia": "2026-11", "fonte": {"nome": "Kinea", "url": AVISO_KNCR},
    }


BOLETINS = {
    "KNCR11": {
        "sobre": "FII de recebíveis imobiliários, com foco em CRIs predominantemente pós-fixados.",
        "proventos": (aviso_kinea(),),
        "documentos": ({
            "id": "kinea-kncr-2026-10", "tipo": "Carta do gestor", "referencia": "2026-10",
            "titulo": "Kinea detalha a carteira de crédito e o caixa no fim de outubro",
            "resumo": "A gestora descreve a composição da carteira de CRIs e informa que a maior parte dos recursos da emissão entrou no caixa no fim de outubro.",
            "fonte": {"nome": "Kinea", "url": "https://www.kinea.com.br/wp-content/uploads/2026/11/KNCR_Carta-do-Gestor_10-2026.pdf"},
        },),
    },
    "MXRF11": {
        "sobre": "FII de recebíveis com operações em CRIs, cotas de FIIs e permutas financeiras.",
        "proventos": (),
        "documentos": ({
            "id": "xp-mxrf-oficial", "tipo": "Página da gestora", "referencia": None,
            "titulo": "Maxi Renda: informações e documentos oficiais",
            "resumo": "A XP Asset mantém seções de características, relatórios, rendimentos e comunicados. O Radar ainda não verificou o aviso deste mês em uma fonte alternativa aprovada.",
            "fonte": {"nome": "XP Asset", "url": GESTORA_MXRF},
        },),
    },
    "HGLG11": {
        "sobre": "FII de imóveis logísticos e industriais.",
        "proventos": (),
        "documentos": ({
            "id": "patria-hglg-documentos", "tipo": "Página da gestora", "referencia": None,
            "titulo": "HGLG11: documentos no site da Pátria",
            "resumo": "O índice oficial da gestora reúne relatórios, comunicados e rendimentos. O Radar ainda não verificou o aviso deste mês em uma fonte alternativa aprovada.",
            "fonte": {"nome": "Pátria", "url": DOCUMENTOS_HGLG},
        },),
    },
}


def construir_newsletter(ticker: str, hoje: date) -> dict:
    ticker = ticker.strip().upper()
    if ticker not in BOLETINS:
        raise HTTPException(404, "Ativo ainda sem cobertura na newsletter do Radar.")
    boletim = BOLETINS[ticker]
    ativo = PERFIL[ticker]
    mes = hoje.strftime("%Y-%m")
    data_atual = hoje.isoformat()
    # O snapshot não prova que o valor entrou na conta, nem que não houve
    # novos avisos desde a curadoria.
    proventos = [p for p in boletim["proventos"] if fonte_aprovada(p["fonte"]["url"])]
    proventos.sort(key=lambda p: p["pagamento"], reverse=True)
    agenda = [p for p in proventos if p["pagamento"].startswith(mes + "-")]
    futuro = [p for p in agenda if p["pagamento"] >= data_atual]
    destaque = min(futuro, key=lambda p:p["pagamento"]) if futuro else (agenda[0] if agenda else None)
    return {
        "ativo": ativo,
        "sobre": boletim["sobre"],
        "cobertura": {"modo": "curadoria", "verificado_em": EDICAO, "exaustiva": False},
        "agenda": {
            "mes_pagamento": mes,
            "status": "agenda_publicada" if futuro else ("data_passada" if agenda else "sem_anuncio_verificado"),
            "destaque": destaque,
            "pagamentos_no_mes": agenda,
        },
        "proventos": proventos,
        "documentos": [d for d in boletim["documentos"] if fonte_aprovada(d["fonte"]["url"])],
        "historico_cvm": f"/fundos/{ativo['cnpj']}/historico",
    }


@router.get("/api/newsletter/{ticker}")
def newsletter_json(ticker: str):
    """Resumo editorial e rendimentos publicados (sem cotações ou envio de e-mails)."""
    return construir_newsletter(ticker, datetime.now(TZ).date())


@router.get("/newsletter", response_class=HTMLResponse, include_in_schema=False)
@router.get("/newsletter/{ticker}", response_class=HTMLResponse, include_in_schema=False)
def newsletter_page(ticker: str = ""):
    chave = ticker.strip().upper()
    existe = not chave or chave in BOLETINS
    template = Path(__file__).with_name("newsletter.html").read_text(encoding="utf-8")
    return HTMLResponse(template.replace("__TICKER__", escape(chave) if existe else "indisponivel"),
                        status_code=200 if existe else 404)
