"""Extrai somente avisos de rendimentos de documentos oficiais selecionados."""
import re
from datetime import datetime, timezone
from decimal import Decimal
from functools import lru_cache
from html.parser import HTMLParser
from threading import Lock
from time import time
from unicodedata import normalize
from urllib.request import HTTPRedirectHandler, Request, build_opener

HOST_DOCUMENTOS = "https://fnet.bmfbovespa.com.br/fnet/publico/exibirDocumento"
IDENTIDADE = {
    "MXRF11": ("BRMXRFCTF008", "97521225000125", 1397211),
    "KNCR11": ("BRKNCRCTF000", "16706958000132", 1397542),
    "HGLG11": ("BRHGLGCTF004", "11728688000147", 1397199),
}
MAX_BYTES = 128 * 1024
CACHE_SEGUNDOS = 3600
LOCKS = {t: Lock() for t in IDENTIDADE}
MESES = "janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro".split()


class Tabelas(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows, self.row, self.cell = [], None, None

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self.row = []
        elif tag in ("th", "td") and self.row is not None:
            self.cell = []

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)

    def handle_endtag(self, tag):
        if tag in ("th", "td") and self.cell is not None and self.row is not None:
            self.row.append(" ".join("".join(self.cell).split()))
            self.cell = None
        if tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None


def sem_acentos(value):
    return "".join(c for c in normalize("NFD", value.lower()) if not "\u0300" <= c <= "\u036f")


def extrair_aviso(documento: str, ticker: str) -> dict:
    isin, cnpj, _ = IDENTIDADE[ticker]
    parser = Tabelas()
    parser.feed(documento)
    ativo_ok, entrega, cabecalhos, dados = False, None, 0, {}
    cnpjs = set()
    for linha in parser.rows:
        campos = [sem_acentos(c) for c in linha]
        if "cnpj do fundo:" in campos:
            idx = campos.index("cnpj do fundo:")
            if idx + 1 < len(linha):
                cnpjs.add(re.sub(r"\D", "", linha[idx+1]))
        if len(linha) >= 2 and campos[0] == "data da informacao:":
            entrega = linha[1]
        if "codigo isin:" in campos and "codigo de negociacao:" in campos:
            idx_isin = campos.index("codigo isin:")
            idx_ticker = campos.index("codigo de negociacao:")
            ativo_ok = len(linha) >= 6 and linha[idx_isin+1] == isin and linha[idx_ticker+1] == ticker and campos[4:6] == ["rendimento", "amortizacao"]
            cabecalhos += int(ativo_ok)
            continue
        if not ativo_ok or len(linha) < 2:
            continue
        campo = campos[0]
        chave = (
            "data_base" if campo.startswith("data-base") else
            "valor" if campo == "valor do provento (r$/unidade)" else
            "pagamento" if campo == "data do pagamento" else
            "referencia" if campo == "periodo de referencia" else None
        )
        if chave:
            if chave in dados:
                raise ValueError("Aviso tem campo repetido")
            dados[chave] = linha[1]
    if cnpjs != {cnpj} or cabecalhos != 1 or not entrega or set(dados) != {"data_base","valor","pagamento","referencia"}:
        raise ValueError("Aviso sem identidade e campos verificáveis")
    data_base = datetime.strptime(dados["data_base"], "%d/%m/%Y").date()
    pagamento = datetime.strptime(dados["pagamento"], "%d/%m/%Y").date()
    informacao = datetime.strptime(entrega, "%d/%m/%Y").date()
    parts = sem_acentos(dados["referencia"]).replace("-", " ").split()
    if len(parts) not in (1, 2) or parts[0] not in MESES or (len(parts)==2 and not re.fullmatch(r"20\d{2}",parts[1])):
        raise ValueError("Competência não reconhecida")
    mes = MESES.index(parts[0])+1
    if len(parts)==1 and mes != data_base.month:
        raise ValueError("Competência sem ano inequívoco")
    ano = int(parts[1]) if len(parts)==2 else data_base.year
    competencia = f"{ano:04}-{mes:02}"
    if pagamento < data_base or pagamento < informacao or competencia > pagamento.strftime("%Y-%m"):
        raise ValueError("Datas inconsistentes no aviso")
    if not re.fullmatch(r"\d{1,4}(?:,\d{1,6})?", dados["valor"]):
        raise ValueError("Valor fora do formato do rendimento")
    valor = format(Decimal(dados["valor"].replace(",", ".")), "f")
    if "." not in valor:
        valor += ".00"
    elif len(valor.rsplit(".",1)[-1]) == 1:
        valor += "0"
    return {"valor_por_cota":valor,"competencia":competencia,"data_base":data_base.isoformat(),
            "pagamento":pagamento.isoformat(),"data_informacao":informacao.isoformat()}


class SemRedirecionamento(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


@lru_cache(maxsize=12)
def _baixar(ticker, janela):
    doc_id = IDENTIDADE[ticker][2]
    url = f"{HOST_DOCUMENTOS}?id={doc_id}&cvm=true"
    try:
        op = build_opener(SemRedirecionamento())
        with op.open(Request(url, headers={"User-Agent":"Radar-Boletim/1.0", "Accept":"text/html"}), timeout=4) as resposta:
            if resposta.headers.get_content_type() != "text/html":
                return None
            bruto = resposta.read(MAX_BYTES+1)
            charset = resposta.headers.get_content_charset() or "utf-8"
        if len(bruto) > MAX_BYTES:
            return None
        campos = extrair_aviso(bruto.decode(charset), ticker)
        return campos | {"documento_id":doc_id,"origem_dados":"aviso_original",
                         "extraido_em":datetime.now(timezone.utc).isoformat(timespec="seconds")}
    except (OSError, ValueError, LookupError):
        return None


def consultar_publicado(ticker: str):
    if ticker not in IDENTIDADE:
        return None
    janela = int(time()) // CACHE_SEGUNDOS
    with LOCKS[ticker]:
        return _baixar(ticker, janela)
