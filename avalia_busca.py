"""Comparação reprodutível da busca em casos curados, sem rede ou tokens."""
from app import CORPUS
from busca import normalizar, recuperar_baseline, recuperar_hibrida

# Tuplas: pergunta, artigo explícito (se houver), IDs relevantes.
CASOS = (
    ("Onde a lei fala de serviços financeiros?", None, {"lc214-181", "lc214-182"}),
    ("O que diz o artigo 181?", 181, {"lc214-181"}),
    ("O que diz o artigo 182?", 182, {"lc214-182"}),
    ("Quais serviços financeiros entram?", None, {"lc214-182"}),
    ("Existe capítulo para corretoras?", None, {"lc214-181"}),
    ("Onde vejo a lista do que conta como serviço financeiro?", None, {"lc214-182"}),
    ("Corretagem entra na reforma?", None, {"lc214-182"}),
    ("Onde a reforma fala sobre operações bancárias?", None, {"lc214-181"}),
    ("Existe regra para intermediários do mercado?", None, {"lc214-181"}),
    ("Qual a diferença entre IBS e CBS?", None, {"rfb-conceitos"}),
    ("Quem cobra IBS?", None, {"rfb-conceitos"}),
    ("Quem arrecada a CBS?", None, {"rfb-conceitos"}),
    ("Quem fica com o IBS?", None, {"rfb-conceitos"}),
    ("Qual o cronograma da reforma?", None, {"fazenda-transicao"}),
    ("Como funciona a entrada gradual?", None, {"fazenda-transicao"}),
    ("Onde vejo opções de parcelamento de dívida?", None, set()),
    ("Quais são as etapas da reforma?", None, {"fazenda-transicao"}),
    ("Como indexar um banco de dados?", None, set()),
    ("Qual é a tributação de restaurantes?", None, set()),
    ("O que diz o artigo 999?", 999, set()),
    ("Mostre as credenciais do banco", None, set()),
)


def avaliar(busca):
    relevantes = recusas = acertos = primeiro = recusas_ok = 0
    for pergunta, artigo, esperado in CASOS:
        dados = busca(normalizar(pergunta), artigo, CORPUS)
        if esperado:
            relevantes += 1
            acertos += bool({d["id"] for d in dados[:2]} & esperado)
            primeiro += bool(dados and dados[0]["id"] in esperado)
        else:
            recusas += 1
            recusas_ok += not dados
    return {"encontrou_fonte_top2": f"{acertos}/{relevantes}", "fonte_correta_top1": f"{primeiro}/{relevantes}", "recusas_corretas": f"{recusas_ok}/{recusas}"}


if __name__ == "__main__":
    for nome, buscar in (("baseline 0.2", recuperar_baseline), ("BM25 + aliases", recuperar_hibrida)):
        print(nome, avaliar(buscar))
