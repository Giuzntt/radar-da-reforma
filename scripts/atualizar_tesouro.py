"""Produz snapshot pequeno e datado a partir do CSV oficial do Tesouro."""
import argparse
import csv
import io
import json
import re
from collections.abc import Iterable
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

URL = "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv"
COLUNAS = {"Tipo Titulo", "Data Vencimento", "Data Base", "Taxa Compra Manha", "PU Compra Manha"}


def data_br(s):
    return datetime.strptime(s.strip(), "%d/%m/%Y").date().isoformat()


def numero_br(s):
    s = (s or "").strip()
    if not re.fullmatch(r"-?[0-9]+(?:,[0-9]+)?", s):
        return None
    return s.replace(",", ".")


def extrair(csv_texto: Iterable[str]):
    reader = csv.DictReader(csv_texto, delimiter=";")
    if not COLUNAS.issubset(reader.fieldnames or []):
        raise ValueError("Cabeçalho inesperado do CSV oficial")
    base = ""
    titulos = {}
    for row in reader:
        if not any(row.values()):
            continue
        titulo = (row["Tipo Titulo"] or "").strip()
        if not titulo or row["Data Base"] is None or row["Data Vencimento"] is None:
            raise ValueError("CSV incompleto ou linha inválida")
        dia = data_br(row["Data Base"])
        if dia < base:
            continue
        if dia > base:
            base = dia
            titulos.clear()
        vencimento = data_br(row["Data Vencimento"])
        if vencimento <= base:
            continue
        taxa = numero_br(row["Taxa Compra Manha"])
        pu = numero_br(row["PU Compra Manha"])
        if taxa is None and pu is None:
            continue
        titulos[titulo,vencimento] = {"titulo": titulo, "vencimento": vencimento, "taxa_compra_aa": taxa, "preco_compra_brl": pu}
    if not base or not titulos:
        raise ValueError("Sem títulos válidos na data mais recente encontrada")
    return {"data_base": base, "titulos": [titulos[k] for k in sorted(titulos)]}


def baixar():
    req = Request(URL, headers={"User-Agent": "Radar-da-Reforma/0.6"})
    with urlopen(req, timeout=80) as r:
        if not r.geturl().startswith("https://www.tesourotransparente.gov.br/"):
            raise ValueError("Origem final não autorizada")
        max_bytes = 32 * 1024 * 1024
        raw = r.read(max_bytes + 1)
        if len(raw) > max_bytes:
            raise ValueError("CSV acima do limite")
        size = r.headers.get("Content-Length")
        if size and len(raw) != int(size):
            raise ValueError("Download incompleto")
        return raw


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--csv", type=Path, help="CSV oficial baixado e completo; se omitido, baixa da fonte")
    p.add_argument("--output", type=Path, default=Path(__file__).resolve().parent.parent / "tesouro_snapshot.json")
    args = p.parse_args()
    raw = args.csv.read_bytes() if args.csv else baixar()
    result = extrair(io.StringIO(raw.decode("utf-8-sig")))
    result["coletado_em"] = datetime.now(timezone.utc).isoformat()
    result["licenca"] = "ODbL"
    tmp = args.output.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n",encoding="utf-8")
    tmp.replace(args.output)
    print(f"{result['data_base']}: {len(result['titulos'])} títulos")

if __name__ == "__main__":
    main()
