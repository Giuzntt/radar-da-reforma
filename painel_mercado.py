"""Agenda curada e pregão previsto. Nenhum feed de status intradiário."""
from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from fontes_aprovadas import DOCUMENTOS_HGLG, fonte_aprovada

router = APIRouter(prefix="/radar", tags=["Painel Radar"])
SAO_PAULO = ZoneInfo("America/Sao_Paulo")
GRADE = "https://www.b3.com.br/data/files/BE/16/C1/59/2F881A10F75B881AAC094EA8/OC%20055-2026-VNC%20NOVOS%20HORARIOS%20DE%20NEGOCIACAO_PT.pdf#page=7"
CALENDARIO = "https://b3.com.br/pt_br/noticias/confira-o-funcionamento-da-b3-nos-feriados-de-natal-e-ano-novo.htm"
# Recorte revisado para a POC. Datas sem calendário revisado nunca são inferidas.
INICIO, FIM = date(2026, 12, 1), date(2026, 12, 31)
SEM_SESSAO = {date(2026, 12, d) for d in (24, 25, 31)}
EVENTOS = (
    {
        "id": "doc-hglg11-gestora",
        "ativo": "HGLG11",
        "tipo": "Documentos da gestora",
        "titulo": "Documentos do HGLG11",
        "descricao": "Índice oficial da Pátria com relatórios, rendimentos e comunicados.",
        "referencia": None,
        "origem": "Pátria",
        "url": DOCUMENTOS_HGLG,
        "natureza": "oficial",
    },
    {
        "id": "demo-fii-consulta",
        "ativo": "DEMA11",
        "tipo": "Consulta de cotistas",
        "titulo": "Consulta de cotistas",
        "descricao": "Exemplo fictício de como um prazo de revisão aparece para o assessor. Não é votação real.",
        "referencia": "2026-12-10",
        "origem": "Cenário sintético",
        "url": None,
        "natureza": "simulado",
    },
    {
        "id": "demo-acao-desdobramento",
        "ativo": "DEMO3",
        "tipo": "Evento societário",
        "titulo": "Desdobramento de ações",
        "descricao": "Exemplo fictício de um evento para conferir posição e preço médio. Não representa um ativo real.",
        "referencia": "2026-12-15",
        "origem": "Cenário sintético",
        "url": None,
        "natureza": "simulado",
    },
)


def estado_previsto(agora: datetime) -> dict:
    local = agora.astimezone(SAO_PAULO)
    dia = local.date()
    minuto = local.hour * 60 + local.minute
    if not INICIO <= dia <= FIM:
        estado, rotulo = "indisponivel", "Calendário não validado"
    elif dia.weekday() >= 5 or dia in SEM_SESSAO:
        estado, rotulo = "fechado", "Sem sessão prevista"
    elif 585 <= minuto < 600:
        estado, rotulo = "pre_abertura", "Pré-abertura prevista"
    elif 600 <= minuto < 1075:
        estado, rotulo = "aberto", "Pregão previsto aberto"
    elif 1075 <= minuto < 1080:
        estado, rotulo = "fechamento", "Leilão de fechamento previsto"
    else:
        estado, rotulo = "fechado", "Pregão regular previsto fechado"
    return {
        "status": estado, "rotulo": rotulo, "observado_em": local.isoformat(timespec="seconds"),
        "fuso": "America/Sao_Paulo", "grade": GRADE, "calendario": CALENDARIO,
        "cobertura_ate": FIM.isoformat(), "tempo_real": False,
    }


@router.get("/pregao")
def pregao():
    return estado_previsto(datetime.now(SAO_PAULO))


@router.get("/eventos")
def eventos():
    return {"modo": "curadoria", "verificado_em": "2026-12-07", "eventos": [e for e in EVENTOS if not e["url"] or fonte_aprovada(e["url"])]}
