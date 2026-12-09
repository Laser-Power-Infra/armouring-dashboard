"""Find our past documents (GTP sent / approved GTP / CSD / drum drawing) that belong to an offered item."""
from __future__ import annotations

import collections
import functools
import re

from .itemparse import Item
from .keys import first_number
from .offered import OfferedItem, utility_key
from .pastdocs import load_index
from .pastgtp import parse_file

LT_FAMS = {"LT_POWER_XLPE", "LT_POWER_PVC", "CONTROL_CABLE", "SERVICE_CABLE"}
COND_FAMS = {"ACSR", "AAAC", "AAC", "AL59", "HTLS"}


@functools.lru_cache(maxsize=1)
def _ix():
    ix = load_index()
    by_code = collections.defaultdict(list)
    seg_keys = []
    for d in ix:
        for c in d["codes"]:
            by_code[c].append(d)
        keys = set()
        for s in d["segments"]:
            k = utility_key(s)
            keys.add(k)
            m = re.search(r"\(([A-Z][A-Z0-9 &-]{1,20})\)", s.upper())
            if m:
                keys.add(m.group(1).replace(" ", ""))
            if re.search(r"open\s*market", s, re.I):
                keys.add("Open Market")
        d["_ukeys"] = keys
        seg_keys.append(d)
    return ix, by_code


def docs_for_utility(utility: str, kind: str | None = None) -> list[dict]:
    ix, _ = _ix()
    u = utility.upper()
    out = []
    for d in ix:
        if kind and d["kind"] != kind:
            continue
        ks = {k.upper() for k in d["_ukeys"]}
        if u in ks or (len(u) > 12 and any(u in k for k in ks)):
            out.append(d)
    return out


def docs_for_code(code: str, kind: str | None = None) -> list[dict]:
    _, by_code = _ix()
    return [d for d in by_code.get(code.upper(), []) if not kind or d["kind"] == kind]


def _ins_of(text: str) -> str | None:
    t = text.upper()
    if "XLPE" in t or "2X" in t:
        return "XLPE"
    if re.search(r"\bA?Y(W|F|WA|FA)?Y\b", t):
        return "PVC"
    if "PVC" in t and "XLPE" not in t:
        return "PVC"
    return None


def column_matches(col: dict, it: Item) -> bool:
    if it.family in COND_FAMS:
        # the column's own header / stranding rows must name this conductor (a sheet title listing several does not count)
        own = (col.get("header", "") + " " + " ".join(v[0] for k, v in col["values"].items()
                                                       if "no_dia_wires" in k or k in ("cores_size", "conductor.code_name", "type_size"))).lower()
        o = own.replace(" ", "")
        ex = it.extra
        # same code name is used for ACSR and AAAC (e.g. PANTHER): the column must not belong to another family
        fam_blob = (col.get("sheet", "") + " " + col.get("header", "") + " " + " ".join(v[0] for v in col["values"].values())).upper()
        fams = {f for f in ("ACSR", "AAAC", "AAC", "AL59", "AL-59") if re.search(rf"\b{f}\b", fam_blob)}
        mine = {"AL59": {"AL59", "AL-59"}}.get(it.family, {it.family})
        if fams and not (fams & mine):
            return False
        # overall diameter stated in the column must fit this stranding (+-4 %), else it is another conductor
        od_exp = _strand_od(ex)
        od_col = first_number(col["values"].get("overall_dia", [""])[0])
        if od_exp and od_col and abs(od_col - od_exp) / od_exp > 0.04:
            return False
        strand = (ex.get("stranding_name") or "").replace(" ", "").lower()
        if strand and strand in o:
            return True
        if ex.get("al_wires"):
            al = f"{ex['al_wires']}/{ex['al_dia']:.2f}".rstrip("0").rstrip(".")
            alts = {al, f"{ex['al_wires']}/{ex['al_dia']:.2f}"}
            if any(x in o for x in alts):
                if not ex.get("st_wires"):
                    return True
                st = {f"{ex['st_wires']}/{ex['st_dia']:.2f}", f"{ex['st_wires']}/{ex['st_dia']:.2f}".rstrip("0").rstrip(".")}
                if any(x in o for x in st):
                    return True
        cn = (ex.get("code_name") or "").lower().split()
        return bool(cn and cn[0].replace("racoon", "raccoon") in o.replace("racoon", "raccoon"))
    if col.get("cores") is None or col.get("size") is None or it.cores is None or it.size is None:
        return False
    if abs(col["cores"] - it.cores) > 0.01 or abs(col["size"] - it.size) > 0.01:
        return False
    kv = col.get("kv")
    if it.family in ("HT_POWER_XLPE", "HT_AB_CABLE"):
        if kv is None or it.voltage_kv is None or abs(kv - it.voltage_kv) > 0.6:
            return False
    elif kv and kv > 1.5:
        return False
    blob = (col.get("header", "") + " " + col["values"].get("insulation.material", [""])[0] + " " + col["values"].get("cores_size", [""])[0]
            + " " + col["values"].get("cable_code", [""])[0] + " " + col.get("sheet", ""))
    ins = _ins_of(col.get("sheet", "")) or _ins_of(blob)
    if it.insulation and ins and ins != it.insulation:
        return False
    if it.material:
        mat = col["values"].get("conductor.material", [""])[0].upper()
        if mat:
            if it.material == "CU" and ("ALUMIN" in mat and "COPPER" not in mat):
                return False
            if it.material == "AL" and ("COPPER" in mat and "ALUMIN" not in mat):
                return False
    if it.armour == "UNARMOURED" and col["values"].get("armour.material"):
        mat = col["values"]["armour.material"][0].upper()
        if "NOT APPLICABLE" not in mat and "N/A" not in mat and "NA" != mat.strip():
            return False
    return True


def past_gtp_columns(oi: OfferedItem, it: Item) -> list[dict]:
    """GTP columns for this item: approved (server Approved GTP folder) and sent (GTP_WORKING) - same utility only."""
    docs = [d for d in docs_for_utility(oi.utility, "GTP") if d["ext"] in (".xlsx", ".xls", ".docx")]
    docs += [d for d in docs_for_code(oi.item_code, "GTP") if d not in docs and d["ext"] in (".xlsx", ".xls", ".docx")]
    out = []
    for d in docs:
        for col in parse_file(d["path"]):
            if column_matches(col, it):
                out.append({**col, "doc": d})
    # several columns of one sheet for the same size (e.g. wire- and strip-armoured): keep those whose armour agrees
    if it.armour in ("WIRE", "STRIP"):
        groups: dict = {}
        for c in out:
            groups.setdefault((c["doc"]["path"], c["sheet"]), []).append(c)
        keep = []
        for g in groups.values():
            agree = [c for c in g if _armour_of(c) == it.armour]
            other = [c for c in g if _armour_of(c) not in (None, it.armour)]
            if agree:
                keep += agree
            elif len(g) == 1:
                # single column with the other armour type: another ERP item unless the document is this item's docket
                if _armour_of(g[0]) in (None, it.armour) or (g[0]["doc"].get("docket") and g[0]["doc"]["docket"] in oi.dockets):
                    keep += g
            else:
                keep += [c for c in g if c not in other]
        out = keep
    out.sort(key=lambda c: c["doc"]["date"], reverse=True)
    return out


def _armour_of(col: dict) -> str | None:
    t = " ".join(col["values"].get(k, [""])[0] for k in ("armour.type", "armour.material", "armour.armour_dims")) + " " + col.get("header", "")
    w = bool(re.search(r"wire", t, re.I))
    s = bool(re.search(r"strip|flat|tape|\d\s*[x×]\s*0?\.\d", t, re.I))
    return "WIRE" if w and not s else "STRIP" if s and not w else None


def _strand_od(ex: dict) -> float | None:
    """Geometric overall diameter of a concentric-lay conductor from its stranding (wires touching)."""
    from .geometry import layer_counts
    try:
        n, d = int(ex["al_wires"]), float(ex["al_dia"])
    except (KeyError, TypeError, ValueError):
        return None
    if ex.get("st_wires"):
        sn, sd = int(ex["st_wires"]), float(ex["st_dia"])
        core = sd * {1: 1, 7: 3, 19: 5, 37: 7}.get(sn, 3)
        return core + 2 * d * len(layer_counts(n, core / 2, d))
    return d * (2 * len(layer_counts(n, 0, d)) - 1)
