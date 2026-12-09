"""DEV ONLY (needs openpyxl): COSTING COMPARATIVE – engine vs as costed vs ERP quoted rate, for items quoted since 10-Oct-2026.

    python analysis/comparative.py <touhid_extract.json> "<out.xlsx>"

Sources (all read-only): Touhid Alam's costing workbooks (Sheet1 + AUTO CALCULATION SHEET), the CLAUDE COSTINGS ITEM COSTING
rows, the ERP QTN DUMP (RATE = ex-works per km) and the engine's inputs snapshot. MAJOR = against standard practice
(LASER costing project instructions 11-Nov-2026 §4, Puja's rules 23-Nov-2026); CHECK = needs a look, not provably wrong.
"""
import datetime as dt
import json
import os
import re
import sys
from collections import defaultdict

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import cost_engine as ce  # noqa: E402

SINCE = "2026-10-10"
COMPANY = ce.COMPANY
RED = PatternFill("solid", fgColor="F8D7DA")
AMBER = PatternFill("solid", fgColor="FFF3CD")


def nearest_bom(inp, code, kg):
    c = inp.ncb_by_item.get(str(code).upper(), [])
    c = [b for b in c if b.get("total")]
    if not c or not kg:
        return None, None
    b = min(c, key=lambda b: abs(b["total"] / kg - 1))
    return b, kg / b["total"] - 1


def drum_std(inp, code, length_m, rate_day):
    d = inp.drum.get(str(code or "").upper())
    if not d or not length_m:
        return None, "drum not in DRUM MASTER" if code else "no drum code"
    if rate_day >= "2026-11-04" and not d.get("bom_cost_blank") and d.get("bom_cost_per_drum") is not None:
        return d["bom_cost_per_drum"] / (length_m / 1000), "DRUM MASTER N (BOM, w.e.f. 04-Nov-2026)"
    if d.get("old_cost_per_drum") is None:
        return None, "no old rate"
    return d["old_cost_per_drum"] / (length_m / 1000), "DRUM MASTER D (old costing rate; N applies from 04-Nov-2026)" if rate_day < "2026-11-04" else "DRUM MASTER D (N blank)"


def engine_exw(inp, lines, rate_day, drum_km, pcts, rd=-1, freight=0.0):
    item = {"item_code": "X", "qty": 1, "unit": "KM", "consumption": lines, "drum_cost_per_km": drum_km or 0, "freight_per_km": freight,
            "exworks_round_digits": rd, **pcts}
    r = ce.price_schedule({"price_basis": "FIRM", "quotation_no": "Q", "quote_date": rate_day, "delivery": None, "use_precedents": False}, [item], inputs=inp, today=rate_day)[0]
    cells = {h.get("sheet_cell"): h.get("amount") for h in r["heads"]}
    return r, cells


def main():
    src, out = sys.argv[1], sys.argv[2]
    inp = ce.load_inputs()
    recs = json.load(open(src, encoding="utf-8"))
    quotes = defaultdict(list)
    for q in inp.snap.get("erp_quotes", []):
        quotes[(q["quotation_no"], q["item_code"])].append(q)
    dockets = {d["docket"]: d for d in inp.snap["dockets"]}

    rows = []
    for rec in recs:
        if not rec.get("ac_rows") or not rec["items"]:
            continue
        docket = str(rec["items"][0]["docket"])[:9]
        dk = dockets.get(docket, {})
        qno = dk.get("quotation_no")
        s1 = {i["row"]: i for i in rec["items"]}
        for a in rec["ac_rows"]:
            v, f = a["v"], a["f"]
            if not isinstance(v.get("E"), (int, float)) or not isinstance(v.get("CL"), (int, float)):
                continue
            if any(w["rm"].upper().startswith("PARTY STANDARD") for w in a["weights"]):
                continue
            it = s1.get(a.get("sheet1_row")) or {}
            qs = quotes.get((qno, a["item_code"]), []) if qno else []
            q = min(qs, key=lambda x: abs((x["qty"] or 0) - (v.get("K") or 0))) if qs else None
            base = str(a.get("base_date") or it.get("base_date") or "")[:10]
            qdate = q["quote_date"] if q else None
            if (qdate or base) < SINCE:
                continue
            major, check = [], []
            kg = sum(w["kg"] for w in a["weights"])
            # consumption vs the matching non-chain BOM
            bom, dkg = nearest_bom(inp, a["item_code"], kg)
            if bom is None:
                check.append("no non-chain BOM for the item code (new item: MRP/IS or IS calculation) – consumption source not shown in the costing")
            elif abs(dkg) > 0.03:
                major.append(f"consumption {kg:,.0f} kg/km is {dkg:+.1%} off the nearest non-chain BOM {bom['bom_code']} ({bom['total']:,.0f})")
            # RM rates: costed (sheet) vs DAILY RM RATES on the costed date and on the quote date
            rate_day = qdate or base
            costed_rm = v["CL"] - (v.get("CK") or 0)
            typed = []
            for w in a["weights"]:
                std, rdd = inp.rm.on(w["rm"], dt.date.fromisoformat(base), carry_forward=False) if base else (None, None)
                if std is not None and w.get("rate") is not None and abs(std - w["rate"]) > 0.01:
                    typed.append(f"{w['rm']} {w['rate']:g} vs DAILY RM RATES {std:g} ({rdd})")
                if std is None and w.get("rate"):
                    check.append(f"{w['rm']}: not in DAILY RM RATES (proposed RM / typed rate {w['rate']:g})")
            if typed:
                major.append("RM rate not from DAILY RM RATES of the costing date: " + "; ".join(typed[:4]))
            if qdate and base and qdate != base:
                major.append(f"RM rate date: costed at {base} rates, quoted {qdate} – firm offer must use the quote-date rates (correct only if the docket is VARIABLE with base date {base})")
            # drum
            dstd, dbasis = drum_std(inp, it.get("drum_code"), ce._num(it.get("party_len")), rate_day or "2026-10-10")
            ck = v.get("CK") or 0
            if not ck:
                d = inp.drum.get(str(it.get("drum_code") or "").upper())
                if not (d and d.get("bom_cost_per_drum") == 0):
                    major.append("drum cost missing (0) in the costing")
            elif dstd is not None and abs(ck / dstd - 1) > 0.02:
                check.append(f"drum/km {ck:,.0f} vs {dstd:,.0f} by {dbasis} (drum {it.get('drum_code')}, {it.get('party_len')} m)")
            # freight
            ftxt = str(f.get("F") or "")
            if re.search(r"E\d+\*", ftxt):
                major.append(f"freight as a % of ex-works ({ftxt}) – not from freight history / full truck")
            elif not v.get("F"):
                check.append("no freight in the costing – correct only if the enquiry has no delivery location (ex-works)")
            elif re.match(r"^-?\d", ftxt) or isinstance(f.get("F"), (int, float)):
                check.append(f"freight {v['F']:,.0f}/km typed – no route/vehicle/drums-per-truck working shown")
            # interest
            if not v.get("CT"):
                check.append("interest 0 % – correct only for advance payment (no terms: < Rs 50 lakh advance, else 60 days LC = 2 %)")
            # inspection / GST / TTR
            if not v.get("CV"):
                major.append("inspection omitted (insp % = 0)")
            if not v.get("H"):
                major.append("GST omitted")
            # engine re-cost at the standard date with the costed consumption and percentages
            pcts = {"extra_cons_pct": v.get("CM") or 0, "mfg_pct": v.get("CO") or 0, "prof_pct": v.get("CQ") or 0, "intt_pct": v.get("CT") or 0,
                    "insp_pct": v.get("CV") or 0, "ttr_pct": v.get("CX") or 0, "gst_pct": v.get("H") or 0.18}
            lines = [{"rm": w["rm"], "kg_per_km": w["kg"], "source": "as costed"} for w in a["weights"]]
            r, cells = engine_exw(inp, lines, rate_day, dstd if dstd is not None else ck, pcts)
            eng_rm = r["rm_cost_per_km"]
            rate = q["rate"] if q else None
            variable_like = bool(qdate and base and qdate != base)
            if variable_like:  # basis not in the sheet: test the floor at the base-date rates (as if VARIABLE), report the firm view as CHECK
                rb, _ = engine_exw(inp, lines, base, dstd if dstd is not None else ck, pcts)
                floor_rm = rb["rm_cost_per_km"]
                if rate is not None and eng_rm is not None and rate < eng_rm + (dstd or ck):
                    check.append(f"if FIRM: quoted rate {rate:,.0f} is below the RM + drum cost {eng_rm + (dstd or ck):,.0f} at the quote-date rates")
            else:
                floor_rm = eng_rm
            if rate is not None and floor_rm is not None and rate < floor_rm + (dstd or ck):
                major.append(f"quoted rate {rate:,.0f} below the RM + drum cost {floor_rm + (dstd or ck):,.0f} at the {'base' if variable_like else 'quote'}-date rates")
            if rate is not None and rate < v["CL"]:
                major.append(f"quoted rate {rate:,.0f} below the costed RM + drum {v['CL']:,.0f}")
            elif rate is not None and rate < v["CS"] * 0.98:
                check.append(f"quoted rate {rate:,.0f} below the costed 1st ex-works {v['CS']:,.0f} (break-even definition to confirm)")
            if rate is not None and abs(rate / v["E"] - 1) > 0.005:
                check.append(f"quoted rate {rate:,.0f} differs from the costed ex-works {v['E']:,.0f} ({rate / v['E'] - 1:+.1%}) – revised after costing?")
            if r["missing"]:
                check.append("engine could not re-cost: " + "; ".join(r["missing"][:3]))
            rows.append({
                "Docket": docket, "Party": dk.get("party"), "Quotation": qno, "Quote date (ERP)": qdate, "Costing base date": base, "Item code": a["item_code"],
                "Item": it.get("item_name"), "Qty km": v.get("K"), "Source": f"Touhid: {rec.get('name')}",
                "kg/km costed": round(kg, 1), "Non-chain BOM": bom["bom_code"] if bom else None, "BOM kg/km": bom["total"] if bom else None, "Δ kg vs BOM": dkg,
                "RM cost costed": round(costed_rm, 0), "RM cost engine (quote-date rates)": eng_rm, "Rate date engine": rate_day,
                "Drum/km costed": ck, "Drum/km standard": round(dstd, 0) if dstd is not None else None, "Drum basis": dbasis,
                "MFG % costed": v.get("CO"), "PROF % costed": v.get("CQ"), "1st EXW costed": round(v["CS"], 0), "1st EXW engine": cells.get("CS"),
                "Intt % costed": v.get("CT"), "Insp % costed": v.get("CV"), "TTR % costed": v.get("CX"),
                "EXW/km costed": v["E"], "EXW/km engine": r["exworks_per_unit"], "Quoted RATE (ERP)": rate,
                "Δ quoted vs costed": (rate / v["E"] - 1) if rate else None, "Δ engine vs costed": (r["exworks_per_unit"] / v["E"] - 1) if r["exworks_per_unit"] else None,
                "Freight/km costed": v.get("F"), "Freight method": ftxt or None, "GST % costed": v.get("H"),
                "MAJOR": " | ".join(major), "CHECK": " | ".join(check),
            })

    # CLAUDE COSTINGS ITEM COSTING rows quoted since SINCE
    crow = []
    for it in inp.snap["docket_items"]:
        ac = it.get("as_costed") or {}
        dk = dockets.get(it["docket"], {})
        qno = dk.get("quotation_no")
        qs = quotes.get((qno, it["item_code"]), []) if qno else []
        q = qs[0] if qs else None
        if not q or q["quote_date"] < SINCE or ac.get("price") is None:
            continue
        major, check = [], []
        kg = sum(c["kg_per_km"] or 0 for c in it["consumption"])
        bom, dkg = nearest_bom(inp, it["item_code"], kg)
        if bom is not None and abs(dkg) > 0.03:
            major.append(f"consumption {kg:,.0f} kg/km is {dkg:+.1%} off the nearest non-chain BOM {bom['bom_code']} ({bom['total']:,.0f})")
        if any(not (c.get("source") or c.get("formula")) for c in it["consumption"]):
            major.append("consumption line without a source")
        if not ac.get("drum_per_km"):
            major.append("drum cost missing (0)")
        if not ac.get("insp_pct"):
            major.append("inspection omitted")
        if not ac.get("gst_pct"):
            major.append("GST omitted")
        lines = [{"rm": c["rm"], "kg_per_km": c["kg_per_km"], "source": c.get("source")} for c in it["consumption"] if c.get("kg_per_km") is not None]
        rates_costed = {c["rm"]: c.get("rate_as_costed") for c in it["consumption"]}
        diffs = []
        for c in lines:
            std, rdd = inp.rm.on(c["rm"], dt.date.fromisoformat(q["quote_date"]), carry_forward=False)
            rc = rates_costed.get(c["rm"])
            if std is not None and rc is not None and abs(std - rc) > 0.01:
                diffs.append(f"{c['rm']} {rc:g} vs {std:g}")
        if diffs:
            major.append(f"RM rates differ from DAILY RM RATES of the quote date {q['quote_date']} (firm): " + "; ".join(diffs[:4]))
        pcts = {k: ac.get(k) or 0 for k in ("extra_cons_pct", "mfg_pct", "prof_pct", "intt_pct", "insp_pct", "ttr_pct")}
        pcts["gst_pct"] = ac.get("gst_pct") or 0.18
        r, cells = engine_exw(inp, lines, q["quote_date"], ac.get("drum_per_km") or 0, pcts)
        rate = q["rate"]
        if rate is not None and r["rm_cost_per_km"] is not None and rate < r["rm_cost_per_km"] + (ac.get("drum_per_km") or 0):
            major.append(f"quoted rate {rate:,.0f} below RM + drum {r['rm_cost_per_km'] + (ac.get('drum_per_km') or 0):,.0f}")
        if ac.get("exw") and rate and abs(rate / ac["exw"] - 1) > 0.005:
            check.append(f"quoted rate differs from this costing by {rate / ac['exw'] - 1:+.1%}")
        crow.append({"Item ID": it["item_id"], "Docket": it["docket"], "Party": dk.get("party"), "Quotation": qno, "Quote date (ERP)": q["quote_date"],
                     "Item code": it["item_code"], "Item": it["item_name"], "Qty km": it["qty"], "kg/km costed": round(kg, 1),
                     "Non-chain BOM": bom["bom_code"] if bom else None, "Δ kg vs BOM": dkg, "RM cost costed": ac.get("rm_cost"), "RM cost engine (quote date)": r["rm_cost_per_km"],
                     "Drum/km": ac.get("drum_per_km"), "MFG %": ac.get("mfg_pct"), "Insp %": ac.get("insp_pct"), "Intt %": ac.get("intt_pct"),
                     "EXW/km costed": ac.get("exw"), "EXW/km engine (quote-date rates)": r["exworks_per_unit"], "Touhid EXW/km": ac.get("touhid_exw"),
                     "Quoted RATE (ERP)": rate, "MAJOR": " | ".join(major), "CHECK": " | ".join(check)})

    # RM floor: every ERP quote line since SINCE whose item has exactly one non-chain BOM
    floor = []
    for q in inp.snap.get("erp_quotes", []):
        if q["quote_date"] < SINCE or not q.get("rate"):
            continue
        boms = inp.ncb_by_item.get(str(q["item_code"]).upper(), [])
        if len(boms) != 1:
            continue
        b = boms[0]
        d = dt.date.fromisoformat(q["quote_date"])
        tot, miss = 0.0, []
        for ln in b["lines"]:
            rt, _ = inp.mkt.on(ln["erp_rm"], d, carry_forward=True)
            if rt is None:
                miss.append(ln["erp_rm"])
            else:
                tot += rt * ln["kg_per_km"]
        if miss:
            continue
        floor.append({"Quotation": q["quotation_no"], "Quote date": q["quote_date"], "Client": q["client"], "Item code": q["item_code"], "Item": q["item_name"],
                      "Qty km": q["qty"], "Quoted RATE": q["rate"], "Non-chain BOM": b["bom_code"], "BOM kg/km": b["total"],
                      "RM cost at DAILY MKT CP (excl. drum)": round(tot, 0), "Rate ÷ RM cost": q["rate"] / tot if tot else None,
                      "MAJOR": "quoted rate below the RM cost of the non-chain BOM" if tot and q["rate"] < tot else ""})

    write(out, rows, crow, floor, inp)
    nm = sum(1 for r in rows if r["MAJOR"])
    print(f"Touhid items since {SINCE}: {len(rows)} ({nm} with MAJOR); Claude rows: {len(crow)} ({sum(1 for r in crow if r['MAJOR'])} MAJOR); "
          f"RM floor lines: {len(floor)} ({sum(1 for r in floor if r['MAJOR'])} below RM cost)")
    if len(sys.argv) > 3:  # optional JSON copy for analysis (not next to the workbook)
        json.dump({"touhid": rows, "claude": crow, "floor": floor}, open(sys.argv[3], "w", encoding="utf-8"), indent=1, default=str)


def sheet(wb, title, rows, widths=None):
    ws = wb.create_sheet(title)
    ws.append([f"{COMPANY} – {title}"])
    ws["A1"].font = Font(bold=True, size=12)
    ws.append([ce.STATUS + " · read-only analysis · engine " + ce.ENGINE_VERSION])
    if not rows:
        ws.append(["(no rows)"])
        return ws
    head = list(rows[0])
    ws.append(head)
    for c in ws[3]:
        c.font = Font(bold=True)
        c.alignment = Alignment(wrap_text=True, vertical="top")
    for r in rows:
        ws.append([r.get(h) for h in head])
        row = ws.max_row
        if r.get("MAJOR"):
            for c in ws[row]:
                c.fill = RED
        elif r.get("CHECK"):
            for c in ws[row]:
                c.fill = AMBER
    for i, h in enumerate(head, 1):
        ws.column_dimensions[get_column_letter(i)].width = 60 if h in ("MAJOR", "CHECK") else max(10, min(28, len(h) + 2))
        if h.startswith("Δ") or h.startswith("Rate ÷"):
            for c in ws[get_column_letter(i)][3:]:
                c.number_format = "0.0%"
        if "%" in h and not h.startswith("Δ"):
            for c in ws[get_column_letter(i)][3:]:
                c.number_format = "0.0%"
    ws.freeze_panes = "D4"
    ws.auto_filter.ref = f"A3:{get_column_letter(len(head))}{ws.max_row}"
    return ws


def write(out, rows, crow, floor, inp):
    wb = Workbook()
    ws = wb.active
    ws.title = "README"
    src = inp.sources
    lines = [
        [f"{COMPANY} – Costing comparative: engine vs as costed vs ERP quoted rate"],
        [ce.STATUS],
        [f"Built {dt.datetime.now():%d-%b-%Y %H:%M} from inputs snapshot {inp.built_at}; items quoted on/after {SINCE}. Read-only: no sheet, ERP or Drive file was changed."],
        [],
        ["Sheets"],
        ["Touhid items", "Every item of Touhid's costing workbooks (linked from CLAUDE COSTINGS) whose ERP quote date (else costing base date) is on/after 10-Oct-2026: per head as costed, engine re-cost, ERP quoted RATE."],
        ["Claude rows", "CLAUDE COSTINGS ITEM COSTING rows whose quotation (QTN DUMP) is on/after 10-Oct-2026."],
        ["RM floor", "Every ERP quotation line on/after 10-Oct-2026 whose item code has exactly one non-chain BOM: quoted RATE vs the BOM's RM cost at DAILY MKT CP (drum not included)."],
        [],
        ["MAJOR (red) = against standard practice", "RM rate date / rate not from DAILY RM RATES; consumption > ±3 % off the non-chain BOM or without source; drum missing; freight not from freight history (e.g. % of ex-works); quote below RM (+drum) cost; inspection or GST omitted."],
        ["CHECK (amber)", "Needs a look but not provably wrong from the sheets: interest without known credit terms, drum differs from DRUM MASTER, freight typed, quote differs from the costing, no non-chain BOM, TTR 0."],
        ["Not checkable", "Credit terms, delivery location, firm/variable basis and PV factors are not in the costing workbooks; PV factors must come from the MD Work circulars (S:) only."],
        [],
        ["Source", "Tab", "Rows", "Data up to / read at"],
    ]
    for k, v in src.items():
        if isinstance(v, dict) and "tab" in v:
            lines.append([v.get("sheet"), v.get("tab"), v.get("rows"), v.get("last_date") or v.get("last_month") or v.get("read_at")])
    for l in lines:
        ws.append(l)
    ws["A1"].font = Font(bold=True, size=13)
    ws.column_dimensions["A"].width = 38
    ws.column_dimensions["B"].width = 120
    sheet(wb, "Touhid items", rows)
    sheet(wb, "Claude rows", crow)
    sheet(wb, "RM floor", floor)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    wb.save(out)
    print("written", out)


if __name__ == "__main__":
    main()
