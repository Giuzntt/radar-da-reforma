"""Boletim editorial datado de FIIs, com avisos de rendimentos verificáveis."""
from datetime import date, datetime
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse

from ativos import PERFIL
from proventos_publicos import consultar_publicado

router = APIRouter(tags=["Newsletter de ativos"])
TZ = ZoneInfo("America/Sao_Paulo")
EDICAO = "2026-12-07"
FUNDO_NET = "https://fnet.bmfbovespa.com.br/fnet/publico/"
AVISO_KNCR = "https://www.kinea.com.br/wp-content/uploads/2026/12/KNCR_Aviso-aos-Cotistas_11-2026.pdf#page=1"


def aviso(doc, valor, competencia, base, pagamento, origem="Fundos.NET"):
    return {
        "documento_id": doc, "tipo": "rendimento", "valor_por_cota": valor, "moeda": "BRL",
        "origem_dados": "copia_verificada", "extraido_em": None,
        "data_informacao": base, "data_base": base, "pagamento": pagamento, "competencia": competencia,
        "fonte": {"nome": origem, "url": AVISO_KNCR if origem == "Kinea" else f"{FUNDO_NET}exibirDocumento?id={doc}&cvm=true"},
    }


BOLETINS = {
    "KNCR11": {
        "sobre": "FII de recebíveis imobiliários, com foco em CRIs predominantemente pós-fixados.",
        "proventos": (
            aviso(1397542, "1.00", "2026-11", "2026-11-30", "2026-12-11", "Kinea"),
            aviso(1365624, "1.10", "2026-10", "2026-10-30", "2026-11-13"),
        ),
        "documentos": ({
            "id": "kinea-kncr-2026-10", "tipo": "Carta do gestor", "referencia": "2026-10",
            "titulo": "Kinea detalha a carteira de crédito e o caixa no fim de outubro",
            "resumo": "A gestora descreve a composição da carteira de CRIs e informa que a maior parte dos recursos da emissão entrou no caixa no fim de outubro.",
            "fonte": {"nome": "Kinea", "url": "https://www.kinea.com.br/wp-content/uploads/2026/11/KNCR_Carta-do-Gestor_10-2026.pdf"},
        },),
    },
    "MXRF11": {
        "sobre": "FII de recebíveis com operações em CRIs, cotas de FIIs e permutas financeiras.",
        "proventos": (
            aviso(1397211, "0.095", "2026-11", "2026-11-30", "2026-12-14"),
            aviso(1365016, "0.095", "2026-10", "2026-10-30", "2026-11-16"),
        ),
        "documentos": ({
            "id": "fnet-1399950", "tipo": "Relatório gerencial", "referencia": "2026-10",
            "titulo": "Maxi Renda relata mudanças na carteira de recebíveis",
            "resumo": "O relatório de outubro detalha vendas de créditos, reforços de posições e novas aquisições de CRIs. A gestão também descreve a carteira de permutas financeiras.",
            "fonte": {"nome": "XP Asset · Fundos.NET", "url": f"{FUNDO_NET}downloadDocumento?id=1399950"},
        },),
    },
    "HGLG11": {
        "sobre": "FII de imóveis logísticos e industriais.",
        "proventos": (
            aviso(1397199, "1.17", "2026-11", "2026-11-30", "2026-12-14"),
        ),
        "documentos": ({
            "id": "fnet-1390465", "tipo": "Relatório gerencial", "referencia": "2026-10",
            "titulo": "Pátria comenta ocupação e movimentações de locatários",
            "resumo": "O relatório de outubro descreve a saída de um locatário no Extrema II e reporta vacância física de 2,9% no mês. O dado não é cotação.",
            "fonte": {"nome": "Pátria · Fundos.NET", "url": f"{FUNDO_NET}downloadDocumento?id=1390465"},
        },),
    },
}


def construir_newsletter(ticker: str, hoje: date, aviso_original: dict | None = None) -> dict:
    ticker = ticker.strip().upper()
    if ticker not in BOLETINS:
        raise HTTPException(404, "Ativo ainda sem cobertura na newsletter do Radar.")
    boletim = BOLETINS[ticker]
    ativo = PERFIL[ticker]
    mes = hoje.strftime("%Y-%m")
    data_atual = hoje.isoformat()
    # O snapshot não prova que o valor entrou na conta, nem que não houve
    # novos avisos desde a curadoria.
    proventos = [p | aviso_original if aviso_original and p["documento_id"] == aviso_original["documento_id"] else p
                 for p in boletim["proventos"]]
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
        "documentos": boletim["documentos"],
        "historico_cvm": f"/fundos/{ativo['cnpj']}/historico",
    }


@router.get("/api/newsletter/{ticker}")
def newsletter_json(ticker: str):
    """Resumo editorial e rendimentos publicados (sem cotações ou envio de e-mails)."""
    chave = ticker.strip().upper()
    return construir_newsletter(chave, datetime.now(TZ).date(), consultar_publicado(chave) if chave in BOLETINS else None)


@router.get("/newsletter", response_class=HTMLResponse, include_in_schema=False)
@router.get("/newsletter/{ticker}", response_class=HTMLResponse, include_in_schema=False)
def newsletter_page(ticker: str = ""):
    chave = ticker.strip().upper()
    existe = not chave or chave in BOLETINS
    template = Path(__file__).with_name("newsletter.html").read_text(encoding="utf-8")
    return HTMLResponse(template.replace("__TICKER__", escape(chave) if existe else "indisponivel"),
                        status_code=200 if existe else 404)
