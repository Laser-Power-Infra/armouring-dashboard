"""Resolve every GTP particular for one offered item, with its source, and the geometry for the CSD.

Source order (costing rule 10-Nov-26): docket spec (L1) > same-utility spec (L2, Specification Master) > approved GTP (L3)
> GTP sent to the same utility (L4) > IS (L5, calculated practically with the costing logic's production allowances).
Weights = production BOM. A past value that breaks an IS minimum is NOT taken into the master (it goes to the comparative).
"""
from __future__ import annotations

import collections
import functools
import math
import re

from . import ist
from .bom import choose as choose_bom
from .common import COMPANY, sheet_ref, tab_records
from .geometry import core_layout, layer_counts
from .itemparse import IS_CODES, Item
from .keys import first_number
from .offered import utility_key
from .values import TBC, V, ValueSet

ADDRESS = ("Works 1: NH-6, Poly Park, Dhulagori, Howrah-711302, West Bengal; "
           "Works 2: Vidyasagar Industrial Park, Kharagpur, Paschim Medinipur, West Bengal-721301")
FMT_SRC = "LPI GTP format (our 2025-26 GTPs; files listed in _work/format/gtp_layouts.json)"

# Costing logic production allowances (CLAUDE COSTINGS > PENDING COSTINGS 'Spec / source basis'):
INS_PRACTICAL = 1.05      # insulation nominal + 5 % (eccentricity)
IS_PRACTICAL = 0.1        # inner sheath table value + 0.1 mm
OS_PRACTICAL = 0.2        # outer sheath minimum + 0.2 mm (eccentricity)
COST_SRC = "costing logic (CLAUDE COSTINGS > PENDING COSTINGS 'Spec / source basis': insulation nominal +5 %, inner sheath +0.1 mm, outer sheath min +0.2 mm)"
COVERAGE_MIN = 0.90       # IS 7098-1 / IS 1554-1 Amd 5 cl 13.1.2 + Appendix C

# A past value is taken only if its text fits the particular (utility formats often shift rows / sections).
TEXT_CHECK = {
    "conductor.material": r"alu|copper|\bcu\b|\bal\b|aac|alloy",
    "insulation.material": r"xlpe|pvc|polyeth|epr|cross",
    "inner_sheath.material": r"pvc|pe\b|polyeth|st.?[12]|compound|frls|lszh|extruded|tape|bedding",
    "outer_sheath.material": r"pvc|pe\b|hdpe|polyeth|st.?[12]|compound|frls|lszh|fr\b",
    "filler.material": r"pvc|pp\b|polyprop|compound|filler|jute|non.?hygro|rubber|extruded",
    "armour.material": r"steel|alumin|g\.?i\b|galv|wire|strip",
    "conductor.shape": r"circ|sector|shap|compact|strand|solid|round",
    "outer_sheath.colour": r"black|grey|gray|red|blue|yellow|green|orange|white|brown",
    "drum_type": r"wood|steel|drum|reel",
    "metallic_screen.material": r"copper|cu\b|alumin|tape|wire",
}

NUMERIC_IS_FLOOR = {"insulation.thickness_nom", "insulation.thickness_min", "inner_sheath.thickness_min", "outer_sheath.thickness_min"}


@functools.lru_cache(maxsize=1)
def _spec_master():
    idx = collections.defaultdict(list)
    for r in tab_records("spec_master", "Specification Master"):
        m = re.search(r"@\s*([A-Z]{2}\d{7})", r.get("PROPOSE ERP ITEM NAME @ CODE", ""))
        if m:
            idx[(m.group(1), utility_key(r.get("Utility", "")))].append(r)
    return idx


def spec_master_row(code: str, utility: str) -> dict | None:
    rows = _spec_master().get((code, utility))
    return rows[-1] if rows else None


def _pf(x) -> float | None:
    return first_number(x)


def _fmt(x, nd=2) -> str:
    if x is None:
        return ""
    s = f"{x:.{nd}f}".rstrip("0").rstrip(".")
    return s


class Ctx:
    def __init__(self, oi, it: Item, past_cols: list[dict], costings: list[dict], drum: dict):
        self.oi, self.it, self.cols, self.costings, self.drum = oi, it, past_cols, costings, drum
        self.vs = ValueSet()
        self.notes: list[str] = []
        self.bom = choose_bom(it.code)
        self.sm = spec_master_row(it.code, oi.utility)
        self.rejected: list[dict] = []   # past values below IS (for the comparative)
        self.is_limits: dict[str, tuple[float, str, str]] = {}   # key -> (limit, IS reference, 'min' | 'max')

    # -- helpers -------------------------------------------------------------------------------------------
    def put(self, key, value, level, source, num=None, unit="", note=""):
        if value is None or value == "":
            return
        self.vs.offer(V(key, str(value), level, source, num if num is not None else _pf(value) if isinstance(value, (int, float)) else None, unit, note))

    def force(self, key, value, level, source, num=None, unit="", note=""):
        self.vs.force(V(key, str(value), level, source, num, unit, note))

    def past(self, key) -> list[tuple[str, float | None, str, str]]:
        """[(raw, number, level, source)] for this key from approved (L3) / sent (L4) GTP columns, newest first."""
        out = []
        for c in self.cols:
            if not (c["doc"].get("approved") or c.get("same_util")):
                continue   # a GTP sent to another utility is not an admissible source
            v = c["values"].get(key)
            if not v:
                continue
            lvl = "L3" if c["doc"].get("approved") else "L4"
            src = f"{'approved GTP' if lvl == 'L3' else 'GTP sent'} {c['doc']['path']} [{c['sheet']}!{v[1]}] ({c['doc']['date']})"
            out.append((v[0], _pf(v[0]), lvl, src))
        out.sort(key=lambda t: t[2])  # L3 before L4 (stable: newest first inside a level)
        return out

    def from_past(self, key, unit="", numeric=True, floor: float | None = None, floor_ref: str = "", ceiling: float | None = None):
        for raw, n, lvl, src in self.past(key):
            rx = TEXT_CHECK.get(key)
            if rx and not re.search(rx, raw, re.I):
                self.rejected.append({"key": key, "value": raw, "src": src, "rule": "text does not describe this particular (misplaced cell in the past GTP)"})
                continue
            if numeric and key == "armour.armour_dims":
                nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", raw)]
                n = (min(nums[:2]) if self.it.armour == "STRIP" and len(nums) >= 2 else (nums[0] if nums else None))
            if numeric and n is None:
                continue
            if numeric and re.search(r"\d\s*C\s*[X×*]|\bX\s*\d+\s*(SQ|MM)", raw, re.I) and not key.startswith("drum"):
                self.rejected.append({"key": key, "value": raw, "src": src, "rule": "not a value for this particular (misplaced cell in the past GTP)"})
                continue
            lo, hi = self._plausible(key, floor)
            if numeric and not (lo <= n <= hi):
                self.rejected.append({"key": key, "value": raw, "src": src, "rule": f"implausible for this particular (outside {lo:g}-{hi:g}) - misread or wrong cell"})
                continue
            if numeric and floor is not None and n < floor - 1e-9:
                self.rejected.append({"key": key, "value": raw, "src": src, "rule": f"below IS minimum {floor:g} ({floor_ref})"})
                continue
            if numeric and ceiling is not None and n > ceiling + 1e-9:
                self.rejected.append({"key": key, "value": raw, "src": src, "rule": f"above IS maximum {ceiling:g} ({floor_ref})"})
                continue
            self.put(key, raw.strip() if not numeric else _fmt(n, 4), lvl, src, n, unit)
            return n if numeric else raw
        return None

    def _plausible(self, key, floor):
        S = self.it.size or 0
        if key == "conductor.diameter" and S:
            d = 1.128 * math.sqrt(S)
            return 0.75 * d, 1.4 * d
        if ".thickness" in key:
            mult = 1.6 if key.startswith("insulation.") else 2.2 if key.startswith("outer_sheath") else 3.5
            return 0.05, (mult * floor if floor else 15.0)
        if key == "armour.armour_dims":
            return 0.3, 6.5
        if key.endswith("no_wires"):
            return 1, 200
        if key == "overall_dia":
            return 2, 200
        if key in ("messenger.diameter", "street_light.diameter"):
            sz = (self.it.extra.get("messenger") or (0, 0))[1] if key.startswith("messenger") else (self.it.extra.get("street_light") or (0, 0))[1]
            if sz:
                return 0.95 * 1.128 * math.sqrt(sz), 1.128 * math.sqrt(sz) + 8
        if key.endswith(".diameter"):
            return 1.0, 200
        if key == "drum_length":
            return 20, 20000
        if key == "cable_weight":
            return 1, 100000
        return -1e18, 1e18

    def sm_val(self, field):
        if self.sm and str(self.sm.get(field, "")).strip():
            return str(self.sm[field]).strip(), (f"utility spec as captured in {sheet_ref('spec_master', 'Specification Master', self.sm['_row'])} "
                                                 f"(first docket {self.sm.get('FIRST DOCKET NO', '')})")
        return None, None

    def bom_rm(self, rx) -> list[tuple[str, float]]:
        b = self.bom.get("bom")
        if not b:
            return []
        return [(n, x) for n, (x, l) in b["rms"].items() if re.search(rx, n, re.I)]


# ===========================================================================================================
def resolve(oi, it: Item, past_cols, costings, drum) -> tuple[ValueSet, dict, list[str], Ctx]:
    c = Ctx(oi, it, past_cols, costings, drum)
    fam = it.family
    c.put("manufacturer", f"{COMPANY}, {ADDRESS}", "STD", FMT_SRC + "; company name per standing rule 16/23-Nov-26")
    if fam in ("ACSR", "AAAC", "AAC", "AL59", "HTLS"):
        geom = _bare_conductor(c)
    elif fam == "COVERED_CONDUCTOR":
        geom = _covered(c)
    elif fam in ("LT_AB_CABLE", "HT_AB_CABLE"):
        geom = _ab(c)
    else:
        geom = _cable(c)
    _common_tail(c)
    return c.vs, geom, c.notes, c


# ----------------------------------------------------------------------------------------------------------
def _common_tail(c: Ctx):
    it = c.it
    # weight = production BOM (rule): non-chain BOM within +-1 % of IS BOM, else IS BOM
    b = c.bom
    if b["status"] in ("BOM", "IS_BOM") and b["total"]:
        c.force("cable_weight", _fmt(b["total"], 1), "BOM", f"{b['ref']} - {b['note']} (RM consumption kg/km)", b["total"], "kg/km")
    else:
        c.from_past("cable_weight", "kg/km")
        c.vs.tbc("cable_weight", "no non-chain BOM and no IS BOM (MRP/IS) for this ERP item; no past GTP value", "kg/km")
    # drum
    d = c.drum
    if d.get("code"):
        c.put("drum_code", f"{d['code']} - {d['size']}", "COST", d["ref"])
        c.put("drum_type", ("Wooden drum" if str(d.get("type", "")).upper().startswith("WOOD") else "Steel drum" if str(d.get("type", "")).upper().startswith("STEEL") else d.get("type", "")) + " (IS 10418 construction)", "COST", d["ref"])
    else:
        c.from_past("drum_type", numeric=False)
        c.vs.tbc("drum_type", "no drum in this docket's costing, DRUM LINES or DRUM MASTER for this item")
        c.vs.tbc("drum_code", "no drum chosen by the costing for this item")
    if d.get("length_m"):
        c.put("drum_length", f"{_fmt(d['length_m'], 0)} ± 5%", "COST", d["ref"] + " (packing length used in costing)", d["length_m"], "m")
    else:
        c.from_past("drum_length", "m")
        c.vs.tbc("drum_length", "packing length not in costing / DRUM LINES; take from the utility spec", "m")
    for k, rsn in (("non_standard_length", "per utility spec"), ("qty_tolerance", "per utility spec / PO")):
        if not c.from_past(k, numeric=False):
            c.vs.tbc(k, rsn)
    for k in ("current_ground", "current_air", "current_duct", "sc_current", "capacitance", "reactance", "conductor.ac_resistance"):
        if c.vs.get(k):
            continue
        c.from_past(k)
    for k, unit in (("current_ground", "A"), ("current_air", "A"), ("current_duct", "A"), ("sc_current", "kA"),
                    ("capacitance", "µF/km"), ("reactance", "Ohm/km"), ("conductor.ac_resistance", "Ohm/km")):
        c.vs.tbc(k, "rating / electrical parameter - not in IS tables on file; no spec, approved or sent GTP value for this item+utility", unit)


# ----------------------------------------------------------------------------------------------------------
def _material_text(c: Ctx, field: str, fallback: tuple[str, str, str] | None):
    v, src = c.sm_val(field)
    if v:
        return v, "L2", src
    if fallback:
        return fallback
    return None


def _cable(c: Ctx) -> dict:
    it, fam = c.it, c.it.family
    ht = fam == "HT_POWER_XLPE"
    ins = it.insulation or ("XLPE" if ht else None)
    std = "7098-2" if ht else ("7098-1" if ins == "XLPE" else "1554-1")
    armoured = it.armour not in (None, "UNARMOURED")
    n = it.cores or 1
    n_int = int(math.ceil(n))
    half = n % 1 > 0
    S = it.size
    mat = it.material
    name_src = f"ERP item name '{it.name}' ({it.code})"

    # header
    kv_txt = "1.1 kV"
    grade = None
    if ht and it.voltage_kv:
        past_grade = c.from_past("voltage_grade", numeric=False)
        _, _, grade = ist.ins_ht(it.voltage_kv, S or 0)
        if not past_grade:
            c.put("voltage_grade", f"{grade} (earthed)", "ITEM", name_src + f"; IS 7098-2 grade for U = {it.voltage_kv:g} kV, earthed system",
                  note="unearthed grade only if the utility spec says so")
    elif fam in ("LT_POWER_XLPE", "LT_POWER_PVC", "CONTROL_CABLE", "SERVICE_CABLE", "SIGNALLING_CABLE", "INSTRUMENTATION", "CONCENTRIC_CABLE"):
        c.put("voltage_grade", kv_txt, "ITEM", name_src + " (1.1 kV family)" if not it.voltage_kv else name_src)
    code = _cable_code(it, ins, armoured)
    c.put("type_size", f"{_fmt(n)}C X {_fmt(S)} SQMM {code} {grade or kv_txt}{(' ' + it.frls) if it.frls else ''}".replace("  ", " "), "ITEM",
          name_src + "; cable code letters per IS 7098-1 cl 17.3 / IS 7098-2 cl 21.3")
    c.put("frequency", "50 Hz", "STD", FMT_SRC)
    stds = {"7098-2": "IS 7098 (Part 2):2011", "7098-1": "IS 7098 (Part 1):1988", "1554-1": "IS 1554 (Part 1):1988"}[std]
    c.put("standard", f"{stds}, IS 8130:1984, IS 3975:1999 (armour), IS 5831:1984 (PVC), IS 10418:1982 (drums)" if armoured
          else f"{stds}, IS 8130:1984, IS 5831:1984 (PVC), IS 10418:1982 (drums)", "L5", "IS applicable to the family (" + IS_CODES.get(fam, "") + ")")
    if fam in ("SIGNALLING_CABLE", "RAILWAY_QUAD", "INSTRUMENTATION"):
        c.vs.vals["standard"] = V("standard", TBC, "TBC", "RDSO / utility specification governs this cable - not on file for this docket")
    if ins == "XLPE":
        c.put("max_temp_cont", "90", "L5", ist.ref("is7098_1_16_tests_voltage_temp", "cl 1.4") if not ht else ist.ref("is7098_2_insulation_properties_temp_IR", "cl 1.2"), 90, "Deg C")
        c.put("max_temp_sc", "250", "L5", ist.ref("is7098_1_16_tests_voltage_temp", "cl 1.4") if not ht else ist.ref("is7098_2_insulation_properties_temp_IR", "cl 1.2"), 250, "Deg C")
    elif ins == "PVC":
        sm_ins, _ = c.sm_val("Insulation")
        hr = bool(sm_ins and re.search(r"type\s*c|HR", sm_ins, re.I))
        if sm_ins:
            c.put("max_temp_cont", "85" if hr else "70", "L5", ist.ref("is1554_1_conductor_temp_and_class", "cl 1.3, " + ("heat resisting (Type C)" if hr else "general purpose (Type A)") + f" - insulation type from spec: {sm_ins}"))
            c.put("max_temp_sc", "160", "L5", ist.ref("is1554_1_conductor_temp_and_class", "cl 1.3"))
        else:
            c.from_past("max_temp_cont")
            c.from_past("max_temp_sc")
            c.vs.tbc("max_temp_cont", "PVC insulation type (Type A 70 °C / Type C 85 °C) not stated in item name or spec")
            c.put("max_temp_sc", "160", "L5", ist.ref("is1554_1_conductor_temp_and_class", "cl 1.3"))

    # conductor
    if S is None:
        c.vs.tbc("conductor.size_sqmm", "size not in item name")
        return {"kind": "none"}
    c.put("conductor.size_sqmm", _fmt(S), "ITEM", name_src, S, "Sqmm")
    if mat == "AL":
        c.put("conductor.material", "Aluminium, H4 grade, Class 2 of IS 8130", "STD", FMT_SRC + " (wording 'H4 Grade Aluminium as per Class-2 of IS:8130'); material from item name")
    elif mat == "CU":
        c.put("conductor.material", "Plain annealed copper, Class 2 of IS 8130", "ITEM", name_src + "; IS 8130 class 2")
    else:
        c.vs.tbc("conductor.material", "conductor material not in item name")
    r, rr = ist.r20(mat or "", S)
    if r:
        c.put("conductor.dc_resistance", _fmt(r, 4), "L5", rr, r, "Ohm/km")
        c.is_limits["conductor.dc_resistance"] = (r, rr, "max")
    else:
        c.vs.tbc("conductor.dc_resistance", f"size {S:g} not in IS 8130 Table 2")
    shape = c.from_past("conductor.shape", numeric=False)
    if not shape and it.compact_circular:
        shape = "Stranded compacted circular"
        c.put("conductor.shape", shape, "ITEM", name_src + " ('CC' = compacted circular)")
    if not shape and S <= 6 and fam == "CONTROL_CABLE":
        pass
    if not shape:
        c.vs.tbc("conductor.shape", "shape (circular / compacted circular / sector) not stated in item name, spec or past GTP")
    compacted = bool(shape and re.search(r"compact|sector|shaped", str(shape), re.I))
    mw_c, mref = ist.min_wires(mat or "CU", S, True)
    mw_n, _ = ist.min_wires(mat or "CU", S, False)
    if mw_c:
        c.is_limits["conductor.no_wires"] = ((mw_c if compacted or not shape else mw_n) or mw_c, mref, "min")
    past_nw = c.from_past("conductor.no_wires", "Nos", floor=(mw_c if compacted else mw_n))
    if not past_nw:
        if shape:
            mw = mw_c if compacted else mw_n
            if mw:
                c.put("conductor.no_wires", str(mw), "L5", mref.replace("compacted/shaped", "compacted/shaped" if compacted else "circular non-compacted"), mw, "Nos")
        elif mw_c or mw_n:
            c.put("conductor.no_wires", f"{mw_n or '-'} (circular non-compacted) / {mw_c or '-'} (compacted or shaped)", "L5", mref.split(" - ")[0], None, "Nos",
                  note="final value depends on conductor shape (TO CONFIRM)")
    dl, dlref = ist.dL(S)
    d_cond = c.from_past("conductor.diameter", "mm")
    if not d_cond and dl:
        d_cond = dl
        c.put("conductor.diameter", _fmt(dl, 1), "CALC", f"fictitious conductor diameter dL, {dlref} (IS 10462-1 fictitious method not on file)", dl, "mm",
              note="calculation diameter, not the measured production diameter")
    if not d_cond:
        c.vs.tbc("conductor.diameter", "no fictitious / production diameter for this size")
        d_cond = 1.13 * math.sqrt(S)

    # HT screens
    screen_add = 0.0
    cs_t = is_t = None
    if ht:
        c.put("conductor_screen.material", "Extruded semi-conducting compound", "L5", ist.ref("is7098_2_screening_clauses", "cl 11.1"))
        c.put("conductor_screen.type", "Extruded", "L5", ist.ref("is7098_2_screening_clauses", "cl 11.1"))
        cs_t = c.from_past("conductor_screen.thickness_nom", "mm") or c.from_past("conductor_screen.thickness_min", "mm")
        if not cs_t:
            c.vs.tbc("conductor_screen.thickness_nom", "IS 7098-2 gives no conductor-screen thickness; utility spec / approved GTP needed", "mm")
        c.put("insulation_screen.material", "Extruded semi-conducting compound (non-metallic part)", "L5", ist.ref("is7098_2_screening_clauses", "cl 13.2, 13.3"))
        c.put("insulation_screen.type", "Extruded", "L5", ist.ref("is7098_2_screening_clauses", "cl 13.3"))
        is_t = c.from_past("insulation_screen.thickness_nom", "mm") or c.from_past("insulation_screen.thickness_min", "mm")
        if not is_t:
            c.vs.tbc("insulation_screen.thickness_nom", "IS 7098-2 gives no insulation-screen thickness; utility spec / approved GTP needed", "mm")
        tape = c.bom_rm(r"copper tape")
        cu_wire = c.bom_rm(r"copper wire")
        if tape:
            m = re.search(r"(\d+)\s*X\s*(0\.\d+)|-\s*(0\.\d+)", tape[0][0], re.I)
            th = m.group(2) or m.group(3) if m else None
            c.put("metallic_screen.material", "Copper tape (non-magnetic), lapped" + (f", {m.group(1)} mm wide" if m and m.group(1) else ""), "BOM",
                  f"{c.bom['ref']} RM '{tape[0][0]}' {tape[0][1]:g} kg/km")
            if th:
                c.put("metallic_screen.thickness_nom", th, "BOM", f"{c.bom['ref']} RM '{tape[0][0]}'", float(th), "mm")
        elif cu_wire or "screen" in it.extra:
            c.put("metallic_screen.material", "Copper wire screen" + (" (CWS)" if "screen" in it.extra else ""), "ITEM" if "screen" in it.extra else "BOM",
                  name_src if "screen" in it.extra else f"{c.bom['ref']} RM '{cu_wire[0][0]}'")
        else:
            c.from_past("metallic_screen.material", numeric=False)
        c.from_past("metallic_screen.thickness_nom", "mm")
        c.vs.tbc("metallic_screen.material", "metallic screen not in BOM / spec / past GTP (IS 7098-2 cl 13.4: non-magnetic tape / wire)")
        c.vs.tbc("metallic_screen.thickness_nom", "copper tape size not in BOM / spec / past GTP", "mm")
        # IEC 60502-1 A.2.5: increase depends on the SCREEN area (Table A.3); a lapped tape screen whose total thickness
        # (two layers) is below 0.15 mm adds nothing.
        t_tape = c.vs.n("metallic_screen.thickness_nom")
        mat_txt = (c.vs.get("metallic_screen.material").value if c.vs.get("metallic_screen.material") else "").lower()
        if t_tape and "tape" in mat_txt and 2 * t_tape < 0.15:
            screen_add, incref = 0.0, f"IEC 60502-1 A.2.5 a): lapped tape total thickness 2 x {t_tape:g} < 0.15 mm -> no increase"
        else:
            area = None
            m_a = re.search(r"(\d+(?:\.\d+)?)\s*SQ", str(it.extra.get("screen_area", "")), re.I)
            if m_a:
                area = float(m_a.group(1))
            inc, incref = ist.screen_increase(area) if area else (None, "")
            screen_add = inc or 0.0
            if not area:
                incref = "metallic screen area not known - no increase included (IEC 60502-1 A.2.5; TO CONFIRM)"
                c.notes.append("fictitious diameter: metallic screen increase not included (screen size TO CONFIRM)")

    # insulation
    single_arm = (n_int == 1 and armoured)
    if ht:
        t_nom, tref, _ = ist.ins_ht(it.voltage_kv or 0, S, True, single_arm)
    else:
        t_nom, tref = ist.ins_lt(ins or "", S, single_arm)
    if ins == "XLPE":
        c.put("insulation.material", "XLPE (cross-linked polyethylene)" + (" to IS 7098 (Part 2)" if ht else " to IS 7098 (Part 1)"), "ITEM", name_src)
    elif ins == "PVC":
        sm_ins, sm_src = c.sm_val("Insulation")
        c.put("insulation.material", f"PVC {sm_ins} to IS 5831" if sm_ins else "PVC to IS 5831", "L2" if sm_ins else "ITEM", sm_src or name_src,
              note="" if sm_ins else "PVC type (A / C) per utility spec")
    c.put("insulation.type", "Extruded", "L5", tref.split(" - ")[0] if tref else "IS cl 9.1")
    if t_nom:
        c.from_past("insulation.thickness_nom", "mm", floor=t_nom, floor_ref=tref)
        c.put("insulation.thickness_nom", _fmt(t_nom), "L5", tref, t_nom, "mm")
        tmin = ist.min_from_nominal(t_nom)
        c.is_limits["insulation.thickness_nom"] = (t_nom, tref, "min")
        c.is_limits["insulation.thickness_min"] = (tmin, tref.split(" - ")[0] + " tolerance clause", "min")
        c.put("insulation.thickness_min", _fmt(tmin), "L5", tref.split(" - ")[0] + " - tolerance clause: min = ti - (0.1 mm + 0.1 ti)", tmin, "mm")
    else:
        c.vs.tbc("insulation.thickness_nom", f"no IS thickness for {S:g} sq mm at this voltage", "mm")
    c.put("insulation.colour", _core_colours(n_int, half, ht), "L5", ist.ref("is7098_1_10_core_identification", "cl 10.1") if ins == "XLPE" and not ht
          else ist.ref("is1554_1_10_core_identification") if ins == "PVC" else ist.ref("is7098_2_core_identification"))
    t_used = c.vs.n("insulation.thickness_nom") or t_nom or 0
    d_core = d_cond + 2 * (cs_t or 0) + 2 * t_used * INS_PRACTICAL + 2 * (is_t or 0)
    c.put("insulation.diameter", _fmt(d_cond + 2 * (cs_t or 0) + 2 * t_used * INS_PRACTICAL, 1), "CALC",
          f"conductor dia {d_cond:.1f} + 2 x insulation {t_used:g} x 1.05 [{COST_SRC}]", unit="mm")
    if ht:
        d_core += screen_add
        c.put("metallic_screen.diameter", _fmt(d_core, 1), "CALC", f"core dia over insulation screen + metallic screen increase {screen_add:g} mm ({incref})", unit="mm")

    # fictitious diameters for IS table selection
    t_nom_f = t_nom or t_used
    Dc = (dl or d_cond) + 2 * t_nom_f + (screen_add if ht else 0) + (2 * ((cs_t or 0) + (is_t or 0)) if ht else 0)
    reduced = None
    if half:
        rn, rnref = ist.reduced_neutral(S)
        reduced = rn
        if rn:
            c.put("conductor.reduced_neutral", f"{_fmt(rn)} sq mm", "L5", rnref)
            c.notes.append(f"3.5 core: reduced neutral {rn:g} sq mm per {rnref}")
    if n_int == 1:
        Df, kref = Dc, "single core"
    elif half and reduced:
        dl2, _ = ist.dL(reduced)
        t2, _ = (ist.ins_lt(ins or "", reduced, False) if not ht else (None, ""))
        Dc2 = (dl2 or 0) + 2 * (t2 or t_nom_f)
        Df, kref = 2.42 * (3 * Dc + Dc2) / 4, "IEC 60502-1 A.2.3 b) four-core with one reduced conductor"
    else:
        k, kref = ist.k_assembly(n_int)
        Df = (k or 0) * Dc
    # practical lay-up (geometry)
    core_d_red = None
    if half and reduced:
        dl2, _ = ist.dL(reduced)
        t2, _ = ist.ins_lt(ins or "", reduced, False) if not ht else (t_nom, "")
        core_d_red = (dl2 or 0) + 2 * (t2 or 0) * INS_PRACTICAL
    pts, d_lay = core_layout(n_int, d_core, core_d_red)

    # filler + inner sheath
    if n_int > 1:
        fill = c.bom_rm(r"FILLER")
        if fill:
            c.put("filler.material", ", ".join(sorted({x for x, _ in fill})).replace("FILLER", "filler").title(), "BOM", f"{c.bom['ref']} RM {[x for x, _ in fill]}")
        else:
            v = _material_text(c, "FILLER", None)
            if v:
                c.put("filler.material", v[0], v[1], v[2])
            else:
                c.from_past("filler.material", numeric=False)
                c.vs.tbc("filler.material", "filler material not in BOM / spec / past GTP")
        isv = _material_text(c, "Inner Sheath", None)
        if isv:
            c.put("inner_sheath.material", _pvc_words(isv[0]), isv[1], isv[2])
        else:
            c.from_past("inner_sheath.material", numeric=False)
            c.vs.tbc("inner_sheath.material", "inner sheath material not in spec / past GTP")
        t_is, isref = ist.inner_sheath(std, Df)
        if t_is:
            c.is_limits["inner_sheath.thickness_min"] = (t_is, isref, "min", ist.inner_sheath(std, Df * 0.9)[0])
            c.from_past("inner_sheath.thickness_min", "mm", floor=t_is, floor_ref=isref)
            c.put("inner_sheath.thickness_min", _fmt(t_is), "L5", isref + f"; fictitious dia over laid-up cores {Df:.1f} mm ({kref})", t_is, "mm")
        t_is_used = (c.vs.n("inner_sheath.thickness_min") or t_is or 0)
        d_ua = d_lay + 2 * (t_is_used + IS_PRACTICAL)
        c.put("inner_sheath.diameter", _fmt(d_ua, 1), "CALC", f"laid-up dia {d_lay:.1f} (core {d_core:.1f} mm, lay-up geometry) + 2 x (inner sheath {t_is_used:g} + 0.1) [{COST_SRC}]", unit="mm")
        c.put("inner_sheath.colour", "Black", "STD", FMT_SRC)
        DA = Df + 2 * ist.tB(Df)
    else:
        c.put("filler.material", "Not applicable (single core)", "ITEM", name_src)
        d_ua = d_core
        DA = Dc
        if ht and armoured:
            c.notes.append("single-core HT armoured: IS 7098-2 cl 16.2.1 requires an extruded inner sheath between screen and armour")

    # armour
    d_us = d_ua
    D_us_f = DA
    geom_armour = None
    if armoured:
        kind = it.armour if it.armour in ("WIRE", "STRIP") else None
        nonmag = n_int == 1
        steel_w = c.bom_rm(r"STEEL WIRE")
        steel_s = c.bom_rm(r"STEEL STRIP|STEEL TAPE")
        al_s = c.bom_rm(r"Aluminium STRIP|Aluminium Tape")
        if not kind:
            kind = "WIRE" if steel_w else ("STRIP" if steel_s or al_s else None)
        sm_arm, sm_src = c.sm_val("Armouring")
        if nonmag:
            c.put("armour.material", "Non-magnetic (aluminium) " + ("round wire" if kind == "WIRE" else "strip / formed wire"), "L5",
                  ist.ref("is7098_1_t6_armour" if std == "7098-1" else "is1554_1_t5_armour" if std == "1554-1" else "is7098_2_armour_clauses", "cl 13.2.1 / 17.2.1 single core a.c.: non-magnetic armour"))
        elif sm_arm:
            c.put("armour.material", sm_arm + " to IS 3975", "L2", sm_src)
        else:
            c.put("armour.material", "Galvanised steel " + ("round wire" if kind == "WIRE" else "strip (formed wire)") + " to IS 3975", "ITEM", name_src)
        c.put("armour.type", {"WIRE": "Round wire, single layer", "STRIP": "Strip (formed wire), single layer"}.get(kind, ""), "ITEM", name_src)
        if not kind:
            c.vs.tbc("armour.type", "wire / strip not stated in item name or BOM")
        a_val, aref = ist.armour(std, DA, kind or "WIRE")
        if kind == "STRIP" and DA <= 13:
            c.notes.append(f"dia under armour {DA:.1f} <= 13 mm: IS requires round wire armour (strip not permitted)")
        bom_dim = None
        if kind == "WIRE" and steel_w:
            bom_dim = _pf(re.search(r"(\d+\.\d+)", steel_w[0][0]).group(1)) if re.search(r"(\d+\.\d+)", steel_w[0][0]) else None
        if kind == "STRIP" and steel_s:
            m = re.search(r"(\d+(?:\.\d+)?)\s*\*\s*(\d+\.\d+)", steel_s[0][0])
            bom_dim = float(m.group(2)) if m else None
        if a_val:
            c.is_limits["armour.armour_dims"] = (a_val, aref + (" (strip thickness)" if kind == "STRIP" else " (wire dia)"), "min",
                                                 ist.armour(std, DA * 0.9, kind or "WIRE")[0])
            if bom_dim and bom_dim >= a_val - 1e-9:
                txt = f"{_fmt(bom_dim)} mm dia" if kind == "WIRE" else f"4.0 x {_fmt(bom_dim)} mm"
                c.put("armour.armour_dims", txt + " (nominal, tolerance per IS 3975)", "BOM", f"{c.bom['ref']} RM '{(steel_w or steel_s)[0][0]}'; IS minimum {a_val:g} ({aref})", bom_dim, "mm")
            else:
                if bom_dim:
                    c.rejected.append({"key": "armour.armour_dims", "value": f"BOM {bom_dim:g}", "src": c.bom["ref"], "rule": f"below IS armour {a_val:g} ({aref})"})
                past_a = c.from_past("armour.armour_dims", "mm", floor=(a_val if kind == "WIRE" else None), floor_ref=aref)
                txt = f"{_fmt(a_val)} mm dia" if kind == "WIRE" else f"4.0 x {_fmt(a_val)} mm"
                c.put("armour.armour_dims", txt + " (nominal, tolerance per IS 3975)", "L5", aref + f"; fictitious dia under armour {DA:.1f} mm" +
                      ("; strip width 4.0 mm per IS 3975 formed wire / our practice" if kind == "STRIP" else ""), a_val, "mm")
        else:
            c.vs.tbc("armour.armour_dims", "no IS armour size for this diameter", "mm")
        t_a = c.vs.n("armour.armour_dims") or a_val or 0
        width = (t_a if kind == "WIRE" else 4.0)
        if width:
            nw = math.ceil(COVERAGE_MIN * math.pi * (d_ua + t_a) / width)
            c.put("armour.no_armour_wires", str(nw), "CALC", f"IS 7098-1 / 1554-1 Amd 5 cl 13.1.2 + Appendix C: coverage >= 90 % = N x d / (pi x D x cos a), "
                  f"pitch dia {d_ua + t_a:.1f} mm, cos a taken as 1 (lay angle not on file)", nw, "Nos")
        d_us = d_ua + 2 * t_a
        D_us_f = DA + 2 * t_a
        c.put("armour.diameter", _fmt(d_us, 1), "CALC", f"dia under armour {d_ua:.1f} + 2 x {t_a:g}", unit="mm")
        geom_armour = {"kind": kind, "t": t_a, "n": c.vs.n("armour.no_armour_wires")}
    # outer sheath
    osv = _material_text(c, "Outer Sheath", None)
    if osv:
        c.put("outer_sheath.material", _pvc_words(osv[0]) + (" (" + it.frls + ")" if it.frls and it.frls not in osv[0].upper() else ""), osv[1], osv[2])
    else:
        c.from_past("outer_sheath.material", numeric=False)
        if it.frls:
            c.put("outer_sheath.material", f"PVC {it.frls} to IS 5831", "ITEM", name_src, note="ST-1 / ST-2 per spec")
        c.vs.tbc("outer_sheath.material", "outer sheath compound (ST-1 / ST-2 / FRLS / HDPE) not in spec / past GTP")
    (o_nom, o_min), oref = ist.outer_sheath(std, D_us_f, armoured)
    if o_min:
        c.is_limits["outer_sheath.thickness_min"] = (o_min, oref, "min", ist.outer_sheath(std, D_us_f * 0.9, armoured)[0][1])
        c.from_past("outer_sheath.thickness_min", "mm", floor=o_min, floor_ref=oref)
        c.put("outer_sheath.thickness_min", _fmt(o_min), "L5", oref + f"; fictitious dia under outer sheath {D_us_f:.1f} mm", o_min, "mm")
        if o_nom:
            c.put("outer_sheath.thickness_nom", _fmt(o_nom), "L5", oref, o_nom, "mm")
    t_os = (c.vs.n("outer_sheath.thickness_min") or o_min or 0) + OS_PRACTICAL if armoured else (o_nom or 0) + 0.0
    od = d_us + 2 * t_os
    c.from_past("outer_sheath.colour", numeric=False)
    c.put("outer_sheath.colour", "Black", "STD", FMT_SRC, note="unless the utility spec asks for another colour")
    past_od = [p for p in c.past("overall_dia") if p[1]]
    c.put("overall_dia", f"{_fmt(od, 1)} ± 2.0", "CALC", f"dia under outer sheath {d_us:.1f} + 2 x {'(min ' + _fmt(t_os - OS_PRACTICAL) + ' + 0.2)' if armoured else 'nominal ' + _fmt(t_os)} [{COST_SRC}]", od, "mm")
    for raw, n_, lvl, src in past_od:
        if abs(n_ - od) / od <= 0.05:
            c.put("overall_dia", raw.strip(), lvl, src + f" (within 5 % of calculated {od:.1f})", n_, "mm")
            break
    c.put("pulling_force", "30", "STD", FMT_SRC, 30, "N/Sqmm")
    c.put("bending_radius", ("15" if (ht or n_int == 1) else "12") + " X Overall diameter of cable", "STD", FMT_SRC)
    c.put("marking", f"Manufacturer's name ({COMPANY}), voltage grade, cable size, IS reference, ISI mark with CM/L No., year of manufacture - embossed / printed at every metre", "STD", FMT_SRC)
    c.put("sequential_marking", "Shall be provided at every one metre", "STD", FMT_SRC)
    return {"kind": "cable", "cores": pts, "d_cond": d_cond, "d_core": d_core, "d_lay": d_lay, "d_ua": d_ua if n_int > 1 else None,
            "armour": geom_armour, "d_us": d_us, "od": od, "ht": ht, "n": n_int, "core_d_red": core_d_red}


def _pvc_words(s: str) -> str:
    s = re.sub(r"PVC COMPOUND\s*[\d.]+", "PVC compound", s, flags=re.I)
    return s


def _core_colours(n: int, half: bool, ht: bool) -> str:
    if ht:
        return "Red, Yellow, Blue colour strips / numerals under the screen" if n == 3 else "Red / natural"
    return {1: "Red / Black / natural", 2: "Red and Black", 3: "Red, Yellow and Blue", 4: "Red, Yellow, Blue and Black (reduced neutral: Black)" if half else "Red, Yellow, Blue and Black",
            5: "Red, Yellow, Blue, Black and Grey"}.get(n, "Numbered cores (counting core 0, direction core 1) or colours as per IS / spec")


def _cable_code(it: Item, ins, armoured) -> str:
    s = ("A" if it.material == "AL" else "") + ("2X" if ins == "XLPE" else "Y" if ins == "PVC" else "")
    if armoured:
        s += {"WIRE": "W", "STRIP": "F"}.get(it.armour or "", "")
        if (it.cores or 1) == 1:
            s = s.replace("W", "Wa").replace("F", "Fa")
    return s + "Y"


# ----------------------------------------------------------------------------------------------------------
def _bare_conductor(c: Ctx) -> dict:
    it = c.it
    fam = it.family
    name_src = f"ERP item name '{it.name}' ({it.code})"
    ex = it.extra
    al = f"{ex.get('al_wires')}/{_fmt(ex.get('al_dia'))}" if ex.get("al_wires") else None
    st = f"{ex.get('st_wires')}/{_fmt(ex.get('st_dia'))}" if ex.get("st_wires") else None
    c.put("type_size", it.name, "ITEM", name_src)
    rd, rref = (ist.conductor_row(fam, al, st) if al and fam in ("ACSR", "AAAC", "AAC") else (None, ""))
    std = {"ACSR": "IS 398 (Part 2):1996", "AAAC": "IS 398 (Part 4):1994", "AAC": "IS 398 (Part 1):1996"}.get(fam)
    c.put("standard", std or TBC, "L5" if std else "TBC", IS_CODES.get(fam, "") or "AL-59 (IS 398 Part 6) / HTLS: standard not on file")
    c.put("conductor.material", {"ACSR": "EC grade aluminium wires (IS 398-2) on galvanised steel core", "AAAC": "Aluminium-magnesium-silicon alloy wires (IS 398-4)",
                                 "AAC": "EC grade hard-drawn aluminium wires (IS 398-1)"}.get(fam, TBC), "L5" if fam in ("ACSR", "AAAC", "AAC") else "TBC",
          (std or "") + " cl 4/5" if std else "material standard not on file")
    c.put("conductor.size_sqmm", _fmt(it.size), "ITEM", name_src, it.size, "Sqmm")
    if al:
        c.put("aluminium_wire.no_dia_wires", al, "ITEM", name_src)
    if st:
        c.put("steel_core.no_dia_wires", st, "ITEM", name_src)
    elif fam == "ACSR":
        c.vs.tbc("steel_core.no_dia_wires", "steel stranding not in item name")
    if rd:
        a_tot = ist.col(rd, "total sectional") or ist.col(rd, "actual area") or ist.col(rd, "sectional area")
        c.put("conductor.total_area", a_tot, "L5", rref)
        dia = _pf(ist.col(rd, "diameter") or ist.col(rd, "dia"))
        c.put("overall_dia", _fmt(dia), "L5", rref, dia, "mm")
        mass = _pf(str(ist.col(rd, "mass")).replace(" ", ""))
        c.put("conductor.is_mass", _fmt(mass), "L5", rref, mass, "kg/km")
        res = _pf(str(ist.col(rd, "resistance")).replace(" ", ""))
        if res:
            c.is_limits["conductor.dc_resistance"] = (res, rref, "max")
        c.put("conductor.dc_resistance", _fmt(res, 5), "L5", rref, res, "Ohm/km")
        uts = _pf(str(ist.col(rd, "breaking")).replace(" ", ""))
        if uts:
            c.is_limits["conductor.uts"] = (uts, rref, "min")
        c.put("conductor.uts", _fmt(uts), "L5", rref, uts, "kN")
        if fam == "ACSR":
            r25, ref25 = ist.conductor_row(fam, al, st, edition="2025")
            if r25:
                c.notes.append(f"IS 398-2:2025 values for the same stranding: R20 {ist.col(r25, 'resistance')} ohm/km, UTS {ist.col(r25, 'breaking')} kN ({ref25}) - use if the spec calls the 2025 edition")
    else:
        for k in ("overall_dia", "conductor.dc_resistance", "conductor.uts", "conductor.total_area"):
            c.from_past(k)
            c.vs.tbc(k, f"stranding {al or '?'}{('+' + st) if st else ''} not found in IS 398 tables on file")
    for k in ("conductor.lay_ratio", "conductor.lay_direction", "steel_core.zinc"):
        c.from_past(k, numeric=False)
        if k == "conductor.lay_direction":
            c.put(k, "Right hand (outermost layer)", "L5", (std or "IS 398") + " cl 9.1 (direction of lay)")
        c.vs.tbc(k, "per IS 398 lay-ratio table / IS 4826 zinc mass - confirm against spec (not tabulated per conductor in this master)")
    # geometry: wire layers
    layers = []
    if ex.get("st_wires"):
        for nn in layer_counts(ex["st_wires"], 0, ex["st_dia"]):
            layers.append((nn, ex["st_dia"], "steel"))
        r_core = sum(1 for _ in [0]) and (ex["st_dia"] * (1 + 2 * (len(layers) - 1)) / 2)
        for nn in layer_counts(ex["al_wires"], r_core, ex["al_dia"]):
            layers.append((nn, ex["al_dia"], "al"))
    elif ex.get("al_wires"):
        for nn in layer_counts(ex["al_wires"], 0, ex["al_dia"]):
            layers.append((nn, ex["al_dia"], "al"))
    od = c.vs.n("overall_dia")
    return {"kind": "conductor", "layers": layers, "od": od}


def _covered(c: Ctx) -> dict:
    it = c.it
    name_src = f"ERP item name '{it.name}' ({it.code})"
    c.put("type_size", it.name, "ITEM", name_src)
    c.put("voltage_grade", f"{_fmt(it.voltage_kv)} kV" if it.voltage_kv else TBC, "ITEM" if it.voltage_kv else "TBC", name_src)
    c.from_past("standard", numeric=False)
    c.vs.tbc("standard", "covered conductor: utility specification / IEC / EN standard - not on file for this docket")
    c.put("conductor.size_sqmm", _fmt(it.size), "ITEM", name_src, it.size, "Sqmm")
    ex = it.extra
    if ex.get("al_wires"):
        s = f"{ex['al_wires']}/{_fmt(ex['al_dia'])}" + (f" + {ex['st_wires']}/{_fmt(ex['st_dia'])}" if ex.get("st_wires") else "")
        c.put("conductor.no_dia_wires", s, "ITEM", name_src)
    if it.material == "AAAC" and ex.get("al_wires"):
        rd, rref = ist.conductor_row("AAAC", f"{ex['al_wires']}/{_fmt(ex['al_dia'])}")
        if rd:
            c.put("conductor.dc_resistance", ist.col(rd, "resistance"), "L5", rref)
            c.put("conductor.diameter", ist.col(rd, "dia"), "L5", rref)
            c.put("conductor.uts", ist.col(rd, "breaking"), "L5", rref)
    c.put("conductor.material", {"AAAC": "Aluminium alloy (AAAC, IS 398-4)", "AL-59": "AL-59 alloy", "AL-59 ACS": "AL-59 alloy on aluminium-clad steel core"}.get(it.material or "", TBC),
          "ITEM" if it.material else "TBC", name_src)
    for k, u in (("conductor.no_dia_wires", ""), ("conductor.dc_resistance", "Ohm/km"), ("conductor.diameter", "mm"), ("conductor.uts", "kN"), ("water_blocking", ""),
                 ("conductor_screen.thickness_nom", "mm"), ("insulation.thickness_nom", "mm"), ("outer_sheath.thickness_nom", "mm"), ("insulation.total_thickness", "mm"),
                 ("overall_dia", "mm"), ("marking", "")):
        c.from_past(k, u, numeric=bool(u))
        c.vs.tbc(k, "covered-conductor construction is set by the utility spec; no spec / approved / sent GTP value found", u)
    return {"kind": "covered", "d_cond": c.vs.n("conductor.diameter"), "od": c.vs.n("overall_dia")}


def _ab(c: Ctx) -> dict:
    it = c.it
    name_src = f"ERP item name '{it.name}' ({it.code})"
    ht = it.family == "HT_AB_CABLE"
    c.put("type_size", it.name, "ITEM", name_src)
    c.put("voltage_grade", f"{_fmt(it.voltage_kv)} kV" if ht else "1.1 kV", "ITEM", name_src)
    c.put("standard", "IS 14255:1995" if not ht else TBC, "L5" if not ht else "TBC", "IS 14255 (LT AB cable)" if not ht else "HT AB cable: IS 7098-2 for cores + utility spec for messenger")
    c.put("max_temp_cont", "90 / 250", "L5", ist.ref("is14255_conductor_and_construction_clauses", "cl 1.3 (XLPE)"))
    S = it.size
    c.put("conductor.material", "Aluminium H2 / H4 grade, Class 2 of IS 8130", "L5", ist.ref("is14255_conductor_and_construction_clauses", "cl 4.1, 6.1"))
    c.put("conductor.size_sqmm", f"{_fmt(it.cores)} x {_fmt(S)}", "ITEM", name_src)
    r, rr = ist.r20("AL", S or 0)
    if r:
        c.put("conductor.dc_resistance", _fmt(r, 4), "L5", rr, r, "Ohm/km")
        c.is_limits["conductor.dc_resistance"] = (r, rr, "max")
    mw, mref = ist.min_wires("AL", S or 0, True)
    shape = c.from_past("conductor.shape", numeric=False)
    if not shape:
        c.vs.tbc("conductor.shape", "stranded circular / compacted circular not stated")
    if mw:
        c.put("conductor.no_wires", str(mw), "L5", mref, mw, "Nos", note="compacted minimum; non-compacted circular needs more wires")
    dl, dlref = ist.dL(S or 0)
    d_cond = c.from_past("conductor.diameter", "mm") or dl
    if dl and not c.vs.get("conductor.diameter"):
        c.put("conductor.diameter", _fmt(dl, 1), "CALC", "fictitious dia " + dlref, dl, "mm")
    c.put("insulation.material", "XLPE, black (IS 14255 cl 7.5)" if not ht else "XLPE", "L5", ist.ref("is14255_conductor_and_construction_clauses"))
    t, tref = ist.ab_ins(S or 0) if not ht else (None, "")
    if t:
        c.is_limits["insulation.thickness_nom"] = (t, tref, "min")
        c.put("insulation.thickness_nom", _fmt(t), "L5", tref, t, "mm")
        c.put("insulation.thickness_min", _fmt(ist.min_from_nominal(t)), "L5", tref + " cl 7.3 min = ti - (0.1 + 0.1 ti)")
    else:
        c.from_past("insulation.thickness_nom", "mm")
        c.vs.tbc("insulation.thickness_nom", "no IS 14255 thickness for this size / HT AB", "mm")
    t_used = c.vs.n("insulation.thickness_nom") or 0
    d_core = (d_cond or 0) + 2 * t_used * INS_PRACTICAL
    c.put("insulation.diameter", _fmt(d_core, 1), "CALC", f"conductor {d_cond or 0:.1f} + 2 x {t_used:g} x 1.05 [{COST_SRC}]", unit="mm")
    c.put("insulation.colour", "Phase identification by 1, 2, 3 ridges; street-light and messenger unmarked", "L5", ist.ref("is14255_conductor_and_construction_clauses", "cl 8.1"))
    sl = it.extra.get("street_light")
    d_sl = None
    if sl:
        c.put("street_light.size_sqmm", f"Aluminium {_fmt(sl[0])} x {_fmt(sl[1])}", "ITEM", name_src)
        r2, rr2 = ist.r20("AL", sl[1])
        if r2:
            c.put("street_light.dc_resistance", _fmt(r2, 3), "L5", rr2, r2, "Ohm/km")
        t2, tref2 = ist.ab_ins(sl[1])
        if t2:
            c.put("street_light.thickness_nom", _fmt(t2), "L5", tref2, t2, "mm")
        mw2, mref2 = ist.min_wires("AL", sl[1], True)
        if mw2:
            c.put("street_light.no_wires", str(mw2), "L5", mref2)
        dl2, _ = ist.dL(sl[1])
        d_sl = (dl2 or 0) + 2 * (t2 or 0) * INS_PRACTICAL
        c.put("street_light.diameter", _fmt(d_sl, 1), "CALC", f"fictitious dL + 2 x {t2 or 0:g} x 1.05 [{COST_SRC}]", unit="mm")
    msg = it.extra.get("messenger")
    d_m = None
    if msg:
        c.put("messenger.size_sqmm", _fmt(msg[1]), "ITEM", name_src, msg[1], "Sqmm")
        c.put("messenger.material", "Heat-treated aluminium alloy (Al-Mg-Si) wires, IS 398 (Part 4)" if not ht else "per utility spec", "L5" if not ht else "TBC",
              ist.ref("is14255_table3_messenger", "cl 4.2") if not ht else "HT AB messenger per spec")
        mrow, mref3 = ist.ab_messenger(S or 0)
        if mrow and not ht:
            if abs(mrow["size"] - msg[1]) < 0.5:
                c.put("messenger.dc_resistance", _fmt(mrow["r20"], 3), "L5", mref3, mrow["r20"], "Ohm/km")
                c.put("messenger.uts", _fmt(mrow["uts"], 1), "L5", mref3, mrow["uts"], "kN")
            else:
                c.notes.append(f"messenger {msg[1]:g} sq mm differs from IS 14255 Table 3 ({mrow['size']:g} sq mm for phase {S:g}) - utility spec governs")
                c.vs.tbc("messenger.dc_resistance", f"non-IS messenger size {msg[1]:g} sq mm: value per spec / IS 398-4 stranding", "Ohm/km")
                c.vs.tbc("messenger.uts", "non-IS messenger size", "kN")
        for k, u in (("messenger.no_dia_wires", "No/mm"), ("messenger.thickness_nom", "mm"), ("messenger.diameter", "mm")):
            c.from_past(k, u, numeric=(u == "mm"))
        if it.extra.get("messenger_type") == "BARE":
            c.put("messenger.thickness_nom", "Bare (not insulated)", "ITEM", name_src)
        c.vs.tbc("messenger.no_dia_wires", "messenger stranding (min 7 strands, IS 14255 cl 6.2) - wire dia per spec / IS 398-4", "No/mm")
        c.vs.tbc("messenger.thickness_nom", "insulated messenger: IS 14255 gives no thickness - per spec", "mm")
        dlm, _ = ist.dL(msg[1])
        if not c.vs.n("messenger.diameter") and dlm:
            t_m = c.vs.n("messenger.thickness_nom") or 0
            d_m = dlm + 2 * t_m * INS_PRACTICAL
            c.put("messenger.diameter", _fmt(d_m, 1), "CALC", f"fictitious dL {dlm:g} (IEC 60502-1 Table A.1)" + (f" + 2 x {t_m:g} x 1.05" if t_m else " (bare)"), unit="mm")
        d_m = c.vs.n("messenger.diameter") or d_m
    # bundle OD (circumscribing circle of the bunched cores, schematic)
    n_ph = int(it.cores or 3)
    ring = [d_core] * n_ph + ([d_sl] if d_sl else [])
    dias = ring + ([d_m] if d_m else [])
    dmax = max(ring)
    rc = max(((d_m or 0) + dmax) / 2, dmax / 2 / math.sin(math.pi / len(ring)) if len(ring) > 1 else 0)
    od = 2 * rc + dmax
    c.put("overall_dia", _fmt(od, 1), "CALC", f"{len(ring)} cores (dia {', '.join(_fmt(x, 1) for x in ring)}) laid round the messenger (dia {_fmt(d_m or 0, 1)}) - circumscribing circle", od, "mm")
    c.put("marking", f"{COMPANY}, size, voltage, IS 14255, ISI mark with CM/L No., year - embossed / printed", "STD", FMT_SRC)
    return {"kind": "ab", "cores": dias, "d_cond": d_cond, "d_core": d_core, "od": od}
