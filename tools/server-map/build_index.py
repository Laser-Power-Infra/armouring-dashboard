r"""
Build the LPI document map (LASER POWER AND INFRA PVT LTD only) from the local scan copies. Read-only on all inputs.

  python -I build_index.py --server-dir "<server_242>" --out "<server_242>\LPI_Document_Map"
      [--refs "<out>\refs"] [--validation "<out>\work\validation.csv"] [--config "<this folder>\config"] [--limit N]

Inputs:  <server-dir>\all_files.csv, <server-dir>\Content Scan\*.csv, the validation extract (extract_validation.py) and the
reference keys saved by fetch_refs.ts.  Output: <out>\lpi_document_map.sqlite and <out>\summary.csv.
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from lpimap.build import build  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--server-dir", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--refs")
    ap.add_argument("--validation")
    ap.add_argument("--config")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--keep-stage", action="store_true", help="keep / re-use work/stage.sqlite (faster re-runs while tuning rules)")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    refs = a.refs or os.path.join(a.out, "refs")
    val = a.validation or os.path.join(a.out, "work", "validation.csv")
    res = build(a.server_dir, refs, os.path.join(a.out, "lpi_document_map.sqlite"), config_dir=a.config,
                validation_csv=val, work_dir=os.path.join(a.out, "work"), limit=a.limit, keep_stage=a.keep_stage)
    print({k: v for k, v in res.items() if k in ("files_in", "files_kept", "excluded", "unmapped")})


if __name__ == "__main__":
    main()
