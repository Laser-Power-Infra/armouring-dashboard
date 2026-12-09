"""Production weights: the matching non-chain BOM (MASTER BOM ACTUAL > NON CHAIN BOM), chosen within +-1 % of the
IS BOM (MRP/IS tab), as the costing logic does (CLAUDE COSTINGS run notes: 'BOM U1-C0003-xxxx 0.00 %',
'NO non-chain BOM within 1 % -> IS BOM MRP/IS row', 'rejected: Al below IS').
"""
from __future__ import annotations

import collections
import functools
import re

from .common import load_tab, num, sheet_ref

HEAD_MAP = [  # BOM head text -> layer key
    (r"AL/CU WT|ALLOY|Aluminium Wire Rod|Copper Rod|ALLOY WIRE ROD|ANNEALED COPPER|TIN COPPER|Aluminum Clad", "conductor"),
    (r"^semicon|SEMICON|Semi conducting", "semicon"),
    (r"Insu", "insulation"),
    (r"Copper Tape|COPPER WIRE 0.8|Copper Wire", "metallic_screen"),
    (r"Inner Sheath", "inner_sheath"),
    (r"Armouring|STEEL WIRE|STEEL STRIP|STEEL TAPE|Aluminium STRIP|Aluminium Tape", "armour"),
    (r"Outer Sheath", "outer_sheath"),
    (r"FILLER", "filler"),
    (r"POLY TAPE|BINDER|Polyster", "tapes"),
    (r"Water swellable|WATER|Water Tight|JELLY", "water_blocking"),
    (r"RUBBERIZED|GLASS FIBER", "tapes"),
    (r"Grease", "grease"),
]


def _layer(head: str, rm: str) -> str:
    for rx, k in HEAD_MAP:
        if re.search(rx, head or "", re.I):
            return k
    for rx, k in HEAD_MAP:
        if re.search(rx, rm or "", re.I):
            return k
    return "other"


@functools.lru_cache(maxsize=1)
def _bom_tables():
    v = load_tab("master_bom", "NON CHAIN BOM")
    top, heads, hdr = v[0], v[1], v[2]
    cols = []
    for i, name in enumerate(hdr):
        if i < 7 or not name or name.startswith("NOT FOUND"):
            continue
        head = (heads[i] if i < len(heads) else "") or (top[i] if i < len(top) else "")
        cols.append((i, name, _layer(head, name)))
    boms = collections.defaultdict(list)
    for rno, r in enumerate(v[3:], start=4):
        if not r or not r[0]:
            continue
        rms = {}
        for i, name, layer in cols:
            x = num(r[i]) if i < len(r) else None
            if x:
                rms[name] = (x, layer)
        boms[r[0].strip().upper()].append({"row": rno, "bom_code": r[3] if len(r) > 3 else "", "total": num(r[6]) if len(r) > 6 else None,
                                            "pct_dif_is": r[5] if len(r) > 5 else "", "rms": rms})
    m = load_tab("master_bom", "MRP/IS")
    mh = m[1]
    isb = {}
    for rno, r in enumerate(m[2:], start=3):
        if len(r) < 4 or not r[2]:
            continue
        d = {mh[i]: r[i] for i in range(min(len(mh), len(r))) if mh[i]}
        d["_row"] = rno
        isb[r[2].strip().upper()] = d
    return boms, isb


def is_bom(code: str) -> dict | None:
    return _bom_tables()[1].get(code.upper())


def choose(code: str) -> dict:
    """Return {'status', 'bom', 'is', 'layers': {layer: kg/km}, 'total', 'ref', 'note'}."""
    boms, isb = _bom_tables()
    cands = boms.get(code.upper(), [])
    isrow = isb.get(code.upper())
    is_total = num(isrow.get("SUM")) if isrow else None
    is_cond = num(isrow.get("AL/CU WT.")) if isrow else None
    best, note = None, ""
    rejected = []
    if is_total:
        scored = []
        for b in cands:
            if not b["total"]:
                continue
            dif = (b["total"] - is_total) / is_total * 100
            cond = sum(x for x, l in b["rms"].values() if l == "conductor")
            if is_cond and cond and cond < is_cond * 0.99:
                rejected.append(f"{b['bom_code']} (conductor {cond:.1f} < IS {is_cond:.1f})")
                continue
            if abs(dif) <= 1.0:
                scored.append((abs(dif), dif, b))
        if scored:
            scored.sort(key=lambda t: t[0])
            _, dif, best = scored[0]
            note = f"non-chain BOM {best['bom_code']} {dif:+.2f}% vs IS BOM"
    out = {"status": "", "bom": best, "is": isrow, "layers": {}, "total": None, "ref": "", "note": note, "rejected": rejected}
    if best:
        lay = collections.defaultdict(float)
        for name, (x, l) in best["rms"].items():
            lay[l] += x
        out.update(status="BOM", layers=dict(lay), total=best["total"],
                   ref=sheet_ref("master_bom", "NON CHAIN BOM", best["row"]) + f" BOM {best['bom_code']}")
    elif isrow:
        lay = {}
        for col, l in (("AL/CU WT.", "conductor"), ("AL ALLOY", "conductor"), ("semicon", "semicon"), ("Insu. - type (xlpe/pvc)", "insulation"),
                       ("Inner Sheath", "inner_sheath"), ("Armouring", "armour"), ("Outer Sheath", "outer_sheath"), ("FILLER", "filler"),
                       ("POLY TAPE", "tapes"), ("Copper Tape - 0.03 mm", "metallic_screen"), ("Copper Tape - 0.045 mm", "metallic_screen"),
                       ("Copper Tape - 0.050 mm", "metallic_screen"), ("Copper Tape - 0.060 mm", "metallic_screen"), ("Copper Tape -50X0.10", "metallic_screen"),
                       ("Water swellable Tape", "water_blocking"), ("SEMICON TAPE", "semicon")):
            x = num(isrow.get(col))
            if x:
                lay[l] = lay.get(l, 0) + x
        out.update(status="IS_BOM", layers=lay, total=is_total, ref=sheet_ref("master_bom", "MRP/IS", isrow["_row"]),
                   note=("no non-chain BOM within +-1 % of IS BOM" if cands else "no non-chain BOM for this item") + " -> IS BOM (MRP/IS)")
    else:
        out["status"] = "NONE"
        out["note"] = "item not in NON CHAIN BOM nor MRP/IS"
    return out
