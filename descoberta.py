"""Sugestões da busca: catálogo verificado instantâneo, depois cadastros da CVM."""
from functools import lru_cache
import heapq
import re
from typing import Literal

from fastapi import APIRouter, HTTPException, Query

from ativos import PERFIL, POR_CNPJ
from busca import normalizar
from fundos import obter_snapshot

router = APIRouter(tags=["Ativos e simulações"])


@lru_cache(maxsize=131072)
def _nome_em_tokens(nome):
    normalizado = normalizar(nome)
    return normalizado, tuple(re.findall(r"[a-z0-9]+", normalizado))


@router.get("/fundos/sugestoes")
def sugerir(
    q: str = Query(min_length=2, max_length=60),
    limite: int = Query(default=6, ge=1, le=12),
    tipo: Literal["FII","FIAGRO","FIDC","FIF","FIP"] | None = None,
    somente_ativos: bool = False,
):
    """Até seis sugestões por padrão; selecionar uma abre a ficha, não executa operação."""
    consulta = " ".join(normalizar(q.strip()).split())
    pedacos = tuple(re.findall(r"[a-z0-9]+", consulta))
    if len(consulta)<2 or not pedacos:
        raise HTTPException(422,"Digite ao menos dois caracteres válidos.")
    compacto = "".join(pedacos)
    pref = [
        {"ticker_verificado": ticker, "cnpj": a["cnpj"], "nome": a["nome"], "tipo_cvm": a["tipo"], "tipo_rotulo": "Fundo imobiliário" if a["tipo"]=="FII" else a["tipo"],
         "situacao": "Consulte ao abrir", "fonte": a["fonte_identificacao"]}
        for ticker,a in PERFIL.items()
        if len(pedacos)==1 and ticker.lower().startswith(compacto) and (tipo is None or a["tipo"]==tipo) and not somente_ativos
    ]
    if pref:
        # Um ticker previamente verificado não precisa aquecer o download do cadastro da CVM.
        return {"sugestoes":sorted(pref,key=lambda x:(x["ticker_verificado"].lower()!=compacto,x["ticker_verificado"]))[:limite],
                "origem":"catalogo_verificado","cache_desatualizado":False}
    (indice, coleta, _), stale = obter_snapshot()

    def candidatos():
        for cnpj, registros in indice.items():
            melhor = None
            for r in registros:
                if somente_ativos and r["situacao"] != "Em Funcionamento Normal":
                    continue
                if tipo and not re.search(rf"\b{tipo}\b", r["tipo_cvm"], re.I):
                    continue
                ticker_conhecido = POR_CNPJ.get(cnpj)
                tem_ticker = bool(ticker_conhecido and len(pedacos)==1 and ticker_conhecido.lower().startswith(compacto))
                normal, palavras = _nome_em_tokens(r["nome"])
                corresponde = tem_ticker or consulta in normal or all(any(p.startswith(t) for p in palavras) for t in pedacos)
                if not corresponde:
                    continue
                ranking = (not tem_ticker, normal != consulta, r["situacao"]!="Em Funcionamento Normal", not normal.startswith(consulta),
                           r["registro"]!="fundo", len(normal), normal, cnpj)
                if melhor is None or ranking<melhor[0]:
                    melhor = (ranking, {"ticker_verificado": POR_CNPJ.get(cnpj), "cnpj": cnpj, "nome":r["nome"],
                                       "tipo_cvm":r["tipo_cvm"],"tipo_rotulo":"Fundo imobiliário" if re.search(r"\bFII\b",r["tipo_cvm"],re.I) else r["tipo_cvm"],"situacao":r["situacao"]})
            if melhor:
                yield melhor

    topo = heapq.nsmallest(limite,candidatos(),key=lambda t:t[0])
    return {"sugestoes":[data for _,data in topo],"origem":"cvm","coletado_em":coleta,"cache_desatualizado":stale}
