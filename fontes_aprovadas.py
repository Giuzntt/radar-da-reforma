"""A agenda e a newsletter só publicam links oficiais revisados."""
from urllib.parse import urlsplit

DOCUMENTOS_HGLG = "https://realestate.patria.com/tijolo/hglg11/documentos/"
_HOSTS = {"www.kinea.com.br", "www.xpasset.com.br", "realestate.patria.com", "dados.cvm.gov.br"}


def fonte_aprovada(url: str) -> bool:
    try:
        p = urlsplit(url)
        return (p.scheme == "https" and p.hostname in _HOSTS and p.username is None
                and p.password is None and p.port is None)
    except (TypeError, ValueError):
        return False
