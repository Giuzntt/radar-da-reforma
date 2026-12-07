"""Busca CVM, perfil verificável e simulação educativa de venda em bolsa."""
from decimal import Decimal, ROUND_HALF_UP
import re
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from busca import normalizar
from fundos import consultar, obter_snapshot, normalizar_cnpj, CALCULADORA

router = APIRouter(tags=["Ativos e simulações"])
RELATORIO_MXRF = "https://fnet.bmfbovespa.com.br/fnet/publico/downloadDocumento?id=1399950#page=2"
INFORME_HGLG = "https://fnet.bmfbovespa.com.br/fnet/publico/exibirDocumento?cod_neg=HGLG11&id=1397199"
GESTORA_MXRF = "https://www.xpasset.com.br/fundos/maxi-renda/"
IR_RFB = "https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/pagamento/renda-variavel/fundos-de-investimento-no-brasil"
IR_LEI = "https://www.planalto.gov.br/ccivil_03/leis/l8668.htm#art18"
PERFIL = {
    "MXRF11": {"ticker": "MXRF11", "cnpj": "97521225000125", "nome": "Maxi Renda FII", "tipo": "FII",
               "fonte_identificacao": RELATORIO_MXRF},
    "KNCR11": {"ticker": "KNCR11", "cnpj": "16706958000132", "nome": "Kinea Rendimentos Imobiliários", "tipo": "FII",
               "fonte_identificacao": "https://www.kinea.com.br/wp-content/uploads/2026/12/KNCR_Aviso-aos-Cotistas_11-2026.pdf#page=1"},
    "HGLG11": {"ticker": "HGLG11", "cnpj": "11728688000147", "nome": "Pátria Log FII", "tipo": "FII",
               "fonte_identificacao": INFORME_HGLG},
}
POR_CNPJ = {a["cnpj"]: t for t, a in PERFIL.items()}
CENTAVO = Decimal("0.01")


@router.get("/fundos/busca")
def buscar_fundos(
    nome: str = Query(min_length=2, max_length=80),
    tipo: Literal["FII", "FIAGRO", "FIDC", "FIF", "FIP"] | None = None,
    limite: int = Query(default=12, ge=1, le=30),
    somente_ativos: bool = False,
):
    """Busca por denominação social CVM ou ticker curado; não escolhe pelo investidor."""
    consulta = " ".join(normalizar(nome).split())
    tokens = set(re.findall(r"[a-z0-9]+", consulta))
    if not tokens:
        raise HTTPException(422, "Informe um nome ou ticker válido.")
    ticker = PERFIL.get(consulta.upper())
    cnpj_exato = normalizar_cnpj(nome.strip())
    (indice, coleta, _), desatualizado = obter_snapshot()
    encontrados = []
    alvo = ticker["cnpj"] if ticker else cnpj_exato
    itens = [(alvo, indice.get(alvo, []))] if alvo else indice.items()
    for cnpj, registros in itens:
        correspondencias = []
        for r in registros:
            ativa = r["situacao"] == "Em Funcionamento Normal"
            if somente_ativos and not ativa:
                continue
            if tipo and not re.search(rf"\b{tipo}\b", r["tipo_cvm"], re.I):
                continue
            n = normalizar(r["nome"])
            palavras = set(re.findall(r"[a-z0-9]+", n))
            exatos = tokens.issubset(palavras)
            if not alvo and not exatos and not all(any(p.startswith(t) for p in palavras) for t in tokens):
                continue
            prioridade = (0 if ativa else 1,
                          0 if n == consulta else 1 if n.startswith(consulta) else 2 if consulta in n else 3 if exatos else 4,
                          0 if r["registro"] == "fundo" else 1)
            correspondencias.append((prioridade, r))
        if correspondencias:
            prioridade, r = min(correspondencias, key=lambda p: p[0])
            encontrados.append((prioridade, r["nome"], cnpj, {
                "cnpj": cnpj, "nome": r["nome"], "tipo_cvm": r["tipo_cvm"], "situacao": r["situacao"],
                "registros_disponiveis": sorted({d["registro"] for d in registros}),
                "ticker_verificado": POR_CNPJ.get(cnpj),
            }))
    encontrados.sort(key=lambda x: x[:3])
    return {"total": len(encontrados), "resultados": [r for _, _, _, r in encontrados[:limite]],
            "coletado_em": coleta, "cache_desatualizado": desatualizado}


def taxas_mxrf():
    return {
        "administracao": {
            "percentual_aa": "0.90", "referencia": "Relatório gerencial de outubro de 2026",
            "fonte": RELATORIO_MXRF,
            "tratamento": "Despesa do fundo; não foi deduzida novamente do valor da venda.",
        },
        "resgate": {
            "situacao": "nao_se_aplica_a_venda_em_bolsa",
            "observacao": "Vender a cota em bolsa é diferente de resgate, amortização ou liquidação do fundo.",
            "fonte": GESTORA_MXRF,
        },
        "negociacao": {"situacao": "depende_da_corretora_e_da_operacao", "observacao": "Inclua apenas despesas de venda que você tenha informado."},
    }


@router.get("/ativos/{ticker}")
def consultar_ativo(ticker: str):
    ativo = PERFIL.get(ticker.upper())
    if ativo is None:
        raise HTTPException(404, "Ticker não verificado no catálogo inicial. Use a busca CVM por nome.")
    taxas = taxas_mxrf() if ativo["ticker"] == "MXRF11" else None
    return {"ativo": ativo, "taxas": taxas, **consultar(ativo["cnpj"])}


class VendaFII(BaseModel):
    ticker: str = Field(min_length=4, max_length=10, examples=["MXRF11"])
    operacao: Literal["venda_em_bolsa", "resgate", "amortizacao"] = "venda_em_bolsa"
    perfil: Literal["pessoa_fisica_residente_br"] = "pessoa_fisica_residente_br"
    valor_bruto_venda: Decimal = Field(gt=0, max_digits=13, decimal_places=2, examples=["11000.00"])
    custo_total_aquisicao: Decimal = Field(ge=0, max_digits=13, decimal_places=2, examples=["10000.00"])
    despesas_venda: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=13, decimal_places=2)


def moeda(v):
    return str(v.quantize(CENTAVO, rounding=ROUND_HALF_UP))


@router.post("/simulacoes/venda-fii")
def simular_venda(entrada: VendaFII):
    """Estimativa educacional de IR bruto de uma venda isolada, sem apuração fiscal."""
    ativo = PERFIL.get(entrada.ticker.upper())
    if ativo is None or ativo["ticker"] != "MXRF11":
        raise HTTPException(422, "Nesta POC, a simulação tem fonte validada apenas para MXRF11.")
    if entrada.operacao != "venda_em_bolsa":
        raise HTTPException(422, "Resgate e amortização não são vendas em bolsa. A POC não simula essa operação.")
    if entrada.despesas_venda > entrada.valor_bruto_venda:
        raise HTTPException(422, "Despesas de venda maiores que o valor bruto não são aceitas nesta POC.")
    ganho = entrada.valor_bruto_venda - entrada.despesas_venda - entrada.custo_total_aquisicao
    ir = (max(ganho, Decimal(0)) * Decimal("0.20")).quantize(CENTAVO, rounding=ROUND_HALF_UP)
    return {
        "ativo": ativo, "operacao": entrada.operacao, "perfil": entrada.perfil,
        "valores_brl": {
            "valor_bruto_venda": moeda(entrada.valor_bruto_venda), "custo_total_aquisicao": moeda(entrada.custo_total_aquisicao),
            "despesas_venda": moeda(entrada.despesas_venda), "ganho_ou_perda": moeda(ganho),
            "ir_bruto_estimado": moeda(ir),
            "recebimento_estimado_apos_despesas_e_ir_bruto": moeda(entrada.valor_bruto_venda - entrada.despesas_venda - ir),
        },
        "ir": {"aliquota_percentual": "20.00", "incidencia": "ganho líquido positivo nesta venda", "fontes": [IR_RFB, IR_LEI]},
        "ibs_cbs": {"valor": None, "status": "nao_calculado",
                    "motivo": "A simulação estima o IR do cotista. A calculadora da Receita é para IBS/CBS/IS de operações do regime regular, não para apurar IR sobre venda de cotas.",
                    "calculadora_receita": CALCULADORA, "rota_cenario": "/carteiras/simulacao"},
        "taxas": taxas_mxrf(),
        "limites": ["Simulação educativa, não é DARF nem apuração mensal.",
                    "Use o custo total das cotas vendidas, ajustado por eventos aplicáveis e com os custos de compra pertinentes.",
                    "Não considera compensação de prejuízos, outras operações do mês, IR retido, amortização ou situações especiais."],
        "fontes_verificadas_em": "2026-12-04",
    }
