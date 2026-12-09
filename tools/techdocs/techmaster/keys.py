"""Canonical particular keys and the regexes that recognise them in past GTPs (xlsx / docx / pdf text).

A row is recognised as (section, label). Section headers are rows such as "Conductor", "Insulation",
"Inner Sheath", "Armouring", "Outer Sheath"; labels are "Material", "Nominal thickness", ...
"""
from __future__ import annotations

import re

SECTIONS = [
    ("conductor_screen", r"conductor\s*(screen|shield)|shielding.*conductor|screen(ing)? (on|over) conductor"),
    ("insulation_screen", r"insulation\s*(screen|shield)|screen(ing)? (on|over) insulation"),
    ("metallic_screen", r"metallic\s*screen|copper\s*(tape|wire)\s*screen|^metallic$"),
    ("insulation", r"^insulation\b|^core insulation"),
    ("street_light", r"street\s*light"),
    ("messenger", r"messenger|neutral\s*(bare|insulated)?\s*conductor|bearer"),
    ("conductor", r"^(phase\s*)?conductors?\b|^conductor\s*\(|^aluminium\s*conductor|^copper\s*conductor"),
    ("filler", r"^fillers?\b"),
    ("inner_sheath", r"inner\s*sheath|bedding|inner\s*covering"),
    ("armour", r"armou?r"),
    ("outer_sheath", r"outer\s*sheath|over\s*sheath|overall\s*sheath|^sheath\b|^sheathing"),
    ("current_rating", r"current\s*rating|continuous current"),
    ("short_circuit", r"short\s*(ckt|circuit)"),
    ("electrical", r"electrical\s*(param|charac)"),
    ("drum", r"^drum|packing"),
    ("steel_core", r"steel\s*(core|wire)"),
    ("aluminium_wire", r"alumin(i)?um\s*(wire|strand)"),
    ("complete", r"^complete\s*(conductor|cable)|^cable\s*(as\s*a\s*)?whole|^general\b|^other"),
]

# Weight / diameter rows inside a component section belong to that component (e.g. "Min. weight of conductor"
# under Conductor, "Diameter of cores" under Insulation screen) - not to the complete cable.
COMPONENT_SECTIONS = {"conductor", "conductor_screen", "insulation_screen", "metallic_screen", "insulation", "street_light", "messenger",
                      "filler", "inner_sheath", "armour", "steel_core", "aluminium_wire"}

# (key, regex on label, optional section restriction)
LABELS = [
    ("drum_type", r"type\s*of\s*drum|drum\s*type|dimension\s*of\s*drum|^wooden|^steel\s*drum", None),
    ("drum_length", r"(packing|standard|drum)\s*length|length\s*(per|on|of\s*cable\s*(per|on))\s*drum|length\s*of\s*cable\s*/\s*drum", None),
    ("drum_net_weight", r"net\s*weight.*drum|weight\s*of\s*cable\s*/?\s*(per\s*)?drum", None),
    ("drum_gross_weight", r"gross\s*weight|shipping\s*weight", None),
    ("overall_dia", r"over\s*all\s*dia|overall\s*dia|outer\s*dia\w*\s*of\s*(the\s*)?(cable|conductor)|complete\s*(cable|conductor).*dia", None),
    ("cable_weight", r"(approx\w*\.?\s*)?(net\s*)?(weight|mass)\s*(of\s*(the\s*)?(complete\s*)?(cable|conductor))?\s*\(?\s*(kg|per\s*k)", None),
    ("bending_radius", r"bending\s*radius", None),
    ("sc_current", r"short\s*(ckt|circuit).*(current|rating)|^for\s*1\s*sec", None),
    ("manufacturer", r"manufacturer|name\s*(&|and)\s*address|maker", None),
    ("voltage_grade", r"voltage\s*grade|rated\s*voltage|^voltage$|uo\s*/\s*u", None),
    ("cores_size", r"(no\.?\s*of\s*cores?\s*(x|&)|core\s*&\s*cross|cores?\s*x\s*size|type\s*(and|&)\s*size|size\s*of\s*cable|cross.?section.*no)", None),
    ("standard", r"standard|specification\s*applicable|^ISS?\b", None),
    ("cable_code", r"designation|type\s*code|cable\s*code", None),
    ("max_temp_cont", r"(continu|normal).*(temp|operat)|max.*temp.*continu", None),
    ("max_temp_sc", r"short.*(time|circuit).*temp|temp.*short", None),
    ("material", r"^(a\.?\s*)?material|^type\s*of\s*material|^composition|grade\s*of\s*material", None),
    ("conductor_class", r"class", "conductor"),
    ("size_sqmm", r"(nominal\s*)?(cross.?sectional\s*)?area|^size|sq\.?\s*mm", None),
    ("no_dia_wires", r"no\.?\s*(/|&|and)\s*(nom\w*\s*)?dia|number\s*(and|&)\s*dia|no\.?\s*x\s*dia|stranding", None),
    ("no_wires", r"^(minimum\s*)?no\.?\s*of\s*(wires|strands)|number\s*of\s*(wires|strands)", None),
    ("wire_dia", r"dia\w*\s*of\s*(each\s*)?(wire|strand)|wire\s*dia", None),
    ("shape", r"shape|form\s*of\s*conductor", None),
    ("dc_resistance", r"d\.?\s*c\.?\s*resist|resistance.*20", None),
    ("ac_resistance", r"a\.?\s*c\.?\s*resist|resistance.*90", None),
    ("thickness_min", r"\bmin\w*\s*(\w+\s*)?thick|thickness.*\bmin", None),
    ("thickness_nom", r"(nom\w*|average|avg)\s*thick|thickness.*\(?nom|^thickness|approx\w*\s*thick", None),
    ("diameter", r"dia\w*\s*(over|of|under)|over\s*all\s*dia|overall\s*dia|outer\s*dia|^dia|diameter", None),
    ("colour", r"colou?r|identification", None),
    ("type", r"^(b\.?\s*)?type\b|method\s*of\s*appl|extruded|whether", None),
    ("armour_dims", r"dimension|size\s*of\s*(armou?r|wire|strip)|(wire|strip)\s*(dia|size)|nominal\s*(dia|size)", "armour"),
    ("no_armour_wires", r"no\.?\s*of\s*(armou?r\s*)?(wires|strips)|number\s*of\s*(wires|strips)", "armour"),
    ("coverage", r"cover(age)?", "armour"),
    ("weight", r"weight|mass", None),
    ("current_ground", r"ground|buried", None),
    ("current_air", r"\bair\b", None),
    ("current_duct", r"duct", None),
    ("sc_current", r"short\s*(ckt|circuit).*(current|rating)|\bka\b", None),
    ("capacitance", r"capacitance", None),
    ("reactance", r"reactance|inductance", None),
    ("insulation_resistance", r"insulation\s*resistance|volume\s*resist", None),
    ("bending_radius", r"bending\s*radius", None),
    ("drum_length", r"(packing|standard|drum)\s*length|length\s*(per|on)\s*drum", None),
    ("drum_type", r"type\s*of\s*drum|drum\s*type|wooden|steel\s*drum", None),
    ("uts", r"breaking\s*load|u\.?t\.?s|ultimate\s*tensile|tensile\s*strength", None),
    ("lay_ratio", r"lay\s*ratio", None),
    ("modulus", r"modulus", None),
    ("expansion", r"expansion", None),
    ("zinc", r"zinc|galvani", None),
]

_SEC = [(k, re.compile(rx, re.I)) for k, rx in SECTIONS]
_LAB = [(k, re.compile(rx, re.I), sec) for k, rx, sec in LABELS]


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[\u2013\u2014\-_]+", " ", str(text))).strip()


def section_of(text: str) -> str | None:
    # strip list prefixes such as "A.  Conductor", "4) Armour", "(b) Inner sheath"
    t = re.sub(r"^\(?([A-Z]|[ivx]+|\d{1,2})[.)]\s+", "", norm(text), flags=re.I)
    for k, rx in _SEC:
        if rx.search(t):
            return k
    return None


def label_of(text: str, section: str | None) -> str | None:
    t = re.sub(r"^\s*([a-z]|[ivx]+|\d+)[).:]\s*", "", norm(text), flags=re.I)
    for k, rx, sec in _LAB:
        if sec and sec != section:
            continue
        if rx.search(t):
            return k
    return None


def canonical(section: str | None, label: str | None) -> str | None:
    """Combine section + label into the master key used everywhere (sources csv, comparison)."""
    if not label:
        return None
    if section == "complete":
        section = None
    if label in ("overall_dia", "cable_weight") and section in COMPONENT_SECTIONS:
        return f"{section}.{'weight' if label == 'cable_weight' else 'diameter'}"
    if label in ("drum_type", "drum_length", "drum_net_weight", "drum_gross_weight", "overall_dia", "cable_weight"):
        return label
    if label in ("manufacturer", "voltage_grade", "cores_size", "standard", "cable_code", "max_temp_cont", "max_temp_sc",
                 "capacitance", "reactance", "bending_radius", "drum_length", "drum_type", "insulation_resistance"):
        return label
    if section in ("current_rating",) and label in ("current_ground", "current_air", "current_duct"):
        return label
    if label in ("current_ground", "current_air", "current_duct") and section is None:
        return None
    if label == "sc_current" or section == "short_circuit":
        return "sc_current"
    if section == "armour" and label == "size_sqmm":
        return "armour.armour_dims"
    if section == "electrical" and label in ("dc_resistance", "ac_resistance"):
        return f"conductor.{label}"
    if section is None:
        if label in ("weight",):
            return "cable_weight"
        if label == "diameter":
            return "overall_dia"
        return None
    return f"{section}.{label}"


NUM_RX = re.compile(r"[-+]?\d+(?:\.\d+)?")


def first_number(v) -> float | None:
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    t = re.sub(r"([A-Za-z])\s*-\s*(\d)", r"\1 \2", str(v).replace(",", ""))
    m = NUM_RX.search(t)
    return float(m.group()) if m else None
