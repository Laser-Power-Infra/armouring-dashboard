"""Price variation (PV) – an importable module (stdlib only), kept separate so it can move into the planned single app
(enquiry → quotation, tenders, GTP, performance certificates, PV). Mirrors the app's TypeScript:
  lib/sales/pv.ts         PV_RULES (ERP PV codes → event and signed days; unknown offsets are "rule not known")
  lib/sales/pv-timing.ts  PV_CEILING, pvPerUnit (Σ factor × (index − base price), held within ±ceiling of the base price)
  lib/sales/pv-sheet.ts   PV_FAMILIES, family → index column matching, PV INDEX MONTHLY parsing

Standing rules (Puja, LASER costing project, 23-Nov-2026):
  * PV factors come ONLY from the circulars in the MD Work folders on the office S: drive
    (S:\\MD Work\\ALU price history\\ieema circular, …\\cacmai circular). A factor not found in a circular is reported as
    "PV factor – circular not found" – it is never derived (not from the BOM, not from "PV PROV open contracts").
  * The PV base date comes from the docket (enquiry / tender), not from the quote date.
  * Cables: IEEMA. Conductors: the IEEMA / CACMAI conductor index named in the tender.
"""
from __future__ import annotations

import datetime as _dt
import re

PV_CEILING = 0.20
PV_FAMILIES = ("AL", "COPPER", "STEEL", "POLYMER", "PVC", "XLPE", "ZINC", "LABOUR")
CIRCULAR_FOLDERS = (r"S:\MD Work\ALU price history\ieema circular", r"S:\MD Work\ALU price history\cacmai circular")
NOT_FOUND = "PV factor – circular not found"

# lib/sales/pv.ts PV_RULES – (event, signed days); None = offset not known → "rule not known", never guessed.
PV_RULES = {
    "PVD": ("offer", -30), "PVG": ("offer", -15), "PVE": ("offer", None), "PVF": ("offer", None), "PV4": ("dispatch", -30),
    **{c: ("inspection", None) for c in ("PV7", "PV8", "PV9", "PVA", "PVB", "PVC")},
}
# PV Days codes of the brief – separate from the ERP codes; their offsets are not in the app, so not worked out here.
PV_DAYS_CODES = ("PMA-IE", "PMA-CA", "PMD-*", "1WDPM-*", "LWDPM-CA", "15DP-CA", "30DP-CA")

# lib/sales/pv-sheet.ts FAMILY_COLUMNS
FAMILY_COLUMNS = {
    "AL": r"\bAL\b", "COPPER": r"\bCU\b|COPPER", "STEEL": r"STEEL|\bFE\b", "POLYMER": r"\bPE\b|POLYMER|\bSC\b",
    "PVC": r"PVC", "XLPE": r"XLPE", "ZINC": r"ZINC", "LABOUR": r"LABOUR",
}

# Standard PV INDEX MONTHLY column per family when the circular entry does not name one. STEEL (flat vs wire), ZINC and
# LABOUR must be named with the circular factor.
DEFAULT_COLUMN = {"AL": "AL (LME Al ingot)", "COPPER": "CU (wire rod)", "PVC": "PVC CW-22", "XLPE": "XLPE LV", "POLYMER": "PE ST7"}

# Costing RM name (DAILY RM RATES) → PV family, used only to CHECK a circular factor against the costing's consumption
# and to show which families an item carries. Alloy conductors are not AL cable-index material.
_RM_FAMILY = [
    (r"ALLOY|^AL-\d+$", "AL ALLOY"),
    (r"^ALUM|ALUMINIUM", "AL"),
    (r"COPPER", "COPPER"),
    (r"STEEL", "STEEL"),
    (r"XLPE", "XLPE"),
    (r"PVC", "PVC"),
    (r"\bPE\b|HDPE|LDPE|PE-ST|PE, ST", "POLYMER"),
]


def rm_family(rm: str) -> str | None:
    k = str(rm or "").upper()
    for pat, fam in _RM_FAMILY:
        if re.search(pat, k):
            return fam
    return None


def date_rule(code: str | None):
    """(event, days, text) of an ERP PV code; days None → 'rule not known'."""
    c = str(code or "").strip().upper()
    if not c:
        return None, None, "no PV code"
    r = PV_RULES.get(c)
    if not r:
        return None, None, f"{c}: rule not known (not in the PV date rule map)"
    if r[1] is None:
        return r[0], None, f"{c}: {r[0]} date, offset not known – rule not known"
    return r[0], r[1], f"{c}: index date = {r[0]} date {r[1]:+d} days"


def month_of(d) -> str:
    d = d if isinstance(d, _dt.date) else _dt.date.fromisoformat(str(d)[:10])
    return f"{d:%Y-%m}-01"


def family_column(family: str, base_price: float | None, base_month: dict | None) -> str | None:
    """lib/sales/pv-sheet.ts familyColumns: the index column of the family whose base-month value equals the base price (±0.5 %)."""
    if not base_month or not base_price:
        return None
    for name, v in base_month["values"].items():
        if re.search(FAMILY_COLUMNS[family], name, re.I) and abs(v - base_price) <= base_price * 0.005:
            return name
    return None


def pv_per_unit(factors: dict, base_prices: dict, index_values: dict, cols: dict, base_price: float | None, ceiling: float = PV_CEILING):
    """lib/sales/pv-timing.ts pvPerUnit: Σ factor × (index of the month − base-date price), held within ±ceiling × base price."""
    pv = 0.0
    for f, k in factors.items():
        v = index_values.get(cols.get(f))
        b = base_prices.get(f)
        if v is None or b is None:
            return None
        pv += k * (v - b)
    if base_price:
        cap = base_price * ceiling
        pv = max(-cap, min(cap, pv))
    return round(pv, 2)


def variable_offer(pv_index: dict, base_date, circular_factors: list[dict] | None, consumption: list[dict], base_price: float | None,
                   ceiling: float | None = None, index_source: str | None = None, pv_code: str | None = None) -> dict:
    """What a VARIABLE offer states: base date, base prices per family, factor per family (from the circular only) and the
    formula. Families present in the consumption without a circular factor are listed as NOT_FOUND. Circular factors are
    checked against the costing's consumption (±3 %) where the families are comparable."""
    ceiling = PV_CEILING if ceiling is None else ceiling
    m = month_of(base_date) if base_date else None
    row = pv_index.get(m) if m else None
    cons = {}
    for ln in consumption:
        f = rm_family(ln.get("rm") or ln.get("erp_rm"))
        if f:
            cons[f] = cons.get(f, 0.0) + float(ln["kg_per_km"]) / 1000.0
    given = {str(c["family"]).upper(): c for c in (circular_factors or [])}
    factors, checks = [], []
    for fam in sorted(set(cons) | set(given)):
        c = given.get(fam)
        if not c:
            factors.append({"family": fam, "factor_mt_per_km": None, "status": NOT_FOUND, "consumption_mt_per_km": round(cons.get(fam, 0), 5)})
            continue
        bp = _num(c.get("base_price"))
        col = c.get("index_column") or (family_column(fam, bp, row) if fam in FAMILY_COLUMNS else None) or (None if bp else DEFAULT_COLUMN.get(fam))
        if bp is None and row and col:
            bp = row["values"].get(col)
        k = _num(c.get("factor_mt_per_km"))
        entry = {"family": fam, "factor_mt_per_km": k, "circular": c.get("circular"), "index_column": col, "base_price": bp,
                 "consumption_mt_per_km": round(cons.get(fam, 0), 5)}
        if not c.get("circular"):
            entry["status"] = "factor given without its circular – not accepted"
            entry["factor_mt_per_km"] = None
        if k and cons.get(fam) and abs(k / cons[fam] - 1) > 0.03:
            checks.append(f"PV factor {fam} {k:g} MT/km differs from the BOM consumption {cons[fam]:.4f} MT/km by more than 3 %")
        factors.append(entry)
    if "AL ALLOY" in cons and "AL ALLOY" not in given:
        checks.append("AL alloy conductor: use the IEEMA / CACMAI conductor index named in the tender, not the AL cable index")
    ev, days, rule_text = date_rule(pv_code)
    return {"basis": "VARIABLE", "base_date": str(base_date)[:10] if base_date else None, "base_date_source": "docket (enquiry / tender) – not the quote date",
            "index_month": m, "index_provisional": bool(row and row.get("provisional")), "index_source": index_source or "IEEMA (cables)",
            "factors": factors, "checks": checks, "circular_folders": list(CIRCULAR_FOLDERS),
            "formula": f"PV per km = Σ factor (MT/km) × (index at the applicable date − base price), held within ±{ceiling:.0%} of the base price",
            "ceiling_pct": ceiling, "base_price_per_km": base_price, "date_rule": rule_text}


def firm_risk(pv_index: dict, consumption: list[dict], months_back: int = 3) -> dict | None:
    """FIRM offer, internal only: the latest index month against `months_back` months earlier, weighted by the costing's
    consumption (an indication of exposure, not a PV factor)."""
    months = sorted(pv_index)
    if len(months) <= months_back:
        return None
    last, back = pv_index[months[-1]], pv_index[months[-1 - months_back]]
    col = {"AL": "AL (LME Al ingot)", "COPPER": "CU (wire rod)", "PVC": "PVC CW-22", "XLPE": "XLPE LV", "POLYMER": "PE ST7"}
    steel_cols = ("STEEL FLAT 4x0.8", "STEEL WIRE 1.6")
    impact, parts = 0.0, []
    for ln in consumption:
        rm = str(ln.get("rm") or ln.get("erp_rm") or "").upper()
        f = rm_family(rm)
        c = col.get(f) if f != "STEEL" else (steel_cols[1] if re.search(r"ROUND|WIRE", rm) else steel_cols[0])
        if not c:
            continue
        a, b = last["values"].get(c), back["values"].get(c)
        if a is None or b is None:
            continue
        impact += float(ln["kg_per_km"]) / 1000.0 * (a - b)
        parts.append(f"{c} {b:,.0f}→{a:,.0f}")
    return {"internal_only": True, "from_month": months[-1 - months_back], "to_month": months[-1], "to_month_provisional": bool(last.get("provisional")),
            "impact_per_km": round(impact, 2), "rising": impact > 0, "trend": "; ".join(dict.fromkeys(parts)),
            "note": "index rose over the last 3 months – a firm offer carries this risk; note a risk margin" if impact > 0 else "index flat or falling over the last 3 months"}


def _num(v):
    try:
        return None if v is None or v == "" else float(v)
    except (TypeError, ValueError):
        return None
