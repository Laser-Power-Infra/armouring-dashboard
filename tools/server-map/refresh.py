r"""
Refresh the LPI document map index from a NEW scan (run on 192.168.1.242 by Task Scheduler, or by hand).

  python -I refresh.py --server-dir "<folder with all_files.csv and Content Scan\>" --out "<LPI_Document_Map folder>"

Steps
  1. If "Validation Sheets - FINAL" (in --server-dir) is newer than work\validation.csv, re-extract the decisions.
  2. Re-build lpi_document_map.sqlite from all_files.csv + Content Scan\*.csv + validation + refs\*.json into a temporary
     file and swap it in when complete (the running service picks the new index up on its next request).
  3. Write summary.csv next to the index.
Reference keys (refs\*.json) are refreshed separately on a PC that can read the ERP sheet / SFG API:
  npx tsx --env-file=.env.local tools/server-map/fetch_refs.ts "<LPI_Document_Map>\refs"
then copied to the same refs folder on 192.168.1.242. The refresh works with whatever refs are there.
Read-only on every input; nothing is uploaded anywhere.
"""
import argparse
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from lpimap.build import build  # noqa: E402


def newest_mtime(folder):
    m = 0.0
    for root, _, files in os.walk(folder):
        for f in files:
            if f.lower().endswith(".xlsx"):
                m = max(m, os.path.getmtime(os.path.join(root, f)))
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--server-dir", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--config", default=os.path.join(HERE, "config"))
    a = ap.parse_args()
    work = os.path.join(a.out, "work")
    os.makedirs(work, exist_ok=True)
    val_dir = os.path.join(a.server_dir, "Validation Sheets - FINAL")
    val_csv = os.path.join(work, "validation.csv")
    if os.path.isdir(val_dir) and (not os.path.exists(val_csv) or newest_mtime(val_dir) > os.path.getmtime(val_csv)):
        print("re-extracting validation decisions ...", flush=True)
        subprocess.run([sys.executable, "-I", os.path.join(HERE, "extract_validation.py"), val_dir, val_csv], check=True)
    res = build(a.server_dir, os.path.join(a.out, "refs"), os.path.join(a.out, "lpi_document_map.sqlite"),
                config_dir=a.config, validation_csv=val_csv, work_dir=work)
    print({k: v for k, v in res.items() if k in ("built", "files_in", "files_kept")}, flush=True)


if __name__ == "__main__":
    main()
