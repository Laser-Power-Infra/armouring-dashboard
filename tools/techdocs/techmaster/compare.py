"""COMPARATIVE: our master values vs what was sent / approved earlier, the production BOM, the costing and IS minimums.

MAJOR = breaks IS or the utility spec (thickness / armour / conductor below minimum, resistance above maximum, wrong
conductor material, wrong core count / size, wrong voltage grade, screen missing, wrong armour type, drum too small for
length or weight, GTP weight or OD more than +-5 % off, GTP contradicting the costing).
MINOR = layout / wording / rounding, "Pvt. Ltd." in the company name, missing particulars in a non-standard layout.
Source files are never changed: evidence = file path + sheet!cell.
"""
from __future__ import annotations

import datetime as dt
import functools
import re

from .common import TODAY, num, sheet_ref, tab_records
from .keys import first_number
from .layouts import layout_for
from .values import TBC

PVT_RX = re.compile(r"\b(PVT\.?|PRIVATE|\(\s*P\s*\))\s*(LTD|LIMITED)?", re.I)
RECENT = TODAY - dt.timedelta(days=61)
ESSENTIAL = ["conductor.material", "conductor.dc_resistance", "insulation.thickness_nom", "outer_sheath.thickness_min", "overall_dia", "cable_weight"]


@functools.lru_cache(maxsize=1)
def touhid_items() -> dict[str, list[dict]]:
    out: dict[str, list[dict]] = {}
    for r in tab_records("claude_costings", "TOUHID ITEMS"):
        out.setdefault(str(r.get("ITEM CODE", "")).strip(), []).append(r)
    return out


def _particular(family, armoured) -> dict[str, str]:
    return {k: p for _, p, _, k in layout_for(family, armoured) if k}


def _pct(a, b):
    return (a - b) / b * 100 if b else None


def compare_item(oi, it, vs, ctx, cols, drum_vals, drum_dims, pastcsd: list[dict]) -> list[dict]:
    out: list[dict] = []
    part = _particular(it.family, it.armour not in (None, "UNARMOURED"))

    def add(particular, std_val, std_src, sent_val, sent_file, sent_ref, sent_date, diff, sev, rule, evidence=""):
        out.append({"utility": oi.utility, "item_code": it.code, "item_name": it.name, "particular": particular, "standard_value": std_val,
                    "standard_source": std_src, "sent_value": sent_val, "sent_file": sent_file, "sent_ref": sent_ref, "sent_date": sent_date,
                    "difference": diff, "severity": sev, "rule": rule, "evidence": evidence or (f"{sent_file} [{sent_ref}]" if sent_file else "")})

    # ---- which sent / approved columns: same utility, last 2 months (else the newest one), and the newest approved one ----
    same = [c for c in cols if c.get("same_util")]
    recent = [c for c in same if c["doc"]["date"] >= RECENT.isoformat()]
    chosen = recent or same[:1]
    appr = [c for c in cols if c["doc"].get("approved")][:1]
    chosen += [c for c in appr if c not in chosen]
    bom_total = ctx.bom.get("total") if ctx.bom.get("status") in ("BOM", "IS_BOM") else None
    ti = [r for r in touhid_items().get(it.code, []) if any(d.endswith(str(r.get("Docket", "")).strip()) for d in oi.dockets)] or touhid_items().get(it.code, [])
    cost_kg = first_number(ti[0].get("Total RM kg/km")) if ti else None
    cost_kg_ref = sheet_ref("claude_costings", "TOUHID ITEMS", ti[0]["_row"]) + f" (docket {ti[0].get('Docket')})" if ti else ""
    if not cost_kg:
        for c in oi.costings:
            x = first_number(str(c.get("RM kg/km total (Touhid)", "")).replace(",", ""))
            if x:
                cost_kg, cost_kg_ref = x, sheet_ref("claude_costings", "ITEM COSTING", c.get("_row")) + " 'RM kg/km total (Touhid)'"
                break

    for c in chosen:
        d = c["doc"]
        f, date = d["path"], d["date"]
        cv = c["values"]
        lvl = "approved GTP" if d.get("approved") else "GTP sent"

        def sent(k):
            v = cv.get(k)
            return (v[0], v[1]) if v else (None, None)

        # company name
        m_val, m_ref = sent("manufacturer")
        hdr = c.get("header", "")
        for txt, ref in ((m_val, m_ref), (hdr, "column header")):
            if txt and PVT_RX.search(txt) and "LASER" in txt.upper():
                add("Manufacturer's name", "Laser Power & Infra Limited", "standing rule (company name)", txt[:80], f, f"{c['sheet']}!{ref}", date,
                    "'Pvt. Ltd.' / '(P) Ltd' used", "MINOR", "company name must be 'Laser Power & Infra Limited'")
                break
        # IS limits
        for key, lim_t in ctx.is_limits.items():
            lim, ref, kind = lim_t[:3]
            lo_band = lim_t[3] if len(lim_t) > 3 and lim_t[3] else None
            raw, cref = sent(key)
            if raw is None:
                continue
            n = first_number(raw)
            if key == "armour.armour_dims" and raw:
                nums = [float(x) for x in re.findall(r"\d+(?:\.\d+)?", raw)]
                if it.armour == "STRIP" and len(nums) >= 2:
                    n = min(nums[:2])
                elif nums:
                    n = nums[0]
            if n is None or re.search(r"\d\s*C\s*[X×*]|\bX\s*\d+\s*(SQ|MM)", raw, re.I):
                continue
            bad = (n < lim - 1e-9) if kind == "min" else (n > lim * 1.0001)
            ours = vs.get(key)
            if bad:
                # table value chosen by a calculated (fictitious) diameter: one band lower is MINOR (depends on the calculation)
                band = (lo_band is not None and kind == "min" and n >= lo_band - 1e-9) or "\\EXPORT\\" in f.upper()
                add(part.get(key, key), ours.value if ours else f"{lim:g}", f"{ours.level}: {ours.source[:160]}" if ours else ref, raw[:60], f, f"{c['sheet']}!{cref}", date,
                    f"{n:g} vs IS {'min' if kind == 'min' else 'max'} {lim:g}", "MINOR" if band else "MAJOR",
                    (f"export document - the buyer's standard may govern, not {ref}; check" if "\\EXPORT\\" in f.upper() else
                     f"one diameter band below {ref} - IS value depends on the calculated diameter under the layer; check" if band
                     else f"{'below minimum' if kind == 'min' else 'above maximum'} of {ref}"))
        # material / armour type / voltage
        raw, cref = sent("conductor.material")
        if raw and it.material in ("AL", "CU"):
            s_al = bool(re.search(r"alu|\bal\b|aac|aaac", raw, re.I))
            s_cu = bool(re.search(r"copper|\bcu\b", raw, re.I))
            if (it.material == "AL" and s_cu and not s_al) or (it.material == "CU" and s_al and not s_cu):
                add("Conductor material", "Aluminium" if it.material == "AL" else "Copper", f"ERP item name '{it.name}'", raw[:60], f, f"{c['sheet']}!{cref}", date,
                    "material differs", "MAJOR", "wrong conductor material vs offered ERP item")
        raw, cref = sent("armour.type") if sent("armour.type")[0] else sent("armour.material")
        if raw and it.armour in ("WIRE", "STRIP"):
            s_w = bool(re.search(r"wire", raw, re.I))
            s_s = bool(re.search(r"strip|flat|tape", raw, re.I))
            if (it.armour == "WIRE" and s_s and not s_w) or (it.armour == "STRIP" and s_w and not s_s):
                add("Armour type", it.armour.title(), f"ERP item name '{it.name}'", raw[:60], f, f"{c['sheet']}!{cref}", date, "armour type differs", "MAJOR",
                    "wrong armour type vs offered ERP item (IS 7098-1 / 1554-1 cl 13)")
        if it.family == "HT_POWER_XLPE":
            raw, cref = sent("voltage_grade")
            ours = vs.get("voltage_grade")
            if raw and ours and it.voltage_kv:
                m_u = re.search(r"\d+(?:\.\d+)?\s*/\s*(\d+(?:\.\d+)?)", raw)
                kvs = [float(m_u.group(1))] if m_u else [float(x) for x in re.findall(r"\d+(?:\.\d+)?", raw.split("(")[0])]
                if kvs and abs(max(kvs) - it.voltage_kv) > 0.5:
                    add("Voltage grade", ours.value, ours.source[:160], raw[:40], f, f"{c['sheet']}!{cref}", date, "voltage differs", "MAJOR", "wrong voltage grade (IS 7098-2 cl 3)")
            if not any(k.startswith("metallic_screen") for k in cv) and not any(re.search(r"copper|metallic|cu\s*tape|cws", str(v[0]), re.I) for v in cv.values()):
                add("Metallic screen", vs.get("metallic_screen.material").value if vs.get("metallic_screen.material") else "required",
                    "IS 7098-2 cl 13.4 (metallic screen required)", "(not stated)", f, c["sheet"], date, "metallic screen material not found in the GTP", "MINOR",
                    "metallic screen particulars not recognised in the sent GTP (IS 7098-2 cl 13 requires a metallic screen) - check the document")
        # weight vs BOM / costing
        raw, cref = sent("cable_weight")
        n = first_number(raw) if raw else None
        if n and bom_total:
            p = _pct(n, bom_total)
            if abs(p) > 50:
                add("Approx. weight of cable", f"{bom_total:.1f}", ctx.bom["ref"], raw[:30], f, f"{c['sheet']}!{cref}", date, f"{p:+.1f} %", "MINOR",
                    "weight row differs > 50 % from the BOM - probably a component weight or another item's column; check")
            elif abs(p) > 5:
                add("Approx. weight of cable", f"{bom_total:.1f}", ctx.bom["ref"], raw[:30], f, f"{c['sheet']}!{cref}", date, f"{p:+.1f} %", "MAJOR",
                    "GTP weight more than +-5 % off the production BOM")
        if n and cost_kg and abs(_pct(n, cost_kg)) <= 50:
            p = _pct(n, cost_kg)
            if abs(p) > 5:
                add("Approx. weight of cable vs costing", f"{cost_kg:g}", cost_kg_ref, raw[:30], f, f"{c['sheet']}!{cref}", date, f"{p:+.1f} %", "MAJOR",
                    "GTP contradicts the costing (RM kg/km, +-5 %)")
        # OD vs our calculated
        raw, cref = sent("overall_dia")
        n = first_number(raw) if raw else None
        ours = vs.get("overall_dia")
        calc = next((a for a in vs.alts.get("overall_dia", []) if a.level == "CALC"), None)
        if n and calc and calc.num:
            p = _pct(n, calc.num)
            if abs(p) > 5:
                add("Approx overall diameter", f"{calc.num:.1f}", "CALC: " + calc.source[:160], raw[:30], f, f"{c['sheet']}!{cref}", date, f"{p:+.1f} %",
                    "MINOR", "OD more than +-5 % off the calculated design (IEC 60502-1 Annex A + costing allowances; no production OD on file) - verify")
        # drum vs costing
        raw, cref = sent("drum_length")
        n = first_number(raw.replace(",", "")) if raw else None
        cl = next((v.num for v in drum_vals if v.key == "drum.length" and v.num), None)
        if n and cl and abs(n - cl) / cl > 0.051:
            add("Packing length", f"{cl:g}", next(v.source for v in drum_vals if v.key == "drum.length")[:160], raw[:30], f, f"{c['sheet']}!{cref}", date,
                f"{n:g} vs {cl:g} m", "MAJOR", "GTP packing length contradicts the costing drum length")
        raw, cref = sent("drum_type")
        dt_ = next((v.value for v in drum_vals if v.key == "drum.type"), "")
        if raw and dt_:
            if ("steel" in raw.lower()) != ("Steel" in dt_):
                add("Type of drum", dt_, "costing drum", raw[:40], f, f"{c['sheet']}!{cref}", date, "drum type differs", "MAJOR", "GTP drum type contradicts the costing")
        # other numeric values: rounding / higher than our standard -> MINOR (only where ours is IS / BOM / spec based)
        for key in ("insulation.thickness_nom", "inner_sheath.thickness_min", "outer_sheath.thickness_min", "armour.armour_dims", "conductor.no_wires"):
            raw, cref = sent(key)
            ours = vs.get(key)
            if not raw or not ours or ours.tbc or ours.num is None or key in ctx.is_limits and _is_bad(raw, ctx.is_limits[key], it, key):
                continue
            n = first_number(raw)
            if n is not None and abs(n - ours.num) > 1e-6 and abs(n - ours.num) / max(ours.num, 1e-6) > 0.02:
                add(part.get(key, key), ours.value, f"{ours.level}: {ours.source[:140]}", raw[:40], f, f"{c['sheet']}!{cref}", date, f"{n:g} vs {ours.num:g}", "MINOR",
                    "differs from the master value but within IS")
        # missing particulars
        miss = [part.get(k, k) for k in ESSENTIAL if k in part and k not in cv and not (vs.get(k) and vs.get(k).tbc)]
        if miss:
            add("Missing particulars", "present in our format", "LPI GTP format (_work/format/gtp_layouts.json)", "(not stated)", f, c["sheet"], date,
                "; ".join(miss), "MINOR", "GTP sent in a non-standard layout / with missing particulars")
    # ---- our master vs costing / drum checks (no sent document needed) ----
    if bom_total and cost_kg:
        p = _pct(bom_total, cost_kg)
        if abs(p) > 5:
            add("Weight: production BOM vs costing", f"{bom_total:.1f}", ctx.bom["ref"], f"{cost_kg:g}", "", cost_kg_ref, "", f"{p:+.1f} %", "MINOR",
                "costing RM kg/km differs from the BOM by more than 5 % (costing includes scrap / extra consumption) - check", cost_kg_ref)
    cap = drum_dims.get("capacity")
    ln = next((v.num for v in drum_vals if v.key == "drum.length" and v.num), None)
    code = next((v.value for v in drum_vals if v.key == "drum.code"), "")
    if cap is not None and ln and cap < ln:
        add("Drum capacity", f"{ln:g} m packing length", "costing drum length", f"{code}: ~{cap:,.0f} m", "", "", "", f"short by ~{ln - cap:,.0f} m",
            "MINOR", "drum capacity below the length with the IS 10418 cl 0.4 clearance (indicative plain-layer winding; nesting not counted) - check", next(v.source for v in drum_vals if v.key == "drum.capacity"))
    if drum_dims.get("min_barrel") and drum_dims.get("barrel_dia") and drum_dims["barrel_dia"] < drum_dims["min_barrel"] - 1:
        mb = next(v for v in drum_vals if v.key == "drum.min_barrel")
        add("Drum barrel diameter", f">= {drum_dims['min_barrel']:.0f} mm", mb.source[:160], f"{code}: {drum_dims['barrel_dia']:.0f} mm", "", "", "",
            "barrel below recommended minimum", "MAJOR" if drum_dims["barrel_dia"] < 0.8 * drum_dims["min_barrel"] else "MINOR",
            "drum too small: barrel more than 20 % below the IS 10418 Appendix A recommended minimum" if drum_dims["barrel_dia"] < 0.8 * drum_dims["min_barrel"]
            else "barrel below the IS 10418 Appendix A recommended minimum (guidance, cl 0.4) - check")
    if drum_dims.get("clearance") is not None and drum_dims.get("od") and drum_dims["clearance"] < min(75, drum_dims["od"]):
        neg = drum_dims["clearance"] < 0
        add("Drum flange clearance", f">= {min(75, drum_dims['od']):.0f} mm", "IS 10418 foreword 0.4", f"{code}: {drum_dims['clearance']:.0f} mm", "", "", "",
            "wound cable exceeds the flange" if neg else "clearance below 75 mm / cable dia", "MAJOR" if neg else "MINOR",
            "drum too small for length (IS 10418 cl 0.4 clearance)")
    if drum_dims.get("conflict_with_drawings"):
        add("Drum dimensions", next((v.value for v in drum_vals if v.key == "drum.size_label"), ""), "DRUM MASTER", str(drum_dims["conflict_with_drawings"]),
            "our past drum drawings", code, "", "DRUM MASTER size differs from our drum drawing(s)", "MINOR", "drum master / drawing inconsistency - check")
    # past CSDs for the code with "(P) LTD" title blocks
    for d in pastcsd[:1]:
        if d.get("pvt"):
            add("CSD title block company name", "Laser Power & Infra Limited", "standing rule (company name)", d["pvt"], d["path"], "title block", d["date"],
                "'(P) Ltd' in title block", "MINOR", "company name must be 'Laser Power & Infra Limited'")
    # values from past GTPs that we rejected as below IS
    return out


def _is_bad(raw, lim, it, key) -> bool:
    n = first_number(raw)
    if n is None:
        return False
    v, _, kind = lim[:3]
    return n < v - 1e-9 if kind == "min" else n > v * 1.0001
