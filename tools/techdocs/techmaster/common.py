"""Shared paths, loaders and small helpers for the TECH-DOCS master (GTP / CSD / drum drawing).

Data never lives in the repo: every input cache and every output is under OUT_ROOT on this PC
(later deployed to the office file server 192.168.1.242). Nothing here writes to the file server,
to a Google Sheet, or to any cloud service.
"""
from __future__ import annotations

import datetime as _dt
import json
import os
import re
from pathlib import Path

OUT_ROOT = Path(os.environ.get("LPI_TECH_MASTER") or Path.home() / "Desktop" / "server_242" / "LPI_Tech_Master")
WORK = OUT_ROOT / "_work"
SHEETS = WORK / "sheets"
SCAN_ROOT = Path(os.environ.get("LPI_SCAN_ROOT") or Path.home() / "Desktop" / "server_242")
# The scan index names the server "\\fileserver\"; that name does not resolve on every PC, the IP does.
FILESERVER_ALIASES = ("\\\\fileserver\\", "\\\\192.168.1.242\\")

TODAY = _dt.date.fromisoformat(os.environ["LPI_TODAY"]) if os.environ.get("LPI_TODAY") else _dt.date.today()

STATUS = "Draft - review by Touhid (designer) / techsupport (Soumyashree, Soumitra)"
# Standing rule (16/23-Nov-26): always "Laser Power & Infra Limited" - never "Pvt. Ltd." / "Ltd.".
COMPANY = "Laser Power & Infra Limited"

# Sheet ids (read-only).
SHEET_IDS = {
    "tender_dump": "1N0JX5fOqta71lKGA99iOz9OZ66MtQOn7dlGxhqtzR4w",
    "claude_costings": "108aUfQhqlXK1c7Lb9Gea7d4UqW2INuACfZv2186Onus",
    "master_bom": "1pdw9cLlIS2JsS-5zQxnW2sEtM5THrIF6hPra6mmOGb8",
    "approved_gtp": "19eQgzJkM_eAADTVtFQNJoo94D2wTHvdb4_UvZK_RRik",
    "spec_master": "1lxHsPTGTHm4Qq6RpcnmkB-Lm2udZgOTO_PaDEDOJPv4",
}
SHEET_NAMES = {
    "tender_dump": "TENDER DUMP (Copy - auto sync)",
    "claude_costings": "CLAUDE COSTINGS",
    "master_bom": "MASTER BOM ACTUAL",
    "approved_gtp": "PREE APPROVED GTP ATTACHMENT (Responses) (Copy - auto sync)",
    "spec_master": "Specification Master (Hourly Sync)",
}

# Other companies' data is never used (Laser Power & Infra only).
EXCLUDE_COMPANY_RX = re.compile(r"\b(GMD|UIC|CEE ?BUIL[D]?|CEEBILD|DAILMER|DAIMLER)\b", re.I)


def server_path(p: str) -> str:
    """Index path -> readable UNC path on this PC."""
    if p.lower().startswith(FILESERVER_ALIASES[0]):
        return FILESERVER_ALIASES[1] + p[len(FILESERVER_ALIASES[0]):]
    return p


def load_tab(key: str, tab: str) -> list[list[str]]:
    name = f"{key}__{re.sub(r'[^A-Za-z0-9]+', '_', tab)}.json"
    return json.loads((SHEETS / name).read_text(encoding="utf8"))["values"]


def tab_records(key: str, tab: str, header_row: int = 0) -> list[dict]:
    v = load_tab(key, tab)
    h = [str(x).strip() for x in v[header_row]]
    out = []
    for i, r in enumerate(v[header_row + 1:], start=header_row + 2):
        if not any(str(x).strip() for x in r):
            continue
        d = {h[j]: (r[j] if j < len(r) else "") for j in range(len(h)) if h[j]}
        d["_row"] = i
        out.append(d)
    return out


def sheet_ref(key: str, tab: str, row: int | None = None, col: str | None = None) -> str:
    s = f"{SHEET_NAMES[key]} > {tab}"
    if row:
        s += f" row {row}"
    if col:
        s += f" [{col}]"
    return s


def num(v) -> float | None:
    if v is None:
        return None
    s = str(v).replace(",", "").strip()
    if s.startswith("(") and s.endswith(")"):
        s = "-" + s[1:-1]
    try:
        return float(s)
    except ValueError:
        return None


def parse_date(s: str) -> _dt.date | None:
    s = (s or "").strip()
    for f in ("%d-%b-%Y", "%d-%B-%Y", "%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%d-%b-%y"):
        try:
            return _dt.datetime.strptime(s, f).date()
        except ValueError:
            pass
    return None


def safe_name(s: str, n: int = 60) -> str:
    s = re.sub(r"[\\/:*?\"<>|\r\n\t]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" .")
    return s[:n].strip(" .")


def fmt(v, nd: int = 2) -> str:
    if v is None:
        return ""
    if isinstance(v, float):
        s = f"{v:.{nd}f}"
        return s
    return str(v)
