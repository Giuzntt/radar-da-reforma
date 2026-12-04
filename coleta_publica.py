"""Coleta de metadados HTML permitidos; produção serve uma captura datada."""
import argparse
import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.robotparser import RobotFileParser

from fastapi import APIRouter, HTTPException, Response

router = APIRouter(tags=["Fontes públicas"])
AGENTE = "RadarDaReforma/1.0 (+https://github.com/Giuzntt/radar-da-reforma)"
FONTES = (
    ("CVM", "https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal"),
    ("Tesouro Transparente", "https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto"),
)
ARQUIVO = Path(__file__).with_name("coleta_snapshot.json")
LIMITE_HTML = 256 * 1024
LIMITE_ROBOTS = 32 * 1024
LICENCA = "ODbL 1.0"
URL_LICENCA = "https://opendatacommons.org/licenses/odbl/1-0/"
MESES = {nome: i for i, nome in enumerate("janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split(), 1)}


class SemRedirecionar(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _normalizar(s):
    return "".join(c for c in unicodedata.normalize("NFKD", s.casefold()) if not unicodedata.combining(c))


def _data_iso(texto):
    texto = " ".join(_normalizar(texto).split())
    try:
        data = datetime.fromisoformat(texto.replace("z", "+00:00"))
        return data.astimezone(timezone.utc).isoformat() if data.tzinfo else data.date().isoformat()
    except ValueError:
        pass
    m = re.fullmatch(r"(\d{1,2}) de (\w+) de (\d{4}), (\d{2}):(\d{2}) \(utc\)", texto)
    if m:
        dia, mes, ano, hora, minuto = m.groups()
    else:
        m = re.fullmatch(r"(\w+) (\d{1,2}), (\d{4}), (\d{2}):(\d{2}) \(utc\)", texto)
        if not m:
            return None
        mes, dia, ano, hora, minuto = m.groups()
    try:
        return datetime(int(ano), MESES[mes], int(dia), int(hora), int(minuto), tzinfo=timezone.utc).isoformat()
    except (KeyError, ValueError):
        return None


class MetadadosCKAN(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.titulo = ""
        self.atualizado = None
        self._campo = None
        self._linha_label = ""
        self._linha_data = ""
        self._linha_iso = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get("class") or "").split()
        if tag == "h1" and "heading" in classes and not self.titulo:
            self._campo = "titulo"
        elif tag == "tr":
            self._linha_label = ""
            self._linha_data = ""
            self._linha_iso = None
        elif tag == "th" and "dataset-label" in classes:
            self._campo = "label"
        elif tag == "td" and "dataset-details" in classes:
            self._campo = "data"
        elif self._campo == "data" and a.get("data-datetime"):
            self._linha_iso = a["data-datetime"]

    def handle_endtag(self, tag):
        campos = {"h1": "titulo", "th": "label", "td": "data"}
        if self._campo and campos.get(tag) == self._campo:
            self._campo = None
        elif tag == "tr" and _normalizar(self._linha_label).strip() == "ultima atualizacao":
            self.atualizado = _data_iso(self._linha_iso or self._linha_data)

    def handle_data(self, data):
        if self._campo == "titulo":
            self.titulo += data
        elif self._campo == "label":
            self._linha_label += data
        elif self._campo == "data":
            self._linha_data += data


def extrair(html):
    p = MetadadosCKAN()
    p.feed(html)
    p.close()
    titulo = " ".join(p.titulo.split())
    if not titulo or len(titulo) > 200:
        raise ValueError("Título público ausente ou inválido")
    return titulo, p.atualizado


def _url_robots(url):
    p = urlsplit(url)
    return f"{p.scheme}://{p.netloc}/robots.txt"


def _get(url, tipo, limite):
    urls = {u for _, u in FONTES}
    if url not in (urls | {_url_robots(u) for u in urls}):
        raise ValueError("URL fora da lista de fontes")
    req = Request(url, headers={"User-Agent": AGENTE, "Accept": tipo})
    with build_opener(SemRedirecionar).open(req, timeout=8) as r:
        if r.headers.get_content_type() != tipo:
            raise ValueError("Tipo de resposta inesperado")
        raw = r.read(limite + 1)
        if len(raw) > limite:
            raise ValueError("Tamanho máximo excedido")
        return raw.decode(r.headers.get_content_charset() or "utf-8")


def _coletar_fonte(fonte, url, baixar=_get, dormir=time.sleep):
    rp = RobotFileParser()
    rp.set_url(_url_robots(url))
    rp.parse(baixar(_url_robots(url), "text/plain", LIMITE_ROBOTS).splitlines())
    if not rp.can_fetch(AGENTE, url):
        raise PermissionError("Caminho negado pelo robots.txt")
    atraso = rp.crawl_delay(AGENTE)
    # CVM exige 10 s; mesmo sem diretiva, evitar buscar logo após robots.
    dormir(max(10 if fonte == "CVM" else 1, atraso or 0))
    titulo, atualizado = extrair(baixar(url, "text/html", LIMITE_HTML))
    return {
        "fonte": fonte, "titulo": titulo, "url": url, "atualizado_em": atualizado,
        "coletado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "licenca": LICENCA, "url_licenca": URL_LICENCA,
    }


def coletar():
    capturadas = []
    falhas = []
    for fonte, url in FONTES:
        try:
            capturadas.append(_coletar_fonte(fonte, url))
        except (OSError, ValueError, HTTPError) as erro:
            falhas.append({"fonte": fonte, "motivo": type(erro).__name__})
    return {
        "status": "coleta_html" if len(capturadas) == len(FONTES) else "coleta_parcial" if capturadas else "indisponivel",
        "metodo": "metadados_html_publicos",
        "publicacoes": capturadas, "falhas": falhas,
    }


def _ler_captura():
    dado = json.loads(ARQUIVO.read_text(encoding="utf-8"))
    pubs = dado["publicacoes"]
    permitidas = set(FONTES)
    if not isinstance(pubs, list) or not pubs or len(pubs) > len(FONTES):
        raise ValueError("Captura vazia ou inválida")
    for p in pubs:
        if (p["fonte"], p["url"]) not in permitidas or not p["titulo"] or not p["coletado_em"]:
            raise ValueError("Origem ou captura inválida")
    return dado


@router.get("/fontes/publicacoes")
def publicacoes(response: Response):
    """Metadados extraídos das páginas da CVM e do Tesouro em uma coleta explícita."""
    try:
        dado = _ler_captura()
    except (OSError, ValueError, KeyError, TypeError):
        raise HTTPException(status_code=503, detail="Nenhuma captura válida de fontes públicas disponível.") from None
    response.headers["Cache-Control"] = "public, max-age=1800"
    return {
        **dado, "status": "snapshot_verificado", "status_coleta": dado["status"],
        "consulta_ao_vivo": False,
        "observacao": "A data de atualização é a informada pelo catálogo, não a data-base dos dados nem cotação em tempo real.",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--atualizar", action="store_true", help="captura HTML e atualiza o snapshot somente se todas as fontes responderem")
    args = parser.parse_args()
    if not args.atualizar:
        parser.error("use --atualizar para fazer uma coleta explícita")
    resultado = coletar()
    print(json.dumps(resultado, ensure_ascii=False, indent=2))
    if resultado["status"] != "coleta_html":
        raise SystemExit(1)  # preserva a última coleta íntegra
    temporario = ARQUIVO.with_suffix(".tmp")
    temporario.write_text(json.dumps(resultado, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temporario.replace(ARQUIVO)


if __name__ == "__main__":
    main()
