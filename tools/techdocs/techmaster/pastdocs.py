"""Index of our own past GTPs, CSDs and drum drawings on the file server (from the scan index, read-only).

Source: <SCAN_ROOT>/all_files.csv (Share, FullName, Name, Extension, Length, LastWriteTime) and, if present, the
SERVER-MAP agent's sqlite (LPI_Document_Map/lpi_document_map.sqlite). Files of GMD / UIC / Ceebuild / Dailmer are
skipped (Laser Power & Infra only). Only files of the last 3 years.
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import re
import sqlite3
from pathlib import Path

from .common import EXCLUDE_COMPANY_RX, SCAN_ROOT, TODAY, WORK

INDEX_FILE = WORK / "pastdocs_index.json"
EXT = {".xlsx", ".xls", ".docx", ".doc", ".pdf"}
GTP_RX = re.compile(r"\bG\.?T\.?P\b|GTP|GUARANTEED", re.I)
CSD_RX = re.compile(r"\bCSD\b|CROSS[ _-]?SEC|X[ -]SECTION|\\(UPDATED CSD|CSD)[^\\]*\\", re.I)
DD_RX = re.compile(r"DRUM[ _-]*(DRG|DRAWING|DWG|DETAIL)|\\DD\\|\\DRUM DRAWING\\|STEEL DRUM|WOODEN DRUM", re.I)
TECH_RX = re.compile(r"\\(GTP_WORKING|Technical\\(Approved GTP|UNAPPROVED GTP|Drawing))\\", re.I)
CODE_RX = re.compile(r"\b(F[AC]\s?\d{7}|MD\d{7}|SP\d{7})\b", re.I)
DOCKET_RX = re.compile(r"\\(?:ENQ-)?(1\d{4}|2\d{4})(?:[_ -][^\\]*)?\\")


def _date(s: str) -> dt.date | None:
    try:
        return dt.datetime.strptime(s[:10], "%d-%m-%Y").date()
    except ValueError:
        return None


def classify(path: str, name: str) -> str | None:
    if DD_RX.search(path) or re.search(r"drum", name, re.I):
        return "DD"
    if CSD_RX.search(path):
        return "CSD"
    if re.search(r"\\Technical\\Drawing\\", path, re.I) and re.search(r"\.pdf$", name, re.I):
        return "CSD"
    if GTP_RX.search(name) or re.search(r"\\(Approved GTP|UNAPPROVED GTP)\\", path, re.I):
        return "GTP"
    if re.search(r"\\GTP_WORKING\\", path, re.I) and CODE_RX.search(name):
        return "GTP"  # approved-GTP attachments saved as <item code>-<item name>_<hash>.pdf
    return None


def build_index(years: int = 3) -> list[dict]:
    since = TODAY - dt.timedelta(days=365 * years)
    seen: set[tuple] = set()
    out: list[dict] = []
    src = SCAN_ROOT / "all_files.csv"
    with open(src, encoding="utf-8-sig", newline="") as fh:
        for r in csv.reader(fh):
            if len(r) < 6 or r[0] == "Share":
                continue
            share, full, name, ext, size, when = r[:6]
            ext = ext.lower()
            if ext not in EXT or "~$" in name:
                continue
            if not (TECH_RX.search(full) or GTP_RX.search(name) or DD_RX.search(full) or CSD_RX.search(full)):
                continue
            if EXCLUDE_COMPANY_RX.search(full):
                continue
            d = _date(when)
            if not d or d < since:
                continue
            kind = classify(full, name)
            if not kind:
                continue
            key = (name.lower(), size)
            if key in seen:
                continue  # same file reachable through two shares ('ho user\SOUMITRA DEY' and 'soumitra dey')
            seen.add(key)
            codes = sorted({c.replace(" ", "").upper() for c in CODE_RX.findall(name)})
            m = DOCKET_RX.search(full)
            approved = bool(re.search(r"approved", full, re.I)) and not re.search(r"unapproved|not approved", full, re.I)
            out.append({
                "path": full, "name": name, "ext": ext, "size": int(size or 0), "date": d.isoformat(), "kind": kind,
                "codes": codes, "docket": m.group(1) if m else "", "approved": approved,
                "segments": full.split("\\")[3:-1],
            })
    INDEX_FILE.parent.mkdir(parents=True, exist_ok=True)
    INDEX_FILE.write_text(json.dumps(out), encoding="utf8")
    return out


def load_index() -> list[dict]:
    if INDEX_FILE.exists():
        return json.loads(INDEX_FILE.read_text(encoding="utf8"))
    return build_index()


def server_map_db() -> Path | None:
    p = SCAN_ROOT / "LPI_Document_Map" / "lpi_document_map.sqlite"
    return p if p.exists() else None


def server_map_lookup(sql: str, args: tuple = ()) -> list[tuple]:
    p = server_map_db()
    if not p:
        return []
    con = sqlite3.connect(f"file:{p}?mode=ro", uri=True)
    try:
        return con.execute(sql, args).fetchall()
    finally:
        con.close()


if __name__ == "__main__":
    print("indexed", len(build_index()))
