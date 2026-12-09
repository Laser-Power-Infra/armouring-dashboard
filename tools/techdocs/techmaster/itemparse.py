"""ERP item name -> construction keys. Only what the name states; nothing is assumed here.

Anything the name does not say stays None and is resolved later from spec / approved GTP / GTP sent / BOM / IS,
or reported as TO CONFIRM.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field, asdict

FAMILY_LABEL = {
    "LT_POWER_XLPE": "LT power cable, XLPE, 1.1 kV (IS 7098-1)",
    "LT_POWER_PVC": "LT power cable, PVC, 1.1 kV (IS 1554-1)",
    "CONTROL_CABLE": "Control cable, 1.1 kV (IS 1554-1 / IS 7098-1)",
    "HT_POWER_XLPE": "HT power cable, XLPE (IS 7098-2)",
    "LT_AB_CABLE": "LT aerial bunched cable (IS 14255)",
    "HT_AB_CABLE": "HT aerial bunched cable (IS 7098-2 / utility spec)",
    "SERVICE_CABLE": "Service cable (IS 694 / IS 1554-1)",
    "CONCENTRIC_CABLE": "Concentric service cable",
    "SIGNALLING_CABLE": "Railway signalling cable (RDSO IRS S 63)",
    "RAILWAY_QUAD": "Railway quad cable (RDSO IRS TC)",
    "INSTRUMENTATION": "Instrumentation cable",
    "ACSR": "ACSR conductor (IS 398-2)",
    "AAAC": "AAAC conductor (IS 398-4)",
    "AAC": "AAC conductor (IS 398-1)",
    "AL59": "AL-59 alloy conductor (IS 398-6)",
    "HTLS": "HTLS conductor",
    "COVERED_CONDUCTOR": "Covered conductor (MVCC)",
    "OTHER": "Other / not classified",
}

IS_CODES = {
    "LT_POWER_XLPE": "IS 7098 (Part 1)", "LT_POWER_PVC": "IS 1554 (Part 1)", "CONTROL_CABLE": "IS 1554 (Part 1)",
    "HT_POWER_XLPE": "IS 7098 (Part 2)", "LT_AB_CABLE": "IS 14255", "HT_AB_CABLE": "IS 7098 (Part 2)",
    "SERVICE_CABLE": "IS 694", "ACSR": "IS 398 (Part 2)", "AAAC": "IS 398 (Part 4)", "AAC": "IS 398 (Part 1)",
    "AL59": "IS 398 (Part 6)",
}


@dataclass
class Item:
    code: str
    name: str
    family: str = "OTHER"
    cores: float | None = None          # 3.5 kept as 3.5
    size: float | None = None           # main conductor sq mm
    reduced_size: float | None = None   # half core of 3.5 C (from name only if stated)
    material: str | None = None         # AL / CU / AAAC / ACSR ...
    armour: str | None = None           # WIRE / STRIP / UNARMOURED / ARMOURED(type not stated)
    insulation: str | None = None       # XLPE / PVC
    voltage_kv: float | None = None
    frls: str | None = None             # FRLS / FRLSH / FR / C2 etc. if the name says
    compact_circular: bool = False      # 'CC' token in the name
    extra: dict = field(default_factory=dict)  # AB: street-light / messenger; conductors: stranding

    def as_dict(self) -> dict:
        return asdict(self)


def _f(s: str | None) -> float | None:
    try:
        return float(s) if s is not None else None
    except ValueError:
        return None


def parse(code: str, name: str) -> Item:
    n = re.sub(r"\s+", " ", name.upper()).strip()
    it = Item(code=code, name=name)
    m = re.search(r"-\s*(\d+(?:\.\d+)?)\s*KV\b", n) or re.search(r"\b(\d+(?:\.\d+)?)\s*KV\b", n)
    if m:
        it.voltage_kv = _f(m.group(1))
    if "FRLSH" in n or "FR-LSH" in n:
        it.frls = "FRLSH"
    elif "FRLS" in n:
        it.frls = "FRLS"

    # --- conductors -------------------------------------------------------------------------------------
    if code.startswith("FC") or re.match(r"^(ACSR|AAAC|AAC|AL-59)\b", n) or "HTLS" in n:
        if "HTLS" in n or "ECO PANTHER" in n:
            it.family = "HTLS"
        elif n.startswith("ACSR"):
            it.family = "ACSR"
        elif n.startswith("AAAC"):
            it.family = "AAAC"
        elif n.startswith("AAC"):
            it.family = "AAC"
        elif "AL-59" in n or "AL 59" in n:
            it.family = "AL59"
        m = re.search(r":\s*([A-Z][A-Z ()]+?)\s+CONDUCTOR", n)
        if m and not re.match(r"^\d", m.group(1)):
            it.extra["code_name"] = m.group(1).strip().title()
        m = re.search(r"(\d+(?:\.\d+)?)(?:/\d+(?:\.\d+)?)?\s*SQ\.?\s*MM", n)
        if m:
            it.size = _f(m.group(1))
        m = re.search(r"\(([\d./ ]+)\)", n)
        if m:
            it.extra["stranding_name"] = m.group(1).replace(" ", "")
            _stranding(it, m.group(1).replace(" ", ""))
        it.material = it.family
        if "XLPE INSULATED" in n or "INSULATED" in n:
            it.extra["insulated"] = True
        return it

    # --- covered conductor -------------------------------------------------------------------------------
    if "COVERED CONDUCTOR" in n:
        it.family = "COVERED_CONDUCTOR"
        m = re.search(r"(\d+(?:\.\d+)?)\s*SQ\.?\s*MM", n)
        if m:
            it.size = _f(m.group(1))
        m = re.search(r"\((AAAC|ACSR|AAC)\)", n)
        it.material = m.group(1) if m else ("AL-59 ACS" if "AL-59-ACS" in n else ("AL-59" if "AL-59" in n else None))
        m = re.search(r"\(([\d./]+)\)", n)
        if m:
            it.extra["stranding_name"] = m.group(1)
            _stranding(it, m.group(1))
        m = re.search(r"AL-59-ACS-([A-Z]+)", n)
        if m:
            it.extra["code_name"] = m.group(1).title()
        return it

    # --- AB cables ------------------------------------------------------------------------------------------
    if "AB CABLE" in n:
        it.family = "HT_AB_CABLE" if it.voltage_kv and it.voltage_kv > 1.1 else "LT_AB_CABLE"
        parts = re.findall(r"(\d+(?:\.\d+)?)\s*CORE\s*X\s*(\d+(?:\.\d+)?)\s*SQ\.?\s*MM", n)
        if parts:
            it.cores, it.size = _f(parts[0][0]), _f(parts[0][1])
            rest = [(_f(a), _f(b)) for a, b in parts[1:]]
            # IS 14255 naming: phase + street light (16/25 sq mm) + messenger; the messenger is the last one listed
            if len(rest) == 2:
                it.extra["street_light"] = rest[0] if rest[0][1] and rest[0][1] <= 25 else rest[1]
                it.extra["messenger"] = rest[1] if it.extra["street_light"] is rest[0] else rest[0]
            elif len(rest) == 1:
                it.extra["messenger"] = rest[0]
        m = re.search(r"\(AB CABLES?\)\s*\((BARE|INSULATED|XLPE INSULATED)\)", n)
        if m:
            it.extra["messenger_type"] = "BARE" if m.group(1) == "BARE" else "INSULATED"
        it.material = "AL"
        it.insulation = "XLPE"
        return it

    # --- railway / special cables ------------------------------------------------------------------------
    if "SIGNALLING" in n:
        it.family = "SIGNALLING_CABLE"
    elif "QUAD" in n:
        it.family = "RAILWAY_QUAD"
        m = re.search(r"(\d+)\s*QUAD,?\s*(\d+(?:\.\d+)?)\s*MM", n)
        if m:
            it.extra["quads"], it.extra["wire_dia"] = int(m.group(1)), _f(m.group(2))
    elif "PAIR" in n:
        it.family = "INSTRUMENTATION"
        m = re.search(r"(\d+)\s*PAIR\s*X\s*(\d+(?:\.\d+)?)", n)
        if m:
            it.extra["pairs"], it.size = int(m.group(1)), _f(m.group(2))
    elif "CONCENTRIC" in n:
        it.family = "CONCENTRIC_CABLE"
    elif "SERVICE CABLE" in n:
        it.family = "SERVICE_CABLE"

    m = re.search(r"(\d+(?:\.\d+)?)\s*CORE\s*X\s*(\d+(?:\.\d+)?)", n)
    if m:
        it.cores, it.size = _f(m.group(1)), _f(m.group(2))
    if re.search(r"\bCU\b|CU/|CU\.|/CU", n):
        it.material = "CU"
    elif re.search(r"\bALU?\b|ALU?/|AL\.|/AL", n):
        it.material = "AL"
    it.compact_circular = bool(re.search(r"\bCC/|CC/(AL|CU)", n))
    if re.search(r"UN-?ARD|UNARM|UN ARM|UNSH", n):
        it.armour = "UNARMOURED"
    elif re.search(r"ARD|ARM", n):
        it.armour = "STRIP" if "STRIP" in n else ("WIRE" if "WIRE" in n else "ARMOURED")
    if "XLPE" in n:
        it.insulation = "XLPE"
    elif "PVC" in n:
        it.insulation = "PVC"
    if "CWS" in n:
        it.extra["screen"] = "COPPER WIRE SCREEN"
    if it.family == "OTHER":
        if it.voltage_kv and it.voltage_kv > 1.1:
            it.family = "HT_POWER_XLPE"
        elif code[:4] in ("FA02", "FA03") or (it.cores and it.cores >= 5 and it.size and it.size <= 4):
            it.family = "CONTROL_CABLE"
        elif it.insulation == "XLPE":
            it.family = "LT_POWER_XLPE"
        elif it.insulation == "PVC":
            it.family = "LT_POWER_PVC"
    if it.family in ("LT_POWER_XLPE", "LT_POWER_PVC", "CONTROL_CABLE") and it.voltage_kv is None:
        it.extra["voltage_from_family"] = True
    return it


def _stranding(it: Item, s: str) -> None:
    """'54/7/3.53' (Al and steel same dia), '6/4.72/7/1.57', '61/3.45', '6/1/3.35'."""
    p = [x for x in s.split("/") if x]
    try:
        if len(p) == 2:
            it.extra["al_wires"], it.extra["al_dia"] = int(float(p[0])), float(p[1])
        elif len(p) == 3:
            it.extra["al_wires"], it.extra["st_wires"] = int(float(p[0])), int(float(p[1]))
            it.extra["al_dia"] = it.extra["st_dia"] = float(p[2])
        elif len(p) == 4:
            it.extra["al_wires"], it.extra["al_dia"] = int(float(p[0])), float(p[1])
            it.extra["st_wires"], it.extra["st_dia"] = int(float(p[2])), float(p[3])
    except ValueError:
        pass
