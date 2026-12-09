"""Validation: the engine must reproduce existing costings' final price within 0.5 %.

    python analysis/validate.py <touhid_extract.json> [out.json]

Two references, both linked from the CLAUDE COSTINGS sheet:
  1. Touhid Alam's costing workbooks (TOUHID ITEMS / CLAUDE COSTING SHEETS col I) – the company's costing. The engine is fed
     the workbook's consumption, drum/km and percentages, and looks the RM rates up ITSELF in DAILY RM RATES on the
     docket's base date (firm, quote already sent → quote date = base date). Compared: ex-works/km (column E, = the ERP
     quotation RATE) and price incl. GST & freight/km (column J); and E against the ERP QTN DUMP RATE.
  2. The CLAUDE COSTINGS ITEM COSTING rows (an earlier engine-less costing): consumption from RM DETAIL, rates as costed.
"""
import json
import re
import os
import sys
from collections import defaultdict

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from cost_engine import load_inputs, price_schedule  # noqa: E402


def touhid_requests(rec, inp, use_sheet_rates=False):
    items = [i for i in rec["items"]]
    if not items or not rec.get("ac_rows"):
        return None
    docket = str(items[0]["docket"])[:9]
    base = str(items[0]["base_date"])[:10]
    dk = next((d for d in inp.snap["dockets"] if d["docket"] == docket), {})
    tender = {"docket_no": docket, "party": dk.get("party"), "price_basis": "FIRM", "quotation_no": dk.get("quotation_no") or "(sent)", "quote_date": base, "delivery": None,
              "use_precedents": False}
    rates = rec["ac_rates"]  # by column letter
    out = []
    for a in rec["ac_rows"]:
        v = a["v"]
        if not isinstance(v.get("E"), (int, float)) or not isinstance(v.get("CL"), (int, float)):
            continue
        if any(w["rm"].upper().startswith("PARTY STANDARD") for w in a["weights"]):
            continue  # older template (columns shifted, E = CM+CO+CQ+CS): not comparable
        rd = -1
        m = re.search(r"ROUND\(\(CS\d+\+CU\d+\+CW\d+\+CY\d+\),(-?\d+)\)", str(a["f"].get("E") or ""))
        if m:
            rd = int(m.group(1))
        elif str(a["f"].get("E") or "").startswith("=CS"):
            rd = None  # not rounded
        cons = [{"rm": w["rm"], "head": w.get("group"), "kg_per_km": w["kg"], "source": f"Touhid costing {rec['name']} AUTO CALC {w['col']}{a['ac_row']}"} for w in a["weights"]]
        if use_sheet_rates:
            for c, w in zip(cons, a["weights"]):
                c["rate"], c["rate_source"] = w.get("rate"), "rate in Touhid's sheet"
        f = v.get("F") if isinstance(v.get("F"), (int, float)) else 0
        base_i = str(a.get("base_date") or base)[:10]
        out.append(({"item_code": a["item_code"], "_base": base_i, "exworks_round_digits": 2 if rd is None else rd, "qty": v.get("K"), "unit": "KM", "consumption": cons, "drum_cost_per_km": v.get("CK") or 0,
                     "drum_source": "Touhid's drum/km (drum rates before 04-Nov-2026)",
                     "extra_cons_pct": v.get("CM") or 0, "mfg_pct": v.get("CO") or 0, "prof_pct": v.get("CQ") or 0, "intt_pct": v.get("CT") or 0,
                     "insp_pct": v.get("CV") or 0, "ttr_pct": v.get("CX") or 0, "gst_pct": v.get("H") if isinstance(v.get("H"), (int, float)) else 0.18,
                     "freight_per_km": f, "freight_source": "Touhid's freight/km"}, a))
    return tender, out


def pct(a, b):
    return None if not b else a / b - 1


def main():
    src = sys.argv[1]
    inp = load_inputs()
    recs = json.load(open(src, encoding="utf-8"))
    quotes = defaultdict(list)
    for q in inp.snap.get("erp_quotes", []):
        quotes[(q["quotation_no"], q["item_code"])].append(q)
    report = []
    for rec in recs:
        r = touhid_requests(rec, inp)
        if not r or not r[1]:
            continue
        tender, pairs = r
        apairs = touhid_requests(rec, inp, True)[1]
        rows, arith = [], []
        for (it, _), (ia, _) in zip(pairs, apairs):  # one call per item: a workbook may hold blocks with different base dates
            tdr = dict(tender, quote_date=it["_base"])
            rows += price_schedule(tdr, [it], inputs=inp, today="2026-12-09")
            arith += price_schedule(tdr, [ia], inputs=inp, today="2026-12-09")
        for (it, a), x, y in zip(pairs, rows, arith):
            q = quotes.get((tender["quotation_no"], it["item_code"]), [])
            report.append({"docket": tender["docket_no"], "file": rec["name"], "item": it["item_code"], "touhid_E": a["v"]["E"], "touhid_J": a["v"]["J"],
                           "engine_E": x["exworks_per_unit"], "engine_J": x["price_per_unit"], "diff_J": pct(x["price_per_unit"] or 0, a["v"]["J"]) if isinstance(a["v"]["J"], (int, float)) else None,
                           "arith_E": y["exworks_per_unit"], "arith_ok": y["exworks_per_unit"] == a["v"]["E"],
                           "erp_rate": q[-1]["rate"] if q else None, "diff_vs_erp": pct(x["exworks_per_unit"] or 0, q[-1]["rate"]) if q and q[-1]["rate"] else None,
                           "missing": x["missing"], "rate_notes": [s for s in x["assumptions"] if "row of" in s or "MKT CP" in s or "not in" in s]})
    by = defaultdict(list)
    for r in report:
        by[r["docket"]].append(r)
    ok_dockets = []
    print(f"{'docket':16} items  arith=E  |dJ|<=0.5%  max|dJ|   E vs ERP RATE (<=0.5%)")
    for d, rs in sorted(by.items()):
        n = len(rs)
        ar = sum(r["arith_ok"] for r in rs)
        within = sum(1 for r in rs if r["diff_J"] is not None and abs(r["diff_J"]) <= 0.005)
        mx = max((abs(r["diff_J"]) for r in rs if r["diff_J"] is not None), default=None)
        erp = [r for r in rs if r["diff_vs_erp"] is not None]
        erp_ok = sum(1 for r in erp if abs(r["diff_vs_erp"]) <= 0.005)
        print(f"{d:16} {n:5} {ar:8} {within:10}  {('%.3f%%' % (mx * 100)) if mx is not None else '-':>8}   {erp_ok}/{len(erp)}")
        if n and within == n:
            ok_dockets.append(d)
    tot = len(report)
    print(f"\nitems {tot}; arithmetic exact {sum(r['arith_ok'] for r in report)}; engine-rates within 0.5 % {sum(1 for r in report if r['diff_J'] is not None and abs(r['diff_J']) <= 0.005)}; "
          f"dockets fully within 0.5 %: {len(ok_dockets)}")
    if len(sys.argv) > 2:
        json.dump(report, open(sys.argv[2], "w", encoding="utf-8"), indent=1, default=str)

    # Reference 2: CLAUDE COSTINGS ITEM COSTING rows, consumption from RM DETAIL, rates as costed (arithmetic of the chain).
    n = ok = 0
    worst = []
    for it in inp.snap["docket_items"]:
        ac = it.get("as_costed") or {}
        if not it["consumption"] or ac.get("price") is None or ac.get("mfg_pct") is None:
            continue
        cons = [{"rm": c["rm"], "kg_per_km": c["kg_per_km"], "rate": c.get("rate_as_costed"), "rate_source": "RM DETAIL rate as costed", "source": c.get("source")} for c in it["consumption"] if c.get("kg_per_km") is not None]
        if any(c["rate"] is None for c in cons):
            continue
        item = {"item_code": it["item_code"], "qty": it["qty"], "unit": "KM", "consumption": cons, "drum_cost_per_km": ac.get("drum_per_km") or 0,
                **{k: ac.get(k) or 0 for k in ("extra_cons_pct", "mfg_pct", "prof_pct", "intt_pct", "insp_pct", "ttr_pct")},
                "gst_pct": ac.get("gst_pct") if ac.get("gst_pct") is not None else 0.18, "freight_per_km": ac.get("freight") or 0}
        x = price_schedule({"docket_no": it["docket"], "price_basis": "FIRM", "quotation_no": "x", "quote_date": "2026-10-28", "use_precedents": False}, [item], inputs=inp, today="2026-12-09")[0]
        n += 1
        d = pct(x["price_per_unit"] or 0, ac["price"])
        if d is not None and abs(d) <= 0.005:
            ok += 1
        else:
            worst.append((it["item_id"], it["docket"], ac["price"], x["price_per_unit"], d))
    print(f"\nCLAUDE COSTINGS ITEM COSTING rows: {n} re-costed, {ok} within 0.5 % of the sheet's price incl. GST & freight")
    for w in worst[:10]:
        print("  off:", w)


if __name__ == "__main__":
    main()
