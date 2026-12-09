"""Offered items per utility - the ONE input function for "what did we offer".

Today it reads the QTN DUMP tab of TENDER DUMP (Copy - auto sync) and joins CLAUDE COSTINGS (ITEM COSTING,
PENDING COSTINGS, SUMMARY, DRUM LINES). When the office app's database replaces these sheets, only
`offered_items()` needs a new body that returns the same list of OfferedItem records.
"""
from __future__ import annotations

import collections
import datetime as dt
import re
from dataclasses import dataclass, field

from .common import TODAY, parse_date, tab_records, sheet_ref

LASER_QTN_PREFIX = ("LT", "LQ", "LD", "LG", "LB", "LR")  # Laser Power & Infra quotation series

# Same utility written in different ways in QTN DUMP -> one key.
UTILITY_ALIASES = {
    "OPEN MARKET": "Open Market",
    "OPEN MARKET.": "Open Market",
}


def utility_key(client: str) -> str:
    c = (client or "").strip()
    if not c:
        return "UNSPECIFIED CLIENT"
    if c.upper() in UTILITY_ALIASES:
        return UTILITY_ALIASES[c.upper()]
    m = re.search(r"\(([^()]{2,25})\)\s*\.?$", c)
    if m:
        ab = re.sub(r"[^A-Z0-9&-]", "", m.group(1).upper())
        if ab:
            return ab
    return re.sub(r"\s+", " ", re.sub(r"[^A-Za-z0-9& -]", " ", c)).strip().upper()


@dataclass
class Quote:
    quotation_no: str
    quotation_date: dt.date
    enquiry_no: str
    tender_vrno: str
    acc_code: str
    client: str
    qty: str
    row: int


@dataclass
class OfferedItem:
    utility: str                      # normalised key, e.g. WBSEDCL
    utility_names: list[str]          # names as written in the source
    item_code: str
    item_name: str
    quotes: list[Quote] = field(default_factory=list)
    costings: list[dict] = field(default_factory=list)   # ITEM COSTING rows for these quotations / this code
    pending: list[dict] = field(default_factory=list)    # PENDING COSTINGS rows
    drum_lines: list[dict] = field(default_factory=list) # DRUM LINES (old costings) rows for this code
    dockets: list[str] = field(default_factory=list)

    @property
    def latest(self) -> dt.date:
        return max(q.quotation_date for q in self.quotes)


def _docket_num(s: str) -> str:
    m = re.search(r"(\d{4,6})", s or "")
    return m.group(1) if m else ""


def offered_items(since: dt.date | None = None) -> list[OfferedItem]:
    since = since or (TODAY - dt.timedelta(days=61))  # "last 2 months": 10-Dec-26 -> from 10-Oct-26
    qrows = tab_records("tender_dump", "QTN DUMP")
    groups: dict[tuple[str, str], OfferedItem] = {}
    for r in qrows:
        qn = str(r.get("QUOTATION_NO", "")).strip()
        if not qn.upper().startswith(LASER_QTN_PREFIX):
            continue
        d = parse_date(str(r.get("QUOTATION_DATE", "")))
        if not d or d < since or d > TODAY:
            continue
        code = str(r.get("ITEM_CODE", "")).strip().upper()
        if not code:
            continue
        client = str(r.get("CLIENT", "")).strip()
        uk = utility_key(client)
        it = groups.get((uk, code))
        if not it:
            it = groups[(uk, code)] = OfferedItem(uk, [], code, str(r.get("ITEM_NAME", "")).strip())
        if client and client not in it.utility_names:
            it.utility_names.append(client)
        it.quotes.append(Quote(qn, d, str(r.get("ENQUIRY_NO", "")), str(r.get("TENDER_VRNO", "")), str(r.get("ACC_CODE", "")),
                               client, str(r.get("QUOTATION_QTY", "")), r["_row"]))

    # Costing joins (Touhid / Claude costing logic: design basis, BOM chosen, drum).
    costing = tab_records("claude_costings", "ITEM COSTING")
    by_q = collections.defaultdict(list)
    by_code = collections.defaultdict(list)
    for c in costing:
        by_q[(str(c.get("Quotation No", "")).strip(), str(c.get("ERP code", "")).strip().upper())].append(c)
        by_code[str(c.get("ERP code", "")).strip().upper()].append(c)
    pend = tab_records("claude_costings", "PENDING COSTINGS")
    pend_by_code = collections.defaultdict(list)
    for p in pend:
        m = re.search(r"@\s*([A-Z]{2}\d{7})", str(p.get("ERP item @ code", "")))
        if m:
            pend_by_code[m.group(1)].append(p)
    drum = tab_records("claude_costings", "DRUM LINES (old costings)")
    drum_by_code = collections.defaultdict(list)
    for d in drum:
        drum_by_code[str(d.get("Item Code", "")).strip().upper()].append(d)

    for it in groups.values():
        qnos = {q.quotation_no for q in it.quotes}
        for qn in qnos:
            it.costings += by_q.get((qn, it.item_code), [])
        dockets = {_docket_num(c.get("ENQ Docket", "")) for c in it.costings}
        it.pending = [p for p in pend_by_code.get(it.item_code, []) if _docket_num(p.get("Docket", "")) in dockets]
        it.drum_lines = drum_by_code.get(it.item_code, [])
        it.dockets = sorted(d for d in dockets if d)
        it.quotes.sort(key=lambda q: q.quotation_date, reverse=True)
    out = list(groups.values())
    out.sort(key=lambda i: i.latest, reverse=True)
    return out


def utilities_in_order(items: list[OfferedItem]) -> list[str]:
    """Utilities ordered by their newest quotation (newest first)."""
    best: dict[str, dt.date] = {}
    for i in items:
        best[i.utility] = max(best.get(i.utility, i.latest), i.latest)
    return sorted(best, key=lambda u: best[u], reverse=True)


def costing_ref(c: dict) -> str:
    return sheet_ref("claude_costings", "ITEM COSTING", c.get("_row"))
