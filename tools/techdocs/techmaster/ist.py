"""IS table look-ups from _work/is_tables.json (copied from the IS copies on the file server; file + page kept).

Every function returns (value, reference) where reference names the standard, table/clause and pdf page.
None when the table does not cover the case - the caller then reports TO CONFIRM.
"""
from __future__ import annotations

import functools
import json
import re

from .common import WORK


@functools.lru_cache(maxsize=1)
def T() -> dict:
    return json.loads((WORK / "is_tables.json").read_text(encoding="utf8"))


def ref(key: str, extra: str = "") -> str:
    t = T()[key]
    std = re.split(r",\s*(?:Fifth|Fourth|Third|Second|First) Reprint", str(t.get("standard", "")))[0]
    std = re.split(r"\s+-\s+", std)[0].strip()
    clause = str(t.get("clause", "")).split("[")[0].strip()
    return f"{std}, {clause}{(' - ' + extra) if extra else ''} (copy: {t.get('file', '')} p{t.get('page', '')})"


def _f(x) -> float | None:
    try:
        return float(str(x).replace(" ", "").replace(",", "."))
    except (TypeError, ValueError):
        return None


def _band(rows, dia, lo_i, hi_i):
    for r in rows:
        lo, hi = _f(r[lo_i]), _f(r[hi_i])
        if (lo is None or dia > lo) and (hi is None or dia <= hi):
            return r
    return None


# ---- conductors (IS 8130) ---------------------------------------------------------------------------------
def r20(material: str, size: float, tinned: bool = False):
    k = "is8130_t2_class2_stranded"
    for r in T()[k]["rows"]:
        if _f(r[0]) == size:
            v = _f(r[7] if material == "AL" else (r[6] if tinned else r[5]))
            return (v, ref(k, f"{size:g} sq mm {'Al' if material == 'AL' else 'Cu'}")) if v else (None, "")
    return None, ""


def min_wires(material: str, size: float, compacted: bool):
    k = "is8130_t2_class2_stranded"
    for r in T()[k]["rows"]:
        if _f(r[0]) == size:
            i = (4 if material == "AL" else 3) if compacted else (2 if material == "AL" else 1)
            v = _f(r[i])
            return (int(v), ref(k, f"min. wires, {'compacted/shaped' if compacted else 'circular non-compacted'}")) if v else (None, "")
    return None, ""


def reduced_neutral(size: float):
    k = "is7098_1_t2_reduced_neutral"
    for r in T()[k]["rows"]:
        if isinstance(r, list) and _f(r[0]) == size:
            return _f(r[1]), ref(k)
    return None, ""


# ---- LT (IS 7098-1 XLPE / IS 1554-1 PVC) ------------------------------------------------------------------
def ins_lt(ins: str, size: float, single_armoured: bool):
    k = "is7098_1_t3_insulation_xlpe" if ins == "XLPE" else "is1554_1_t2_insulation_pvc"
    for r in T()[k]["rows"]:
        if _f(r[0]) == size:
            return _f(r[1] if single_armoured else r[2]), ref(k, f"{size:g} sq mm, {'single core armoured' if single_armoured else 'single core unarmoured / multicore'}")
    return None, ""


def min_from_nominal(t: float) -> float:
    """Tolerance clause (IS 7098-1 cl 9.3 / IS 1554-1 cl 9.3 / IS 7098-2 cl 12.3 / IS 14255 cl 7.3): ti - (0.1 + 0.1 ti)."""
    return round(t - (0.1 + 0.1 * t), 2)


def inner_sheath(std: str, d_laid: float):
    k = {"7098-1": "is7098_1_t5_inner_sheath", "1554-1": "is1554_1_t4_inner_sheath", "7098-2": "is7098_2_table5_inner_sheath"}[std]
    rows = T()[k]["rows"]
    off = 1 if std == "7098-2" else 0
    r = _band(rows, d_laid, off, off + 1)
    return (_f(r[off + 2]), ref(k, f"calculated dia over laid-up cores {d_laid:.1f} mm")) if r else (None, "")


def armour(std: str, d_ua: float, kind: str):
    """kind WIRE -> round wire dia; STRIP -> strip thickness (strip width 4 mm per IS 3975 formed wire / practice)."""
    k = {"7098-1": "is7098_1_t6_armour", "1554-1": "is1554_1_t5_armour", "7098-2": "is7098_2_table6_armour"}[std]
    rows = [r for r in T()[k]["rows"] if _f(r[2]) is not None or str(r[2]).strip() in ("-", "—", "")]
    best = None
    for r in T()[k]["rows"]:
        lo, hi = _f(r[1]), _f(r[2])
        if lo is None and hi is None:
            continue
        if (lo is None or d_ua > lo) and (hi is None or d_ua <= hi):
            best = r
            break
    if kind == "STRIP" and d_ua > 13:
        # Table NOTE: (a) and (b) are two methods of practice; method (a) = 0.8 mm formed wire / strip for all diameters > 13 mm
        a = next((r for r in T()[k]["rows"] if "all diam" in str(r[1]).lower()), None)
        if a and _f(a[3]):
            return _f(a[3]), ref(k, f"method (a): strip / formed wire {_f(a[3]):g} mm for all calculated diameters under armour above 13 mm (here {d_ua:.1f} mm)")
    if not best:
        return None, ""
    v = _f(best[4] if kind == "WIRE" else best[3])
    return (v, ref(k, f"calculated dia under armour {d_ua:.1f} mm, {'round wire dia' if kind == 'WIRE' else 'strip thickness'}")) if v else (None, "")


def outer_sheath(std: str, d_us: float, armoured: bool):
    """Returns ((nominal, minimum), ref). Armoured: only minimum is specified."""
    k = {"7098-1": "is7098_1_t8_outer_sheath", "1554-1": "is1554_1_t7_outer_sheath", "7098-2": "is7098_2_table7_outer_sheath"}[std]
    off = 1 if std == "7098-2" else 0
    rows = T()[k]["rows"]
    for r in rows:
        lo, hi = _f(r[off]), _f(str(r[off + 1]).split("(")[0])
        if (lo is None or d_us > lo) and (hi is None or d_us <= hi):
            nom, mn, amn = _f(r[off + 2]), _f(r[off + 3]), _f(r[off + 4])
            return ((None, amn) if armoured else (nom, mn)), ref(k, f"calculated dia under outer sheath {d_us:.1f} mm, {'armoured' if armoured else 'unarmoured'}")
    return (None, None), ""


# ---- HT (IS 7098-2) ---------------------------------------------------------------------------------------
HT_COL = {3.3: 3, 6.6: 4, 11: 5, 22: 7, 33: 8}  # earthed grades (1.9/3.3 col 3/4 handled below)


def ins_ht(kv: float, size: float, earthed: bool = True, single_armoured: bool = False):
    k = "is7098_2_table4_insulation_thickness"
    t = T()[k]
    if kv <= 3.3:
        col = 2 if single_armoured else 3
        grade = "1.9/3.3 kV" if earthed else "3.3/3.3 kV"
    elif kv <= 6.6:
        col, grade = 4, "3.8/6.6 kV"
    elif kv <= 11:
        col, grade = (5, "6.35/11 kV") if earthed else (6, "11/11 kV")
    elif kv <= 22:
        col, grade = 7, "12.7/22 kV"
    elif kv <= 33:
        col, grade = (8, "19/33 kV") if earthed else (9, "33/33 kV")
    else:
        return None, "", ""
    for r in t["rows"]:
        if _f(r[1]) == size:
            v = _f(r[col])
            return v, ref(k, f"{grade}, {size:g} sq mm"), grade
    return None, "", grade


# ---- fictitious method (IEC 60502-1 Annex A; IS 10462-1 not on the server) ----------------------------------
def dL(size: float):
    k = "iec60502_1_tA1_fictitious_conductor_dia"
    for r in T()[k]["rows"]:
        if _f(r[0]) == size:
            return _f(r[1]), ref(k)
    return None, ""


def k_assembly(n: int):
    k = "iec60502_1_tA2_assembly_coefficient"
    for r in T()[k]["rows"]:
        if str(r[0]).strip() == str(n):
            return _f(r[1]), ref(k, f"{n} cores")
    return None, ""


def tB(Df: float) -> float:
    """IEC 60502-1 A.2.4: fictitious inner covering 0.4 mm up to 40 mm, 0.6 mm above."""
    return 0.4 if Df <= 40 else 0.6


def screen_increase(size: float):
    k = "iec60502_1_annexA_formulae"
    for r in T()[k]["rows"]:
        if str(r[0]).startswith("A.2.5 Table A.3"):
            pairs = [(float(a), float(b)) for a, b in re.findall(r"(\d+(?:\.\d+)?):(\d+(?:[.,]\d+)?)", r[1].replace(",", "."))]
            for a, b in pairs:
                if size <= a:
                    return b, ref(k, "Table A.3")
    return None, ""


# ---- AB cable (IS 14255) ----------------------------------------------------------------------------------
def ab_ins(size: float):
    k = "is14255_table4_insulation"
    for r in T()[k]["rows"]:
        if _f(r[0]) == size:
            return _f(r[1]), ref(k, f"{size:g} sq mm")
    return None, ""


def ab_messenger(phase: float):
    k = "is14255_table3_messenger"
    for r in T()[k]["rows"]:
        if _f(r[1]) == phase:
            return {"size": _f(r[2]), "r20": _f(r[3]), "uts": _f(r[4])}, ref(k, f"phase {phase:g} sq mm")
    return None, ""


# ---- bare conductors (IS 398) ------------------------------------------------------------------------------
def _strand_key(s: str) -> str:
    return re.sub(r"[^0-9./]", "", str(s).split("(")[0])


def conductor_row(family: str, al: str, st: str | None = None, edition: str = "1996"):
    """al '54/3.53', st '7/3.53' -> row dict. Tables by stranding (IS 398 gives no code names)."""
    keys = {"ACSR": ["is398_2_1996_table3_acsr" if edition == "1996" else "is398_2_2025_table3_acsr", "is398_5_table3_acsr_ehv"],
            "AAAC": ["is398_4_table2_aaac"], "AAC": ["is398_1_table2_aac"]}.get(family, [])
    for k in keys:
        t = T()[k]
        cols = t["columns"]
        for r in t["rows"]:
            rd = dict(zip(cols, r))
            strands = [_strand_key(v) for c, v in rd.items() if "Stranding" in c]
            if family == "ACSR":
                if len(strands) >= 2 and strands[0] == _strand_key(al) and (st is None or strands[1] == _strand_key(st)):
                    return rd, ref(k, f"Al {al} + St {st}")
            elif strands and strands[0] == _strand_key(al):
                return rd, ref(k, al)
    return None, ""


def col(rd: dict, *words) -> str | None:
    for c, v in rd.items():
        if all(w.lower() in c.lower() for w in words):
            return v
    return None
