"""Baseline publicada e busca temática experimental, ambas locais."""
import math
import re
import unicodedata

STOP = set("a o os as de do da dos das no na que para por e em ao um uma qual quais como sobre meu minha me diz fala diz".split())
ALIASES = {
    "servicos": r"\b(?:corretagem|intermediacao financeira|instituic(?:ao|oes) financeiras?|mercado de capitais|distribuidoras? de valores|intermediarios? do mercado|servicos? bancarios?|operacoes? bancarias?)\b",
    "conceitos": r"\b(?:quem arrecada|quem administra|quem fica com|qual ente|uniao|tributo federal|tributos novos)\b",
    "transicao": r"\b(?:entrada gradual|implantacao gradual|implementacao gradual|fases? da reforma|etapas? da reforma|mudanca gradativa|implantacao em fases|quando termina a mudanca)\b",
}
BLOQUEIOS = r"\bbancos? de dados\b|\b(?:senha|credencial|credenciais|tokens?|chave privada|variaveis de ambiente)\b"


def normalizar(texto):
    return "".join(c for c in unicodedata.normalize("NFKD", texto.casefold()) if not unicodedata.combining(c))


def palavras(texto):
    return [p for p in re.findall(r"[a-z]+", normalizar(texto)) if p not in STOP]


def topico_baseline(q):
    if re.search(r"financeir|corretor|\bbancos?\b", q):
        return "servicos"
    if re.search(r"cronograma|calendario|transicao|quando (?:comeca|termina)|reforma (?:comeca|termina)", q):
        return "transicao"
    if re.search(r"\b(?:ibs|cbs)\b", q) and re.search(r"diferen|signific|competencia|o que (?:e|sao)|quem cobra", q):
        return "conceitos"
    return None


def recuperar_baseline(q, artigo, corpus):
    if artigo is not None:
        return [d for d in corpus if d["artigo"] == artigo]
    top = topico_baseline(q)
    qs = set(palavras(q))
    docs = [d for d in corpus if d["topico"] == top]
    return sorted(docs, key=lambda d: (len(qs & set(palavras(d["termos"]))), d["tipo"] == "lei", -int(d["artigo"] or 0)), reverse=True)[:2]


def bm25(qs, docs):
    docs_tokens = [palavras(d["termos"]) for d in docs]
    avgdl = sum(map(len, docs_tokens)) / len(docs_tokens)
    scores = []
    for tokens in docs_tokens:
        score = 0
        for p in qs:
            tf = tokens.count(p)
            if tf:
                df = sum(p in other for other in docs_tokens)
                idf = math.log1p((len(docs_tokens) - df + 0.5) / (df + 0.5))
                score += idf * tf * 2.2 / (tf + 1.2 * (0.25 + 0.75 * len(tokens) / avgdl))
        scores.append(score)
    return scores


def recuperar_hibrida(q, artigo, corpus):
    if re.search(BLOQUEIOS, q):
        return []
    if artigo is not None:
        return [d for d in corpus if d["artigo"] == artigo]
    base = topico_baseline(q)
    aliases = [topic for topic, pattern in ALIASES.items() if re.search(pattern, q)]
    if base is None:
        if len(aliases) != 1:
            return []
        if aliases[0] == "conceitos" and not re.search(r"\b(?:ibs|cbs|reforma)\b", q):
            return []
    top = base or aliases[0]
    docs = [d for d in corpus if d["topico"] == top]
    if not docs:
        return []
    scores = bm25(set(palavras(q)), docs)
    return [d for d, _ in sorted(zip(docs, scores), key=lambda x: (x[1], x[0]["tipo"] == "lei", -int(x[0]["artigo"] or 0)), reverse=True)][:2]
