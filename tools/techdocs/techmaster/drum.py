"""Drum per offered item, as the costing logic chooses it, and its dimensions.

Order: (1) the drum the costing of this docket used (ITEM COSTING design basis 'drum MD01000xx ... 500 m');
(2) DRUM LINES (old costings) for this ERP item (latest); (3) DRUM MASTER 'Example cables' naming this item;
(4) otherwise none -> TO CONFIRM (a capacity check against DRUM MASTER is shown as a proposal only).
Dimensions: DRUM MASTER size 'F x b x t x Ft' (inches: flange dia x barrel dia x traverse x flange thickness;
steel drums in mm), plus drum-drawing dimension tables extracted from our past drum drawings (_work/format/dd_dimensions.json).
"""
from __future__ import annotations

import functools
import json
import math
import re

from .common import WORK, num, sheet_ref, tab_records

IN = 25.4


@functools.lru_cache(maxsize=1)
def master() -> dict[str, dict]:
    out = {}
    for r in tab_records("claude_costings", "DRUM MASTER"):
        code = str(r.get("Drum Code", "")).strip().upper()
        if code:
            r["_ref"] = sheet_ref("claude_costings", "DRUM MASTER", r["_row"])
            out[code] = r
    return out


@functools.lru_cache(maxsize=1)
def drawing_dims() -> dict:
    p = WORK / "format" / "dd_dimensions.json"
    if not p.exists():
        return {}
    try:
        d = json.loads(p.read_text(encoding="utf8"))
    except Exception:
        return {}
    if isinstance(d, dict) and "by_drum_code" in d:
        return {str(k).upper(): v for k, v in d["by_drum_code"].items()} | {"_tables": d.get("tables", [])}
    if isinstance(d, list):
        out = {}
        for x in d:
            k = str(x.get("drum_code") or x.get("code") or x.get("drum_size") or x.get("label") or "").strip().upper()
            if k:
                out.setdefault(k, x)
        return out
    return {str(k).upper(): v for k, v in d.items()}


def parse_size(size: str, kind: str) -> dict:
    """'48 X 20 X 28 X 2.25 - RDSO' -> flange/barrel/traverse/flange thk in mm (from inches); steel 'A X B X C MM' in mm."""
    nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", size or "")]
    if not nums:
        return {}
    if kind == "STEEL" or "MM" in (size or "").upper() or (nums and nums[0] > 200):
        keys = ["flange_dia", "barrel_dia", "traverse"]
        return {k: v for k, v in zip(keys, nums[:3])} | {"unit_src": "mm"}
    keys = ["flange_dia", "barrel_dia", "traverse", "flange_thk"]
    d = {k: v * IN for k, v in zip(keys, nums[:4])}
    d["inches"] = {k: v for k, v in zip(keys, nums[:4])}
    d["unit_src"] = "inch"
    return d


def capacity_m(d: dict, od_mm: float, clearance_mm: float | None = None, fill: float = 1.0) -> float | None:
    """Indicative length of cable of dia od_mm that the drum holds (plain layer winding without nesting, flange clearance per
    IS 10418 foreword 0.4: 75 mm or the cable diameter, whichever is less). IS 10418 gives no capacity formula."""
    if clearance_mm is None:
        clearance_mm = min(75.0, od_mm)
    try:
        F, B, T = d["flange_dia"], d["barrel_dia"], d["traverse"]
    except KeyError:
        return None
    h = (F - B) / 2 - clearance_mm
    if h <= od_mm or T <= od_mm:
        return 0.0
    layers = math.floor(h / od_mm)
    turns = math.floor(T / od_mm)
    L = 0.0
    for k in range(layers):
        L += math.pi * (B + od_mm * (2 * k + 1)) * turns
    return L / 1000 * fill


def choose(oi, costings: list[dict]) -> dict:
    """Return {'code','size','type','length_m','source','ref','dims','note'}"""
    m = master()
    for c in costings:
        basis = str(c.get("Design basis (Claude)", ""))
        mm = re.search(r"\b(MD\d{7}|SP\d{7})\b", basis)
        if mm:
            code = mm.group(1)
            ln = re.search(rf"{code}\s*(\d[\d,]*)\s*m\b", basis)
            r = m.get(code, {})
            return {"code": code, "size": r.get("Drum Size (F x b x t x Ft)", ""), "type": r.get("Drum Type", ""),
                    "length_m": num(ln.group(1)) if ln else None, "source": "COST",
                    "ref": f"{sheet_ref('claude_costings', 'ITEM COSTING', c.get('_row'))} (design basis names {code})", "note": ""}
    if oi.drum_lines:
        dl = sorted(oi.drum_lines, key=lambda d: d["_row"], reverse=True)[0]
        code = str(dl.get("Drum Code", "")).strip().upper()
        r = m.get(code, {})
        return {"code": code, "size": r.get("Drum Size (F x b x t x Ft)") or str(dl.get("Drum Size", "")).replace("DRUM - ", ""),
                "type": dl.get("Drum Type", "") or r.get("Drum Type", ""), "length_m": num(dl.get("Party Std Length (m)")),
                "source": "COST", "ref": sheet_ref("claude_costings", "DRUM LINES (old costings)", dl["_row"]) + f" ({dl.get('Docket No.', '')})", "note": ""}
    name = oi.item_name.upper()
    for code, r in m.items():
        ex = [x.strip().upper() for x in str(r.get("Example cables", "")).split(";")]
        if name in ex:
            lengths = [num(x) for x in re.findall(r"[\d,]+", str(r.get("Std Lengths seen (m)", "")))]
            lengths = [x for x in lengths if x]
            return {"code": code, "size": r.get("Drum Size (F x b x t x Ft)", ""), "type": r.get("Drum Type", ""),
                    "length_m": lengths[0] if len(lengths) == 1 else None, "source": "COST", "ref": r["_ref"] + " (example cables)",
                    "note": "" if len(lengths) == 1 else f"lengths seen with this drum: {r.get('Std Lengths seen (m)', '')}"}
    return {"code": "", "size": "", "type": "", "length_m": None, "source": "TBC", "ref": "", "note": "no drum in costing / DRUM LINES / DRUM MASTER for this item"}


def propose_by_capacity(od_mm: float | None, length_m: float | None, kind: str = "WOOD") -> list[tuple[str, float]]:
    if not od_mm or not length_m:
        return []
    out = []
    for code, r in master().items():
        if str(r.get("Drum Type", "")).upper() != kind:
            continue
        d = parse_size(r.get("Drum Size (F x b x t x Ft)", ""), kind)
        cap = capacity_m(d, od_mm)
        if cap and cap >= length_m:
            out.append((code, d.get("flange_dia", 0), cap))
    out.sort(key=lambda t: t[1])
    return [(c, cap) for c, _, cap in out[:3]]


# ---- drum construction details ------------------------------------------------------------------------------
@functools.lru_cache(maxsize=1)
def bom_lines() -> dict[str, list[dict]]:
    """CLAUDE COSTINGS > DRUM BOM COST 'BOM LINE DETAIL' (from ERP DRUM INDENT > BOM FOR DRUM)."""
    from .common import load_tab
    g = load_tab("claude_costings", "DRUM BOM COST")
    out: dict[str, list[dict]] = {}
    head = None
    for i, r in enumerate(g):
        if r and str(r[0]).strip() == "fg code" and len(r) > 4 and str(r[2]).strip() == "rm CODE":
            head = r
            continue
        if head and r and re.fullmatch(r"(MD|SP)\d{7}", str(r[0]).strip()):
            d = dict(zip(head, r))
            d["_ref"] = sheet_ref("claude_costings", "DRUM BOM COST", i + 1)
            out.setdefault(str(r[0]).strip(), []).append(d)
    return out


def construction(code: str) -> dict:
    """Tie rods / plates / flange from the drum BOM. {'tie_rods': (n, dia_in, len_in, ref), 'flange': (...), 'plates': ...}"""
    out = {}
    for d in bom_lines().get(code, []):
        name = str(d.get("ITEM NAME", ""))
        q = num(d.get("CORRECTED_QTY") or d.get("NEEDED"))
        m = re.search(r"TS\s*\(\s*([\d.]+)\s*'?\s*\*\s*(\d+)\s*/\s*(\d+)", name)
        if m:
            out["tie_rods"] = (int(q or 0), int(m.group(2)) / int(m.group(3)), float(m.group(1)), d["_ref"] + f" '{name}'")
        elif name.upper().startswith("WOODEN FLANGE"):
            out["flange"] = (int(q or 0), name, d["_ref"])
        elif name.upper().startswith("PLATE"):
            out["plates"] = (int(q or 0), name, d["_ref"] + f" '{name}'")
        elif "LEGGING" in name.upper():
            out["legging"] = (q, name, d["_ref"] + f" '{name}'")
    return out


def table_row(F: float, B: float, T: float) -> dict | None:
    """Our past drum details table (dd_dimensions.json 'tables', e.g. DVC DRUM DETAILS.xlsx) with the same F/B/T (+-3 mm)."""
    for t in drawing_dims().get("_tables", []) or []:
        for r in t.get("rows", []):
            try:
                if abs(float(r.get("flange_mm")) - F) <= 3 and abs(float(r.get("barrel_mm")) - B) <= 3 and abs(float(r.get("traverse_mm")) - T) <= 3:
                    return {**r, "_src": f"{t.get('source', '')} [{t.get('sheet', '')}] ({t.get('file_date', '')})"}
            except (TypeError, ValueError):
                continue
    return None


def is10418(F: float, B: float, T: float):
    """IS 10418 Table 1 drum whose flange/barrel/traverse match within the Table-1 tolerance (+-20 mm flange/barrel)."""
    from . import ist
    t1 = ist.T()["is10418_table1_major_dimensions"]
    f = ist._f
    for r in t1["rows"]:
        if abs(f(r[1]) - F) <= 20 and abs(f(r[2]) - B) <= 20 and abs(f(r[6]) - T) <= 20:
            size = r[0].replace("*", "").strip()
            key = size.replace(" ", "")
            t2 = next((x for x in ist.T()["is10418_table2_wooden_components"]["rows"] if x[0].replace(" ", "").replace("*", "") == key), None)
            t4 = next((x for x in ist.T()["is10418_table4_metal_components"]["rows"] if x[0].replace("‡", "").replace("*", "").strip() == key), None)
            return {"size": size, "centre_hole": f(r[3]), "flange_thk": f(t2[1]) if t2 else None,
                    "studs": (int(f(t4[1])), f(t4[2])) if t4 and f(t4[1]) else None,
                    "ref": ist.ref("is10418_table1_major_dimensions", f"drum size {size}") + "; Tables 2 and 4"}
    return None


def min_barrel(cores: int, kv: float | None, od: float):
    """IS 10418 Appendix A recommended minimum barrel diameter (cables for fixed installation)."""
    from . import ist
    kv = kv or 1.1
    if cores <= 1:
        k = 15 if kv <= 11 else 20
    else:
        k = 12 if kv <= 1.1 else 15
    return k * od, ist.ref("is10418_appendixA_min_barrel_dia", f"{'single' if cores <= 1 else 'multi'}-core, {kv:g} kV: {k} D")
