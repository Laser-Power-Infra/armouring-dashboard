"""Approved GTPs from the Google Sheet 'PREE APPROVED GTP ATTACHMENT (Responses) (Copy - auto sync)'.

Attachments are Drive files (PDF / Excel). fetch_approved_gtp.ts downloads the wanted ones read-only into
_work/approved_gtp/ (local cache on this PC); this module lists what is wanted and finds the local copy.
"""
from __future__ import annotations

import collections
import json
import re

from .common import WORK, tab_records, sheet_ref
from .offered import utility_key

DL = WORK / "approved_gtp"


def file_id(link: str) -> str | None:
    m = re.search(r"(?:id=|/d/)([A-Za-z0-9_-]{20,})", link or "")
    return m.group(1) if m else None


def rows() -> list[dict]:
    out = []
    for a in tab_records("approved_gtp", "Pree approved GTP"):
        if str(a.get("APPROVAL STATUS", "")).strip().lower() != "approved":
            continue
        if str(a.get("STATUS", "")).strip().upper() == "DOUBLE ENTRY":
            continue
        fid = file_id(a.get("GTP ATTACHMENT", ""))
        if not fid:
            continue
        a["_fid"] = fid
        a["_ukey"] = utility_key(a.get("Utility", ""))
        a["_code"] = str(a.get("ITEM CODE", "")).strip().upper()
        a["_ref"] = sheet_ref("approved_gtp", "Pree approved GTP", a["_row"])
        out.append(a)
    return out


def index():
    same, anyu = collections.defaultdict(list), collections.defaultdict(list)
    for a in rows():
        same[(a["_ukey"], a["_code"])].append(a)
        anyu[a["_code"]].append(a)
    for d in (same, anyu):
        for k in d:
            d[k].sort(key=lambda a: a["_row"], reverse=True)  # newest response last in the form sheet
    return same, anyu


def wanted(items) -> list[str]:
    same, anyu = index()
    ids = []
    for i in items:
        lst = same.get((i.utility, i.item_code)) or anyu.get(i.item_code, [])[:2]
        for a in lst[:2]:
            ids.append(a["_fid"])
    ids = list(dict.fromkeys(ids))
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "approved_gtp_wanted.json").write_text(json.dumps(ids), encoding="utf8")
    return ids


def local_file(fid: str):
    if not DL.exists():
        return None
    for p in DL.glob(fid + ".*"):
        if p.suffix != ".json":
            return p
    return None
