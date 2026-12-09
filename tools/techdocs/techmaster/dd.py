"""Drum drawing (DD) - our format (A4 landscape, '<WOODEN|STEEL> DRUM DRAWING FOR- <item>', cross-sectional view +
front view, data box, same title block as the CSD - see _work/format/dd_format.json), drawn to scale, with a dimensions
table giving the source of each value. The drum is the one the costing logic chose (drum.choose)."""
from __future__ import annotations

import math

from . import drum as drm
from .csd import A4, BLUE, _scale_txt, _ukey, title_block
from .svgdraw import Svg
from .values import TBC, V


def resolve(item, vs, d: dict, kv: float | None) -> tuple[list[V], dict]:
    """Drum particulars with sources -> ([V], dims for drawing)."""
    out: list[V] = []
    dims: dict = {}

    def put(key, val, level, src, unit="", num=None, note=""):
        out.append(V(key, str(val), level, src, num, unit, note))

    code = d.get("code")
    if not code:
        put("drum.code", TBC, "TBC", d.get("note") or "no drum chosen by the costing for this item")
        od = vs.n("overall_dia")
        ln = d.get("length_m") or vs.n("drum_length")
        prop = drm.propose_by_capacity(od, ln) if od and ln else []
        if prop:
            put("drum.proposal", "; ".join(f"{c} (capacity ~{cap:,.0f} m)" for c, cap in prop), "CALC",
                "indicative capacity check over DRUM MASTER wooden drums (plain layer winding, IS 10418 cl 0.4 clearance) - proposal only")
        return out, dims
    kind = "STEEL" if str(d.get("type", "")).upper().startswith("STEEL") or code.startswith("SP") else "WOOD"
    put("drum.code", code, "COST", d["ref"])
    put("drum.type", "Steel drum" if kind == "STEEL" else "Wooden drum", "COST", d["ref"])
    size = d.get("size") or ""
    m = drm.master().get(code, {})
    src_size = (m.get("_ref", "") + f" 'Drum Size (F x b x t x Ft)' = '{size}'") if m else d["ref"]
    p = drm.parse_size(size, kind)
    unit_note = "inches x 25.4" if p.get("unit_src") == "inch" else "mm as printed"
    if p:
        put("drum.size_label", size, "COST", src_size)
        for k, lab in (("flange_dia", "Flange diameter"), ("barrel_dia", "Barrel diameter"), ("traverse", "Traverse (inside width)"), ("flange_thk", "Flange thickness")):
            if p.get(k):
                dims[k] = p[k]
                put(f"drum.{k}", f"{p[k]:.0f}", "COST", src_size + f" ({unit_note})", "mm", p[k])
    else:
        put("drum.size_label", TBC, "TBC", f"DRUM MASTER has no size for {code}")
    dd = drm.drawing_dims().get(code)
    if dd:
        var = dd.get("dimension_variants_mm (flange,barrel,traverse)") or []
        txt = "; ".join(f"{v['values']} ({v['pages']} pages)" for v in var)
        note = "CONFLICT between our past drum drawings" if dd.get("conflict") else ""
        put("drum.past_drawings", txt, "L4", f"our past drum drawings of {code} (_work/format/dd_dimensions.json, {dd.get('files')} files)", note=note)
        if p and var:
            best = max(var, key=lambda v: v["pages"])["values"]
            if any(abs(a - b) > 25 for a, b in zip(best, (p.get("flange_dia", 0), p.get("barrel_dia", 0), p.get("traverse", 0)))):
                dims["conflict_with_drawings"] = best
    F, B, T = dims.get("flange_dia"), dims.get("barrel_dia"), dims.get("traverse")
    if F and B and T:
        tr = drm.table_row(F, B, T)
        isd = drm.is10418(F, B, T)
        con = drm.construction(code)
        if not dims.get("flange_thk"):
            if tr and tr.get("flange_thickness_mm"):
                dims["flange_thk"] = float(tr["flange_thickness_mm"])
                put("drum.flange_thk", f"{dims['flange_thk']:.1f}", "L4", "our drum details table " + tr["_src"], "mm", dims["flange_thk"])
            elif isd and isd.get("flange_thk"):
                dims["flange_thk"] = isd["flange_thk"]
                put("drum.flange_thk", f"{isd['flange_thk']:g}", "L5", isd["ref"], "mm", isd["flange_thk"])
            else:
                put("drum.flange_thk", TBC, "TBC", "flange thickness not in DRUM MASTER size, drum table or IS 10418 match", "mm")
        ow = T + 2 * (dims.get("flange_thk") or 0)
        if dims.get("flange_thk"):
            dims["overall_width"] = ow
            put("drum.overall_width", f"{ow:.0f}", "CALC", "traverse + 2 x flange thickness", "mm", ow)
        if tr and tr.get("centre_bore_mm"):
            dims["spindle"] = tr["centre_bore_mm"]
            put("drum.spindle_hole", tr["centre_bore_mm"], "L4", "our drum details table " + tr["_src"], "mm")
        elif isd:
            dims["spindle"] = isd["centre_hole"]
            put("drum.spindle_hole", f"{isd['centre_hole']:g}", "L5", isd["ref"], "mm", isd["centre_hole"])
        else:
            put("drum.spindle_hole", TBC, "TBC", "centre (spindle) hole not in drum BOM / drum table; drum is not an IS 10418 Table 1 size", "mm")
        if tr and tr.get("pin_hole_mm"):
            put("drum.pin_hole", str(tr["pin_hole_mm"]), "L4", "our drum details table " + tr["_src"], "mm")
        if con.get("tie_rods"):
            n, dia_in, len_in, ref = con["tie_rods"]
            dims["bolts"] = n
            put("drum.bolts", f"{n} nos tie rods, {dia_in * 25.4:.1f} mm ({dia_in:g} in) dia x {len_in:g} in long", "BOM", ref)
        elif tr and tr.get("tie_rods"):
            dims["bolts"] = int(tr["tie_rods"])
            put("drum.bolts", f"{tr['tie_rods']} nos tie rods, {tr.get('tie_rod_dia_mm')} mm dia", "L4", "our drum details table " + tr["_src"])
        elif isd and isd.get("studs"):
            dims["bolts"] = isd["studs"][0]
            put("drum.bolts", f"{isd['studs'][0]} nos clamping studs, {isd['studs'][1]:g} mm dia", "L5", isd["ref"])
        else:
            put("drum.bolts", TBC, "TBC", f"no drum BOM line for {code} (DRUM BOM COST) and no IS 10418 match")
        if con.get("legging"):
            put("drum.legging", f"{con['legging'][1]} ({con['legging'][0]:g} CFT)", "BOM", con["legging"][2])
        if con.get("plates"):
            put("drum.plates", f"{con['plates'][0]} nos {con['plates'][1]}", "BOM", con["plates"][2])
        if isd:
            put("drum.is10418_size", isd["size"], "L5", isd["ref"])
        else:
            put("drum.is10418_size", "Not an IS 10418 Table 1 size (LPI inch-size drum)", "CALC", "compared with IS 10418 Table 1 (+-20 mm)")
    # packing length / weights
    ln = d.get("length_m")
    if ln:
        put("drum.length", f"{ln:,.0f} ± 5%", "COST", d["ref"], "m", ln)
    else:
        put("drum.length", TBC, "TBC", "packing length not in costing / DRUM LINES", "m")
    od = vs.n("overall_dia")
    w = vs.n("cable_weight")
    wv = vs.get("cable_weight")
    if ln and w:
        net = w * ln / 1000
        put("drum.net_weight", f"{net:,.0f}", "CALC", f"cable weight {w:g} kg/km [{wv.level}: {wv.source[:80]}] x {ln:g} m", "kg", net)
    else:
        put("drum.net_weight", TBC, "TBC", "cable weight or packing length TO CONFIRM", "kg")
    put("drum.gross_weight", TBC, "TBC", "drum tare weight is not on file (DRUM BOM COST has no drum weight); gross = net + tare", "kg")
    if od and F and B and T:
        cap = drm.capacity_m(dims, od)
        put("drum.capacity", f"{cap:,.0f}", "CALC", f"plain layer winding (no nesting) of cable dia {od:.1f} mm, flange clearance min(75 mm, cable dia) per IS 10418 cl 0.4 "
            "(IS 10418 gives no capacity formula - indicative)", "m", cap)
        dims["capacity"] = cap
        mb, mref = drm.min_barrel(int(math.ceil(item.cores or 1)), kv, od)
        if item.family not in ("ACSR", "AAAC", "AAC", "AL59", "HTLS", "COVERED_CONDUCTOR"):
            put("drum.min_barrel", f"{mb:.0f}", "L5", mref, "mm", mb)
            dims["min_barrel"] = mb
        dims["od"] = od
        h = (F - B) / 2
        clear = min(75.0, od)
        if cap and ln:
            layers_needed = None
            turns = math.floor(T / od)
            L, k = 0.0, 0
            while L < ln * 1000 and k < 200:
                L += math.pi * (B + od * (2 * k + 1)) * turns
                k += 1
            layers_needed = k
            dims["wound_dia"] = B + 2 * od * layers_needed
            put("drum.wound_dia", f"{dims['wound_dia']:.0f}", "CALC", f"{layers_needed} layers of {turns} turns for {ln:g} m (plain layer winding, no nesting)", "mm", dims["wound_dia"])
            dims["clearance"] = (F - dims["wound_dia"]) / 2
            put("drum.clearance", f"{dims['clearance']:.0f}", "CALC", f"(flange - wound dia)/2; IS 10418 cl 0.4 needs >= {clear:.0f} mm", "mm", dims["clearance"])
    return out, dims


def draw(item, vals: list[V], dims: dict, utility: str, date: str, kind_word: str) -> str:
    s = Svg(*A4)
    s.rect(7, 7, A4[0] - 14, A4[1] - 14, 0.5)
    title = f"{kind_word} DRUM DRAWING FOR- {item.name}"
    s.text(A4[0] / 2, 16, title, 3.6, "middle", bold=True)
    F, B, T = dims.get("flange_dia"), dims.get("barrel_dia"), dims.get("traverse")
    code = next((v.value for v in vals if v.key == "drum.code"), "")
    if not (F and B and T):
        s.text(90, 80, "DRUM NOT DRAWN - drum / size TO CONFIRM", 3.2, "middle", col="#b00000")
        sc = 1.0
    else:
        ft = dims.get("flange_thk") or 0.04 * F
        W = T + 2 * ft
        sc = min(82.0 / F, 60.0 / W, 0.2)
        for cand in (1 / 5, 1 / 8, 1 / 10, 1 / 12.5, 1 / 15, 1 / 20, 1 / 25, 1 / 30):
            if cand <= sc:
                sc = cand
                break
        # cross-sectional view (side elevation): left
        cx, cy = 44.0, 82.0
        h, w = F * sc, W * sc
        x0 = cx - w / 2
        s.text(cx, cy - h / 2 - 7, "CROSS SECTIONAL VIEW", 2.4, "middle", bold=True)
        s.rect(x0, cy - h / 2, ft * sc, h, 0.35, fill="#e4c99b")
        s.rect(x0 + w - ft * sc, cy - h / 2, ft * sc, h, 0.35, fill="#e4c99b")
        s.rect(x0 + ft * sc, cy - B * sc / 2, T * sc, B * sc, 0.3, fill="#f3e4c6")
        if dims.get("wound_dia"):
            wd = min(dims["wound_dia"], F) * sc
            for sgn in (-1, 1):
                y1 = cy + sgn * B * sc / 2
                y2 = cy + sgn * wd / 2
                s.add(f'<rect x="{x0 + ft * sc:.2f}" y="{min(y1, y2):.2f}" width="{T * sc:.2f}" height="{abs(y2 - y1):.2f}" fill="#9a9a9a" fill-opacity="0.45" stroke="none"/>')
        s.line(x0 - 4, cy, x0 + w + 4, cy, 0.15, dash="3,1,0.6,1")
        # dims
        s.line(x0 + w + 2, cy - h / 2, x0 + w + 9, cy - h / 2, 0.12)
        s.line(x0 + w + 2, cy + h / 2, x0 + w + 9, cy + h / 2, 0.12)
        _dim_v(s, x0 + w + 8, cy - h / 2, cy + h / 2, f"FLANGE Ø{F:.0f}")
        _dim_v(s, x0 + ft * sc + T * sc / 2, cy - B * sc / 2, cy + B * sc / 2, f"BARREL Ø{B:.0f}")
        s.dim_h(x0 + ft * sc, x0 + w - ft * sc, cy + h / 2 + 5, f"TRAVERSE {T:.0f}")
        s.dim_h(x0, x0 + w, cy + h / 2 + 11, f"OVERALL WIDTH {W:.0f}" + ("" if dims.get("flange_thk") else " (flange thk TO CONFIRM)"))
        s.text(x0 - 1, cy - h / 2 - 1.5, f"FLANGE THK {dims['flange_thk']:.0f}" if dims.get("flange_thk") else "FLANGE THK TO CONFIRM", 1.8,
               col="#000" if dims.get("flange_thk") else "#b00000")
        # front view: right
        fx, fy = 122.0, 82.0
        s.text(fx, fy - h / 2 - 7, "FRONT VIEW", 2.4, "middle", bold=True)
        s.circle(fx, fy, F * sc / 2, fill="#e4c99b", sw=0.35)
        s.circle(fx, fy, B * sc / 2, sw=0.2, col="#555")
        sp = dims.get("spindle")
        try:
            spv = float(str(sp).split("-")[-1])
        except (TypeError, ValueError):
            spv = None
        if spv:
            s.circle(fx, fy, spv * sc / 2, fill="#ffffff", sw=0.3)
            s.text(fx, fy + spv * sc / 2 + 3, f"BORE Ø{sp}", 1.8, "middle")
        else:
            s.circle(fx, fy, 0.8, fill="#b00000", sw=0.1, col="#b00000")
            s.text(fx, fy + 3.5, "BORE TO CONFIRM", 1.8, "middle", col="#b00000")
        nb = dims.get("bolts")
        if nb:
            rb = (B / 2 - 25) * sc if B > 120 else B * sc / 3
            for k in range(int(nb)):
                a = 2 * math.pi * k / nb + math.pi / 4
                s.circle(fx + rb * math.cos(a), fy + rb * math.sin(a), 0.7, fill="#333", sw=0.1)
            s.text(fx, fy - B * sc / 2 - 1.5, f"{int(nb)} TIE RODS", 1.8, "middle")
        s.text(fx, fy + F * sc / 2 + 4, "MS PLATE / NAME PLATE ON FLANGE", 1.7, "middle", col="#444")
    # data box (our format: blue text, one item per line) + dimensions table
    _table(s, vals)
    drg = f"DD-{code or item.code}-{_ukey(utility)}"
    title_block(s, f"{kind_word} DRUM {code} FOR {item.name}", item.code, utility, drg, date, _scale_txt(sc))
    return s.render()


def _dim_v(s, x, y1, y2, label):
    s.arrow(x, (y1 + y2) / 2, x, y1)
    s.arrow(x, (y1 + y2) / 2, x, y2)
    s.add(f'<text x="{x - 1:.2f}" y="{(y1 + y2) / 2:.2f}" font-family="Arial" font-size="2" text-anchor="middle" transform="rotate(-90 {x - 1:.2f} {(y1 + y2) / 2:.2f})">{label}</text>')


LABEL = {"drum.code": "DRUM CODE", "drum.type": "TYPE", "drum.size_label": "SIZE (F x B x T x Ft)", "drum.flange_dia": "FLANGE DIA (mm)",
         "drum.barrel_dia": "BARREL DIA (mm)", "drum.traverse": "TRAVERSE (mm)", "drum.flange_thk": "FLANGE / LEGGING THK (mm)",
         "drum.overall_width": "OVERALL WIDTH (mm)", "drum.spindle_hole": "SPINDLE (CENTRE) HOLE (mm)", "drum.pin_hole": "PIN HOLE (mm)",
         "drum.bolts": "BOLTS / TIE RODS", "drum.legging": "BARREL LEGGING", "drum.plates": "BUSH / CENTRE PLATES", "drum.is10418_size": "IS 10418 SIZE",
         "drum.length": "PACKING LENGTH (m)", "drum.net_weight": "NET CABLE WEIGHT (kg)", "drum.gross_weight": "GROSS WEIGHT (kg)",
         "drum.capacity": "CAPACITY, indicative (m)", "drum.min_barrel": "MIN BARREL IS 10418 App A (mm)", "drum.wound_dia": "WOUND DIA (mm)",
         "drum.clearance": "FLANGE CLEARANCE (mm)", "drum.past_drawings": "OUR PAST DRAWINGS (F,B,T mm)", "drum.proposal": "PROPOSAL (capacity)"}


def _table(s, vals: list[V]):
    x, y = 172.0, 22.0
    s.text(x, y, "DRUM DATA (value | source level)", 2.2, bold=True, col=BLUE)
    rh = min(5.0, 124.0 / max(len(vals), 1))
    for i, v in enumerate(vals):
        yy = y + 3 + i * rh
        s.rect(x, yy, 115, rh, 0.12)
        s.text(x + 1, yy + rh - 1.2, LABEL.get(v.key, v.key), 1.7, col=BLUE)
        col = "#b00000" if v.value == TBC else "#000"
        s.text(x + 46, yy + rh - 1.2, str(v.value)[:52], 1.7, col=col)
        s.text(x + 113.5, yy + rh - 1.2, v.level, 1.6, "end", col="#555")
