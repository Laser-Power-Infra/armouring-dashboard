"""Cable cross-section drawing (CSD) - our format (A4 landscape, 'CSD FOR - <ERP item name>', blue layer callouts with
leader lines, title block bottom right: product name, ERP code, designed / checked / approved, company, DRG NO, edition,
sheet - see _work/format/csd_format.json), plus what the old format lacked: drawn to a stated scale and a layer table
with thickness / diameter and the source level of each value. Company name per standing rule: Laser Power & Infra Limited."""
from __future__ import annotations

import math

from .common import COMPANY, STATUS
from .geometry import strand_layout
from .svgdraw import Svg, esc
from .values import TBC

A4 = (297.0, 210.0)
BLUE = "#0000FF"
COL = {"cond_AL": "#b9bcc2", "cond_CU": "#d08a4e", "cond": "#c9c9c9", "steel": "#6b6f75", "cs": "#3a3a3a", "ins": "#f2f2f2",
       "is": "#3a3a3a", "cu_tape": "#c06a2b", "filler": "#dcdcdc", "inner": "#a6a6a6", "armour": "#7d7d7d", "outer": "#262626"}


def _scale(od: float, avail: float = 112.0) -> float:
    for s in (10, 8, 6, 5, 4, 3, 2.5, 2, 1.5, 1, 0.75, 0.5, 0.4):
        if od * s <= avail:
            return s
    return 0.3


def _scale_txt(s: float) -> str:
    return f"{s:g}:1" if s >= 1 else f"1:{1 / s:g}"


def _v(vs, key, unit=""):
    v = vs.get(key)
    if not v:
        return "", ""
    txt = v.value if v.value != TBC else TBC
    return (txt + (f" {unit}" if unit and v.value != TBC and unit not in txt else "")), v.level


def title_block(s: Svg, item_name: str, item_code: str, utility: str, drg_no: str, date: str, scale: str, kind: str = "CSD"):
    x, y, w = 172.0, 150.0, 115.0
    h = 50.0
    s.rect(x, y, w, h, 0.45)
    s.text(x + 1.5, y + 3.2, "PRODUCT NAME -", 2.0, bold=True)
    s.wrap(x + 25, y + 3.2, item_name, w - 27, 2.1)
    s.line(x, y + 9.5, x + w, y + 9.5, 0.2)
    s.text(x + 1.5, y + 13.0, "ERP CODE -", 2.0, bold=True)
    s.text(x + 25, y + 13.0, item_code, 2.3, bold=True)
    s.text(x + 60, y + 13.0, "UTILITY -", 2.0, bold=True)
    s.text(x + 76, y + 13.0, utility[:26], 2.0)
    s.line(x, y + 15.5, x + w, y + 15.5, 0.2)
    # designed / checked / approved
    s.text(x + 30, y + 18.2, "NAME", 1.8, "middle", bold=True)
    s.text(x + 62, y + 18.2, "DATE", 1.8, "middle", bold=True)
    for i, lab in enumerate(("Designed By-", "Checked By-", "Approved By-")):
        yy = y + 19.5 + i * 4.5
        s.line(x, yy, x + 72, yy, 0.15)
        s.text(x + 1.5, yy + 3.2, lab, 1.9)
        if i == 0:
            s.text(x + 30, yy + 3.2, "(draft - master generator)", 1.6, "middle", col="#777")
            s.text(x + 62, yy + 3.2, date, 1.8, "middle")
    s.line(x + 20, y + 15.5, x + 20, y + 33, 0.15)
    s.line(x + 52, y + 15.5, x + 52, y + 33, 0.15)
    s.line(x + 72, y + 15.5, x + 72, y + 33, 0.15)
    s.line(x, y + 33, x + w, y + 33, 0.2)
    # company + first-angle symbol
    s.text(x + 93.5, y + 22.5, COMPANY.upper(), 2.25, "middle", bold=True)
    s.circle(x + 84, y + 28.5, 1.6, sw=0.2)
    s.circle(x + 84, y + 28.5, 0.7, sw=0.2)
    s.add(f'<path d="M {x + 88:.2f} {y + 26.9:.2f} L {x + 93:.2f} {y + 26.2:.2f} L {x + 93:.2f} {y + 30.8:.2f} L {x + 88:.2f} {y + 30.1:.2f} Z" fill="none" stroke="#000" stroke-width="0.2"/>')
    s.text(x + 104, y + 29.5, f"SCALE {scale}", 1.9, "middle")
    s.text(x + 1.5, y + 37.5, "DRG NO. -", 2.0, bold=True)
    s.text(x + 18, y + 37.5, drg_no, 2.2, bold=True)
    s.text(x + 1.5, y + 42.0, "Edition- 00", 1.9)
    s.text(x + 30, y + 42.0, "Sheet- 01", 1.9)
    s.text(x + 55, y + 42.0, f"Date- {date}", 1.9)
    s.line(x, y + 44, x + w, y + 44, 0.2)
    s.text(x + 1.5, y + 47.6, STATUS, 1.75, bold=True, col="#b00000")


def _callouts(s: Svg, items: list[tuple[str, str, float, float]], x0: float = 186.0, y0: float = 30.0, step: float = 9.0):
    """items: (label, detail, px, py) -> blue texts in a right-hand column with leader lines to (px, py)."""
    items = sorted(items, key=lambda t: t[3])
    for i, (lab, det, px, py) in enumerate(items):
        ty = y0 + i * step
        s.line(px, py, x0 - 6, ty - 0.8, 0.18, BLUE)
        s.line(x0 - 6, ty - 0.8, x0 - 1, ty - 0.8, 0.18, BLUE)
        s.circle(px, py, 0.45, fill=BLUE, sw=0.1, col=BLUE)
        s.text(x0, ty, lab, 2.3, col=BLUE, bold=True)
        if det:
            col = "#b00000" if TBC in det else BLUE
            s.text(x0, ty + 3.2, det[:70], 1.9, col=col)


def _table(s: Svg, rows: list[list[str]], x=14.0, y=153.0, widths=(34, 46, 22, 24, 30)):
    heads = ["LAYER", "MATERIAL", "THK. (mm)", "DIA OVER (mm)", "SOURCE LEVEL"]
    rh = 3.6
    n = min(len(rows), 12)
    rh = min(rh, 44.0 / (n + 1))
    cx = x
    for wd, h in zip(widths, heads):
        s.rect(cx, y, wd, rh, 0.2, fill="#e8eef8")
        s.text(cx + 0.8, y + rh - 1.0, h, 1.7, bold=True)
        cx += wd
    for i, r in enumerate(rows[:n]):
        cy = y + rh * (i + 1)
        cx = x
        for wd, val in zip(widths, r):
            s.rect(cx, cy, wd, rh, 0.15)
            col = "#b00000" if TBC in str(val) else "#000"
            maxc = int(wd / 0.95)
            s.text(cx + 0.8, cy + rh - 1.0, str(val)[:maxc], 1.6, col=col)
            cx += wd


def draw(item, vs, geom, utility: str, date: str) -> tuple[str, list[str]]:
    """Returns (svg text, notes)."""
    s = Svg(*A4)
    s.rect(7, 7, A4[0] - 14, A4[1] - 14, 0.5)
    notes: list[str] = []
    title = f"CSD FOR - {item.name}"
    s.text(A4[0] / 2, 16, title, 4.0, "middle", bold=True)
    s.line(A4[0] / 2 - min(130, len(title) * 1.05), 17.2, A4[0] / 2 + min(130, len(title) * 1.05), 17.2, 0.3)
    od = geom.get("od") or 0
    kind = geom.get("kind")
    cx, cy = 86.0, 80.0
    callouts: list[tuple[str, str, float, float]] = []
    rows: list[list[str]] = []
    if not od or kind == "none":
        s.text(cx, cy, "CROSS-SECTION NOT DRAWN - overall diameter TO CONFIRM", 3.0, "middle", col="#b00000")
        sc = 1.0
        notes.append("CSD not drawn to scale: no overall diameter")
    else:
        sc = _scale(od)
        if kind == "cable":
            _cable(s, vs, geom, cx, cy, sc, callouts, rows, item)
        elif kind == "conductor":
            _conductor(s, vs, geom, cx, cy, sc, callouts, rows, item)
        elif kind == "ab":
            _ab(s, vs, geom, cx, cy, sc, callouts, rows, item)
        elif kind == "covered":
            _covered(s, vs, geom, cx, cy, sc, callouts, rows, item)
        # overall dia dimension line
        r = od / 2 * sc
        y_d = cy + r + 6
        s.line(cx - r, cy, cx - r, y_d + 1, 0.12, dash="1,0.8")
        s.line(cx + r, cy, cx + r, y_d + 1, 0.12, dash="1,0.8")
        s.dim_h(cx - r, cx + r, y_d, f"Ø {vs.get('overall_dia').value if vs.get('overall_dia') else f'{od:.1f}'} mm (approx.)", 2.3)
    _callouts(s, callouts)
    _table(s, rows)
    s.text(14, 151.5, "LAYER TABLE (values and sources: GTP / sources file of this item)", 1.9, bold=True)
    s.text(14, 201, "Drawn to the scale stated on A4. Dimensions are nominal/calculated design values - see source level; "
                    "TO CONFIRM = no admissible source.", 1.7, col="#444")
    drg = f"CSD-{item.code}-{_ukey(utility)}"
    title_block(s, item.name, item.code, utility, drg, date, _scale_txt(sc))
    return s.render(), notes


def _ukey(u: str) -> str:
    return "".join(ch for ch in u.upper() if ch.isalnum())[:12] or "GEN"


def _pt(cx, cy, r, ang_deg):
    a = math.radians(ang_deg)
    return cx + r * math.cos(a), cy - r * math.sin(a)


def _row(vs, layer, mkey, tkey, dkey):
    m = vs.get(mkey).value if mkey and vs.get(mkey) else ""
    t = vs.get(tkey).value if tkey and vs.get(tkey) else ""
    d = vs.get(dkey).value if dkey and vs.get(dkey) else ""
    lv = "/".join(x for x in dict.fromkeys(vs.get(k).level for k in (mkey, tkey, dkey) if k and vs.get(k)))
    return [layer, m, t, d, lv]


def _cable(s, vs, g, cx, cy, sc, callouts, rows, item):
    od = g["od"]
    R = od / 2 * sc
    d_us = g["d_us"] * sc / 2
    s.ring(cx, cy, d_us, R, COL["outer"])
    callouts_out = ("OUTER SHEATH", f"{_v(vs, 'outer_sheath.material')[0][:34]}, min {_v(vs, 'outer_sheath.thickness_min')[0]} mm", *_pt(cx, cy, (R + d_us) / 2, 30))
    arm = g.get("armour")
    r_ua = (g["d_ua"] or g["d_core"]) * sc / 2
    if arm:
        t = arm["t"] * sc
        if arm["kind"] == "WIRE" and arm.get("n"):
            n = int(arm["n"])
            rc = r_ua + t / 2
            s.ring(cx, cy, r_ua, r_ua + t, "#ffffff", 0.05)
            for k in range(n):
                a = 2 * math.pi * k / n
                s.circle(cx + rc * math.cos(a), cy + rc * math.sin(a), t / 2 * 0.97, fill=COL["armour"], sw=0.05)
        else:
            s.ring(cx, cy, r_ua, r_ua + t, COL["armour"])
        callouts.append(("ARMOUR", f"{_v(vs, 'armour.type')[0][:28]} {_v(vs, 'armour.armour_dims')[0][:24]}, {_v(vs, 'armour.no_armour_wires')[0]} nos", *_pt(cx, cy, r_ua + t / 2, 18)))
    if g["n"] > 1:
        s.ring(cx, cy, g["d_lay"] * sc / 2, r_ua, COL["inner"])
        s.circle(cx, cy, g["d_lay"] * sc / 2, fill=COL["filler"], sw=0.1)
        callouts.append(("INNER SHEATH", f"{_v(vs, 'inner_sheath.material')[0][:30]}, min {_v(vs, 'inner_sheath.thickness_min')[0]} mm", *_pt(cx, cy, (g['d_lay'] * sc / 2 + r_ua) / 2, 6)))
        callouts.append(("FILLER", _v(vs, "filler.material")[0][:50], *_pt(cx, cy, g["d_lay"] * sc / 2 * 0.93, -8)))
    callouts.insert(0, callouts_out)
    # cores
    pts = g["cores"]
    right = max(pts, key=lambda p: p[0] - abs(p[1]) * 0.2)
    dc = g["d_cond"]
    mat = item.material or ""
    for (x, y, r) in pts:
        rr = r * sc
        X, Y = cx + x * sc, cy + y * sc
        reduced = abs(r * 2 - g["d_core"]) > 0.05
        k = (r * 2) / g["d_core"] if g["d_core"] else 1
        s.circle(X, Y, rr, fill=COL["ins"], sw=0.15)
        rcond = dc / 2 * k * sc
        if g["ht"]:
            # cu tape, insulation screen, insulation, conductor screen
            s.circle(X, Y, rr, fill=COL["cu_tape"], sw=0.1)
            ri = rr - max(0.25, 0.08 * rr)
            s.circle(X, Y, ri, fill=COL["is"], sw=0.05)
            s.circle(X, Y, ri - max(0.3, 0.06 * rr), fill=COL["ins"], sw=0.05)
            s.circle(X, Y, rcond * 1.06, fill=COL["cs"], sw=0.05)
        s.circle(X, Y, rcond, fill=COL.get(f"cond_{mat}", COL["cond"]), sw=0.1)
        nw = vs.n("conductor.no_wires")
        if nw and nw < 100 and not reduced:
            # draw strands of a circular stranded conductor (schematic count)
            from .geometry import layer_counts
            wd = 2 * rcond / (2 * len(layer_counts(int(nw), 0, 1.0)) - 1)
            for (sx, sy, sr, _) in strand_layout([(n_, wd) for n_ in layer_counts(int(nw), 0, wd)]):
                s.circle(X + sx, Y + sy, sr * 0.96, sw=0.04, col="#555")
    X, Y, r = cx + right[0] * sc, cy + right[1] * sc, right[2] * sc
    if g["ht"]:
        callouts.append(("METALLIC SCREEN", f"{_v(vs, 'metallic_screen.material')[0][:44]}", X + r * 0.7, Y - r * 0.7))
        callouts.append(("INSULATION SCREEN", f"semi-conducting, {_v(vs, 'insulation_screen.thickness_nom')[0]} mm", X + r * 0.9, Y - r * 0.2))
    callouts.append(("INSULATION", f"{_v(vs, 'insulation.material')[0][:30]}, nom {_v(vs, 'insulation.thickness_nom')[0]} mm", X + r * 0.75, Y + r * 0.2))
    if g["ht"]:
        callouts.append(("CONDUCTOR SCREEN", f"semi-conducting, {_v(vs, 'conductor_screen.thickness_nom')[0]} mm", X + dc / 2 * sc * 1.03, Y))
    callouts.append(("CONDUCTOR", f"{_v(vs, 'conductor.material')[0][:26]}, {_v(vs, 'conductor.size_sqmm')[0]} sq mm, {_v(vs, 'conductor.no_wires')[0][:20]} wires", X, Y + dc / 4 * sc))
    rows += [_row(vs, "Conductor", "conductor.material", "", "conductor.diameter")]
    if g["ht"]:
        rows += [_row(vs, "Conductor screen", "conductor_screen.material", "conductor_screen.thickness_nom", "")]
    rows += [_row(vs, "Insulation", "insulation.material", "insulation.thickness_nom", "insulation.diameter")]
    if g["ht"]:
        rows += [_row(vs, "Insulation screen", "insulation_screen.material", "insulation_screen.thickness_nom", ""),
                 _row(vs, "Metallic screen", "metallic_screen.material", "metallic_screen.thickness_nom", "metallic_screen.diameter")]
    if g["n"] > 1:
        rows += [_row(vs, "Filler", "filler.material", "", ""), _row(vs, "Inner sheath (min)", "inner_sheath.material", "inner_sheath.thickness_min", "inner_sheath.diameter")]
    if arm:
        rows += [_row(vs, "Armour", "armour.material", "armour.armour_dims", "armour.diameter")]
    rows += [_row(vs, "Outer sheath (min)", "outer_sheath.material", "outer_sheath.thickness_min", "overall_dia")]


def _conductor(s, vs, g, cx, cy, sc, callouts, rows, item):
    layers = g.get("layers") or []
    if not layers:
        s.circle(cx, cy, g["od"] / 2 * sc, fill=COL["cond_AL"], sw=0.2)
        callouts.append(("CONDUCTOR", "stranding TO CONFIRM", cx, cy))
        return
    lay = [(n, d) for n, d, _ in layers]
    mats = [m for _, _, m in layers]
    for (x, y, r, li) in strand_layout(lay):
        s.circle(cx + x * sc, cy + y * sc, r * sc * 0.98, fill=COL["steel"] if mats[li] == "steel" else COL["cond_AL"], sw=0.08)
    r_out = sum(d for _, d in lay) * sc - (lay[0][1] * sc / 2 if lay[0][0] == 1 else 0)
    callouts.append(("ALUMINIUM / ALLOY WIRES", f"{_v(vs, 'aluminium_wire.no_dia_wires')[0]} (No./mm)", *_pt(cx, cy, r_out - lay[-1][1] * sc / 2, 25)))
    if "steel" in mats:
        callouts.append(("STEEL CORE (GALVANISED)", f"{_v(vs, 'steel_core.no_dia_wires')[0]} (No./mm)", cx, cy))
    rows += [["Aluminium wires", _v(vs, "conductor.material")[0][:40], _v(vs, "aluminium_wire.no_dia_wires")[0], _v(vs, "overall_dia")[0], vs.get("overall_dia").level if vs.get("overall_dia") else ""]]
    if "steel" in mats:
        rows += [["Steel core", "Galvanised steel", _v(vs, "steel_core.no_dia_wires")[0], "", "ITEM"]]
    rows += [["Mass (approx.)", "", "", _v(vs, "cable_weight")[0] + " kg/km", vs.get("cable_weight").level if vs.get("cable_weight") else ""],
             ["DC resistance 20 C", "", "", _v(vs, "conductor.dc_resistance")[0] + " ohm/km", vs.get("conductor.dc_resistance").level if vs.get("conductor.dc_resistance") else ""],
             ["Breaking load", "", "", _v(vs, "conductor.uts")[0] + " kN", vs.get("conductor.uts").level if vs.get("conductor.uts") else ""]]


def _ab(s, vs, g, cx, cy, sc, callouts, rows, item):
    dias = g["cores"]
    has_m = bool(item.extra.get("messenger"))
    ring = dias[:-1] if has_m else dias
    n = len(ring)
    dmax = max(ring)
    dm = dias[-1] if has_m else 0
    rc = max((dm + dmax) / 2, dmax / 2 / math.sin(math.pi / n) if n > 1 else 0)
    names = ["PHASE"] * int(item.cores or 3) + (["STREET LIGHT"] if item.extra.get("street_light") else []) + (["MESSENGER"] if has_m else [])
    for k, d in enumerate(dias):
        if has_m and k == len(dias) - 1:
            X, Y = cx, cy
        else:
            a = 2 * math.pi * k / n + math.pi / 2
            X, Y = cx + rc * sc * math.cos(a), cy + rc * sc * math.sin(a)
        nm = names[k] if k < len(names) else "CORE"
        bare = nm == "MESSENGER" and item.extra.get("messenger_type") == "BARE"
        s.circle(X, Y, d / 2 * sc, fill=COL["cond_AL"] if bare else "#2b2b2b", sw=0.15)
        if not bare:
            dc = (g["d_cond"] or d * 0.6) if nm == "PHASE" else d * 0.62
            s.circle(X, Y, dc / 2 * sc, fill=COL["cond_AL"], sw=0.1)
        if nm == "PHASE" and k == 0:
            callouts.append(("PHASE CORE", f"Al {_v(vs, 'conductor.size_sqmm')[0]} sq mm, XLPE {_v(vs, 'insulation.thickness_nom')[0]} mm", X, Y))
        elif nm == "STREET LIGHT":
            callouts.append(("STREET LIGHT CORE", f"{_v(vs, 'street_light.size_sqmm')[0]}, XLPE {_v(vs, 'street_light.thickness_nom')[0]} mm", X, Y))
        elif nm == "MESSENGER":
            callouts.append(("MESSENGER (NEUTRAL)", f"Al alloy {_v(vs, 'messenger.size_sqmm')[0]} sq mm, {_v(vs, 'messenger.thickness_nom')[0][:20]}", X, Y))
    rows += [_row(vs, "Phase conductor", "conductor.material", "", "conductor.diameter"), _row(vs, "Phase insulation", "insulation.material", "insulation.thickness_nom", "insulation.diameter")]
    if item.extra.get("street_light"):
        rows += [_row(vs, "Street light core", "street_light.size_sqmm", "street_light.thickness_nom", "street_light.diameter")]
    if item.extra.get("messenger"):
        rows += [_row(vs, "Messenger", "messenger.material", "messenger.thickness_nom", "messenger.diameter")]
    rows += [_row(vs, "Bunched cable", "", "", "overall_dia")]


def _covered(s, vs, g, cx, cy, sc, callouts, rows, item):
    od = g["od"]
    dc = g.get("d_cond") or od * 0.6
    s.circle(cx, cy, od / 2 * sc, fill="#2b2b2b", sw=0.2)
    s.circle(cx, cy, (od / 2 - (od - dc) / 4) * sc, fill="#5a5a5a", sw=0.1)
    s.circle(cx, cy, dc / 2 * sc, fill=COL["cond_AL"], sw=0.1)
    callouts += [("OUTER COVERING LAYER", _v(vs, "outer_sheath.thickness_nom")[0], *_pt(cx, cy, od / 2 * sc * 0.95, 30)),
                 ("INNER COVERING LAYER", _v(vs, "insulation.thickness_nom")[0], *_pt(cx, cy, (od / 2 - (od - dc) / 3) * sc, 10)),
                 ("CONDUCTOR", _v(vs, "conductor.no_dia_wires")[0], cx, cy)]
    rows += [_row(vs, "Conductor", "conductor.material", "conductor.no_dia_wires", "conductor.diameter"),
             _row(vs, "Inner covering", "", "insulation.thickness_nom", ""), _row(vs, "Outer covering", "", "outer_sheath.thickness_nom", "overall_dia")]
