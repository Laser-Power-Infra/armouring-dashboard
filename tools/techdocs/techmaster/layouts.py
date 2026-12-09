"""Our GTP layout (SL No | Description | UoM | Parameters) per product family.

Base: our own GTPs of 2025-26 (the files are listed in the format study, _work/format/gtp_layouts.json, kept on the
office side only). Rows marked '+' are dimension rows the CSD needs (approx. diameters / weight); they sit in
the section they belong to and are listed in the README as additions to the historical layout.

Row: (sl, particular, unit, key)   key None = section heading.
"""
from __future__ import annotations

HEAD = [
    ("1", "Manufacturer's Name & Address", "", "manufacturer"),
    ("2", "Type and Size of Cable", "", "type_size"),
    ("3", "Rated Frequency", "Hz", "frequency"),
    ("4", "Voltage Grade", "kV", "voltage_grade"),
    ("5", "Applicable standard", "", "standard"),
    ("6", "Maximum Conductor temperature at continuous operation", "Deg C", "max_temp_cont"),
    ("7", "Maximum Conductor temperature at short circuit condition", "Deg C", "max_temp_sc"),
]

CONDUCTOR = [
    ("8", "Conductor", "", None),
    ("a", "Material", "", "conductor.material"),
    ("b", "Maximum DC resistance at 20 Deg C", "Ohm/km", "conductor.dc_resistance"),
    ("c", "Shape", "", "conductor.shape"),
    ("d", "Cross Sectional Area of Conductor (Nominal)", "Sqmm", "conductor.size_sqmm"),
    ("e", "No of wires (Min)", "Nos", "conductor.no_wires"),
    ("f", "Approx. diameter of conductor (+)", "mm", "conductor.diameter"),
]

HT_SCREENS_1 = [
    ("9", "Conductor Screening", "", None),
    ("a", "Material", "", "conductor_screen.material"),
    ("b", "Nominal Thickness", "mm", "conductor_screen.thickness_nom"),
    ("c", "Type", "", "conductor_screen.type"),
]

INSULATION = [
    ("10", "Insulation", "", None),
    ("a", "Material", "", "insulation.material"),
    ("b", "Type", "", "insulation.type"),
    ("c", "Nominal Thickness", "mm", "insulation.thickness_nom"),
    ("d", "Minimum Thickness", "mm", "insulation.thickness_min"),
    ("e", "Core identification", "", "insulation.colour"),
    ("f", "Approx. diameter over insulation (+)", "mm", "insulation.diameter"),
]

HT_SCREENS_2 = [
    ("11", "Insulation screening", "", None),
    ("a", "Non Metallic - Material", "", "insulation_screen.material"),
    ("b", "Non Metallic - Type", "", "insulation_screen.type"),
    ("c", "Non Metallic - Nominal Thickness", "mm", "insulation_screen.thickness_nom"),
    ("d", "Metallic - Material", "", "metallic_screen.material"),
    ("e", "Metallic - Approx thickness / size", "mm", "metallic_screen.thickness_nom"),
    ("f", "Approx. diameter over screened core (+)", "mm", "metallic_screen.diameter"),
]

FILLER_INNER = [
    ("12", "Fillers", "", None),
    ("a", "Material", "", "filler.material"),
    ("13", "Inner sheath", "", None),
    ("a", "Material", "", "inner_sheath.material"),
    ("b", "Minimum thickness", "mm", "inner_sheath.thickness_min"),
    ("c", "Colour", "", "inner_sheath.colour"),
    ("d", "Approx. diameter over inner sheath (+)", "mm", "inner_sheath.diameter"),
]

ARMOUR = [
    ("14", "Armouring", "", None),
    ("a", "Material", "", "armour.material"),
    ("b", "Type of armouring", "", "armour.type"),
    ("c", "Dimension of armour (nominal)", "mm", "armour.armour_dims"),
    ("d", "Number of armour wires / strips (Min)", "Nos", "armour.no_armour_wires"),
    ("e", "Approx. diameter over armour (+)", "mm", "armour.diameter"),
]

OUTER = [
    ("15", "Outer sheath", "", None),
    ("a", "Material", "", "outer_sheath.material"),
    ("b", "Minimum Thickness", "mm", "outer_sheath.thickness_min"),
    ("c", "Colour", "", "outer_sheath.colour"),
    ("d", "Approx Overall Diameter of cable", "mm", "overall_dia"),
    ("e", "Approx. weight of cable (+)", "kg/km", "cable_weight"),
]

TAIL = [
    ("16", "Electrical Parameters", "", None),
    ("a", "Approx AC resistance of conductor at 90 Deg C", "Ohm/km", "conductor.ac_resistance"),
    ("b", "Approx Reactance of cable at 50 Hz", "Ohm/km", "reactance"),
    ("c", "Approx capacitance of Cable", "µF/km", "capacitance"),
    ("17", "Continuous Current Rating of cable (Under standard installation Condition)", "", None),
    ("a", "In Ground at 30 Deg C", "Amp", "current_ground"),
    ("b", "In Air at 40 Deg C", "Amp", "current_air"),
    ("c", "In Duct at 30 Deg C", "Amp", "current_duct"),
    ("18", "Short Ckt Current Rating of conductor for 1 sec", "kA", "sc_current"),
    ("19", "Packing length", "meter", "drum_length"),
    ("", "Non-standard length", "", "non_standard_length"),
    ("", "Overall Quantity tolerance", "%", "qty_tolerance"),
    ("20", "Type of Drum", "", "drum_type"),
    ("", "Drum code / size (F x B x T x flange)", "", "drum_code"),
    ("21", "Safe pulling force, when cable pulled with pulling eye", "N/Sqmm", "pulling_force"),
    ("22", "Recommended minimum bending radius", "mm", "bending_radius"),
    ("23", "Cable Identification (Embossing / Printing)", "", "marking"),
    ("24", "Sequential marking by printing", "", "sequential_marking"),
]


def _renumber(rows):
    out, n = [], 0
    for sl, p, u, k in rows:
        if sl and sl[0].isdigit():
            n += 1
            sl = str(n)
        out.append((sl, p, u, k))
    return out


def cable_layout(family: str, armoured: bool) -> list[tuple]:
    rows = list(HEAD) + list(CONDUCTOR)
    if family in ("HT_POWER_XLPE",):
        rows += HT_SCREENS_1 + INSULATION + HT_SCREENS_2
    else:
        rows += INSULATION
    rows += FILLER_INNER
    if armoured:
        rows += ARMOUR
    rows += OUTER + TAIL
    return _renumber(rows)


AB = [
    ("1", "Manufacturer's Name & Address", "", "manufacturer"),
    ("2", "Type and Size of Cable", "", "type_size"),
    ("3", "Voltage Grade", "kV", "voltage_grade"),
    ("4", "Applicable standard", "", "standard"),
    ("5", "Maximum Conductor temperature at continuous operation / short circuit", "Deg C", "max_temp_cont"),
    ("6", "Phase Conductor", "", None),
    ("a", "Material", "", "conductor.material"),
    ("b", "No. of cores x Nominal area", "Sqmm", "conductor.size_sqmm"),
    ("c", "No of wires (Min)", "Nos", "conductor.no_wires"),
    ("d", "Shape", "", "conductor.shape"),
    ("e", "Maximum DC resistance at 20 Deg C", "Ohm/km", "conductor.dc_resistance"),
    ("f", "Approx. diameter of conductor (+)", "mm", "conductor.diameter"),
    ("g", "Insulation material", "", "insulation.material"),
    ("h", "Nominal thickness of insulation", "mm", "insulation.thickness_nom"),
    ("i", "Minimum thickness of insulation", "mm", "insulation.thickness_min"),
    ("j", "Approx. diameter over insulation (+)", "mm", "insulation.diameter"),
    ("k", "Core identification", "", "insulation.colour"),
    ("7", "Street Light Conductor", "", None),
    ("a", "Material / No. x Nominal area", "Sqmm", "street_light.size_sqmm"),
    ("b", "No of wires (Min)", "Nos", "street_light.no_wires"),
    ("c", "Maximum DC resistance at 20 Deg C", "Ohm/km", "street_light.dc_resistance"),
    ("d", "Nominal thickness of insulation", "mm", "street_light.thickness_nom"),
    ("e", "Approx. diameter over insulation (+)", "mm", "street_light.diameter"),
    ("8", "Messenger (Neutral) Conductor", "", None),
    ("a", "Material", "", "messenger.material"),
    ("b", "Nominal area", "Sqmm", "messenger.size_sqmm"),
    ("c", "No. / diameter of wires", "No/mm", "messenger.no_dia_wires"),
    ("d", "Maximum DC resistance at 20 Deg C", "Ohm/km", "messenger.dc_resistance"),
    ("e", "Minimum breaking load", "kN", "messenger.uts"),
    ("f", "Bare / insulated; insulation thickness (nominal)", "mm", "messenger.thickness_nom"),
    ("g", "Approx. diameter of messenger (+)", "mm", "messenger.diameter"),
    ("9", "Approx overall diameter of bunched cable", "mm", "overall_dia"),
    ("10", "Approx. weight of cable", "kg/km", "cable_weight"),
    ("11", "Continuous current rating (phase conductor) in air at 40 Deg C", "Amp", "current_air"),
    ("12", "Short Ckt Current Rating of phase conductor for 1 sec", "kA", "sc_current"),
    ("13", "Packing length", "meter", "drum_length"),
    ("", "Overall Quantity tolerance", "%", "qty_tolerance"),
    ("14", "Type of Drum", "", "drum_type"),
    ("", "Drum code / size (F x B x T x flange)", "", "drum_code"),
    ("15", "Cable Identification (Embossing / Printing)", "", "marking"),
]

CONDUCTOR_BARE = [
    ("1", "Manufacturer's Name & Address", "", "manufacturer"),
    ("2", "Name / Code of conductor", "", "type_size"),
    ("3", "Applicable standard", "", "standard"),
    ("4", "Material of conductor", "", "conductor.material"),
    ("5", "Nominal aluminium area", "Sqmm", "conductor.size_sqmm"),
    ("6", "Stranding and wire diameter", "", None),
    ("a", "Aluminium / alloy wires: No. / dia", "No/mm", "aluminium_wire.no_dia_wires"),
    ("b", "Steel wires: No. / dia", "No/mm", "steel_core.no_dia_wires"),
    ("7", "Sectional area (total)", "Sqmm", "conductor.total_area"),
    ("8", "Approx. overall diameter of conductor", "mm", "overall_dia"),
    ("9", "Approx. mass of conductor", "kg/km", "cable_weight"),
    ("10", "Calculated maximum DC resistance at 20 Deg C", "Ohm/km", "conductor.dc_resistance"),
    ("11", "Calculated breaking load (UTS)", "kN", "conductor.uts"),
    ("12", "Lay ratio of outer layer (min / max)", "", "conductor.lay_ratio"),
    ("13", "Direction of lay of outermost layer", "", "conductor.lay_direction"),
    ("14", "Zinc coating of steel wires", "", "steel_core.zinc"),
    ("15", "Standard length of conductor per drum", "meter", "drum_length"),
    ("", "Overall Quantity tolerance", "%", "qty_tolerance"),
    ("16", "Type of Drum", "", "drum_type"),
    ("", "Drum code / size (F x B x T x flange)", "", "drum_code"),
]

COVERED = [
    ("1", "Manufacturer's Name & Address", "", "manufacturer"),
    ("2", "Type and Size of covered conductor", "", "type_size"),
    ("3", "Rated voltage", "kV", "voltage_grade"),
    ("4", "Applicable standard / specification", "", "standard"),
    ("5", "Conductor", "", None),
    ("a", "Material", "", "conductor.material"),
    ("b", "Nominal area", "Sqmm", "conductor.size_sqmm"),
    ("c", "No. / diameter of wires", "No/mm", "conductor.no_dia_wires"),
    ("d", "Maximum DC resistance at 20 Deg C", "Ohm/km", "conductor.dc_resistance"),
    ("e", "Approx. diameter of conductor", "mm", "conductor.diameter"),
    ("f", "Water blocking", "", "water_blocking"),
    ("6", "Conductor screen", "", None),
    ("a", "Material / nominal thickness", "mm", "conductor_screen.thickness_nom"),
    ("7", "Covering (insulation) layers", "", None),
    ("a", "Inner layer material / nominal thickness", "mm", "insulation.thickness_nom"),
    ("b", "Outer layer material / nominal thickness", "mm", "outer_sheath.thickness_nom"),
    ("c", "Total covering thickness (nominal)", "mm", "insulation.total_thickness"),
    ("8", "Approx overall diameter", "mm", "overall_dia"),
    ("9", "Approx. weight", "kg/km", "cable_weight"),
    ("10", "Breaking load of conductor", "kN", "conductor.uts"),
    ("11", "Packing length", "meter", "drum_length"),
    ("12", "Type of Drum", "", "drum_type"),
    ("", "Drum code / size", "", "drum_code"),
    ("13", "Identification marking", "", "marking"),
]


def layout_for(family: str, armoured: bool) -> list[tuple]:
    if family in ("LT_AB_CABLE", "HT_AB_CABLE"):
        return AB
    if family in ("ACSR", "AAAC", "AAC", "AL59", "HTLS"):
        return CONDUCTOR_BARE
    if family == "COVERED_CONDUCTOR":
        return COVERED
    return cable_layout(family, armoured)
