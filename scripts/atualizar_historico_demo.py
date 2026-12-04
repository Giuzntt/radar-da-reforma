"""Gera fallback pequeno e atribuído para a demonstração; requer ZIP oficial completo."""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from historico import indexar

if __name__ == "__main__":
    p=argparse.ArgumentParser()
    p.add_argument("ano",type=int)
    p.add_argument("zip",type=Path)
    args=p.parse_args()
    todas=indexar(args.zip.read_bytes(),args.ano)
    selecao={c:todas[c] for c in ("97521225000125","12005956000165")}
    snapshot={"ano":args.ano,"coletado_em":datetime.now(timezone.utc).isoformat(),"fonte":"https://dados.cvm.gov.br/dataset/fii-doc-inf_mensal","licenca":"ODbL","fundos":selecao}
    Path("historico_fii_demo.json").write_text(json.dumps(snapshot,indent=2,ensure_ascii=False)+"\n",encoding="utf-8")
