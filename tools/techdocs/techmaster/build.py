"""Build the TECH MASTER: per utility (newest quotation first) -> per offered item: GTP (.xlsx + .docx), CSD (.svg + .pdf),
drum drawing (.svg + .pdf), sources csv; comparison_<utility>.csv; COMPARATIVE_REPORT.xlsx; tech_master.csv / .sqlite.

    python -m techmaster.build [--utility KEY[,KEY]] [--limit N] [--no-pdf]

Reads only the local caches under OUT_ROOT/_work (made by fetch_inputs.ts and pastdocs/parse_all) and the file server
(read-only, for past GTP / CSD files). Writes only under OUT_ROOT. Nothing is marked approved.
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import functools
import json
import re
import sys
import time
import traceback
from pathlib import Path

from . import compare, csd, dd, design, gtp_docx, gtp_xlsx, index_db
from . import drum as drm
from .common import COMPANY, OUT_ROOT, STATUS, TODAY, safe_name, server_path
from .itemparse import FAMILY_LABEL, parse
from .keys import canonical, label_of, section_of
from .layouts import layout_for
from .match import docs_for_code, docs_for_utility, past_gtp_columns
from .offered import offered_items, utilities_in_order
from .values import LEVEL_ORDER, LEVELS, TBC

UTIL_FORMAT_RX = re.compile(r"required by|offered by|to be furnished|bidder|specified\s*/?\s*guaranteed|schedule\s*-?\s*[\"']?[a-z]\b|technical data sheet|appendix|purchaser", re.I)


# ---------------------------------------------------------------------------------------------------------
def gtp_title(it) -> tuple[str, str]:
    fam = it.family
    if fam in ("ACSR", "AAAC", "AAC", "AL59", "HTLS"):
        return f"GUARANTEED TECHNICAL PARTICULARS OF {fam} CONDUCTOR", it.name
    if fam == "COVERED_CONDUCTOR":
        return "GUARANTEED TECHNICAL PARTICULARS FOR COVERED CONDUCTOR", it.name
    if fam in ("LT_AB_CABLE", "HT_AB_CABLE"):
        return f"GUARANTEED TECHNICAL PARTICULARS FOR {'LT' if fam == 'LT_AB_CABLE' else 'HT'} AERIAL BUNCHED CABLE", it.name
    if fam == "HT_POWER_XLPE":
        return f"GUARANTEED TECHNICAL PARTICULARS FOR HT POWER CABLE {it.voltage_kv:g}KV" if it.voltage_kv else "GUARANTEED TECHNICAL PARTICULARS FOR HT POWER CABLE", it.name
    if fam == "CONTROL_CABLE":
        return "GUARANTEED TECHNICAL PARTICULARS FOR CONTROL CABLE 1.1KV", it.name
    if fam in ("LT_POWER_XLPE", "LT_POWER_PVC"):
        return "GUARANTEED TECHNICAL PARTICULARS FOR LT POWER CABLE 1.1KV", it.name
    return f"GUARANTEED TECHNICAL PARTICULARS FOR {FAMILY_LABEL.get(fam, 'CABLE').split('(')[0].strip().upper()}", it.name


_UFMT_CACHE: dict[tuple, list] = {}


def utility_extras(cols, our_keys: set[str]) -> tuple[list[dict], str]:
    """Particulars of a utility-prescribed GTP format (newest same-utility xlsx column of this item) that our layout
    does not have: [(label, value sent, cell)] and the file. Our layout is kept; these go at the end with a note."""
    for c in cols:
        if not c.get("same_util") or not c["doc"]["path"].lower().endswith(".xlsx"):
            continue
        key = (c["doc"]["path"], c["sheet"], c["col"])
        if key not in _UFMT_CACHE:
            _UFMT_CACHE[key] = _read_extras(c)
        ex = _UFMT_CACHE[key]
        if ex is None:
            continue
        rows = [e for e in ex if e["key"] not in our_keys]
        return rows[:40], c["doc"]["path"]
    return [], ""


def _read_extras(c):
    import openpyxl
    try:
        wb = openpyxl.load_workbook(server_path(c["doc"]["path"]), data_only=True, read_only=True)
        ws = wb[c["sheet"]]
        grid = [[("" if x.value is None else str(x.value)).strip() for x in row] for row in ws.iter_rows(max_row=300, max_col=30)]
        refs = [[getattr(x, "coordinate", "") for x in row] for row in ws.iter_rows(max_row=300, max_col=30)]
        wb.close()
    except Exception:
        return None
    head = " ".join(" ".join(r) for r in grid[:12])
    if not UTIL_FORMAT_RX.search(head):
        return None
    vc = c["col"]
    best, bn = 0, -1
    for col in range(min(vc, 6)):   # label column = most recognised particulars (as in pastgtp)
        n = sum(1 for r in grid if col < len(r) and r[col] and (label_of(r[col], None) or section_of(r[col])))
        if n > bn:
            best, bn = col, n
    out, section, head = [], None, ""
    for r, rf in zip(grid, refs):
        lab = r[best] if best < len(r) else ""
        val = r[vc] if vc < len(r) else ""
        if not lab:
            h = " ".join(x for x in r[:best] if x).strip()
            if h and not val:
                head = re.sub(r"\s+", " ", h)[:50]
                section = section_of(h) or section
            continue
        if len(lab) < 3:
            continue
        sec = section_of(lab)
        if sec and not val:
            section, head = sec, re.sub(r"\s+", " ", lab)[:50]
            continue
        k = canonical(section, label_of(lab, section)) or f"utility:{lab[:60]}"
        if val:
            out.append({"key": k, "label": (f"{head} - " if head else "") + re.sub(r"\s+", " ", lab)[:110], "value": val[:200],
                        "cell": rf[vc] if vc < len(rf) else ""})
    return out


@functools.lru_cache(maxsize=4096)
def _csd_pvt(path: str) -> str:
    try:
        import pymupdf as fitz
    except ImportError:
        import fitz
    try:
        doc = fitz.open(server_path(path))
        t = doc[0].get_text()
        doc.close()
    except Exception:
        return ""
    m = re.search(r"LASER POWER\s*&\s*INFRA\s*(\(P\)|PVT\.?|PRIVATE)\s*LTD", t, re.I)
    return m.group(0) if m else ""


# ---------------------------------------------------------------------------------------------------------
def build_item(oi, root: Path, pdf: bool, same_util_paths: set[str]) -> tuple[dict, list[dict]]:
    it = parse(oi.item_code, oi.item_name)
    cols = past_gtp_columns(oi, it)
    for c in cols:
        c["same_util"] = c["doc"]["path"] in same_util_paths
    d = drm.choose(oi, oi.costings)
    vs, geom, notes, ctx = design.resolve(oi, it, cols, oi.costings, d)
    folder = root / safe_name(oi.utility, 40) / f"{oi.item_code}_{safe_name(it.name, 45)}"
    folder.mkdir(parents=True, exist_ok=True)
    date = TODAY.strftime("%d.%m.%Y")
    armoured = it.armour not in (None, "UNARMOURED")
    layout = layout_for(it.family, armoured)
    our_keys = {k for *_, k in layout if k}

    # ---- GTP rows ----
    rows, srcs = [], []
    for sl, part, unit, key in layout:
        if key is None:
            rows.append({"sl": sl, "particular": part, "section": True})
            continue
        v = vs.get(key) or vs.tbc(key, "no source found for this particular (spec / approved GTP / sent GTP / IS / BOM)", unit)
        rows.append({"sl": sl, "particular": part, "unit": v.unit or unit, "value": v.value if v.value != TBC else f"{TBC} - {v.source}", "level": v.level, "source": v.source})
    # values resolved but not in our layout (e.g. reduced neutral) -> after the layout, before utility extras
    extra_ours = [k for k in vs.vals if k not in our_keys and k != "drum_code"]
    if extra_ours:
        rows.append({"sl": "", "particular": "Additional particulars (design / CSD)", "section": True})
        for k in extra_ours:
            v = vs.get(k)
            rows.append({"sl": "", "particular": k.replace("_", " ").replace(".", " - "), "unit": v.unit, "value": v.value if v.value != TBC else f"{TBC} - {v.source}", "level": v.level, "source": v.source})
    ux, ux_file = utility_extras(cols, our_keys)
    if ux:
        rows.append({"sl": "", "particular": "Particulars required by the utility's own GTP format (not in our format) - see note", "section": True})
        for e in ux:
            rows.append({"sl": "", "particular": e["label"], "unit": "", "value": e["value"], "level": "L4",
                         "source": f"GTP sent to the same utility in its format: {ux_file} [{e['cell']}] - verify for this docket"})
    # drum
    dvals, ddims = dd.resolve(it, vs, d, it.voltage_kv)
    for v in dvals:
        vs.vals.setdefault(v.key, v)
    title, size_row = gtp_title(it)
    qnos = sorted({q.quotation_no for q in oi.quotes})
    qdates = sorted({q.quotation_date.isoformat() for q in oi.quotes})
    header = {"Size": size_row, "ERP item": f"{it.code} - {it.name}", "Utility": " | ".join(oi.utility_names)[:200],
              "Quotation(s)": ", ".join(qnos[:12]) + (" ..." if len(qnos) > 12 else ""), "Quotation date(s)": ", ".join(qdates[-6:]),
              "Docket(s)": ", ".join(oi.dockets[:10]), "Prepared": f"{date} by TECH-DOCS master generator (draft)", "Status": STATUS}
    footer = ["NOTES",
              "1. Values marked TO CONFIRM have no admissible source (this docket's spec > same-utility spec > approved GTP > GTP sent to this utility > IS) and must be filled by the designer.",
              "2. Src level: " + "; ".join(f"{k} = {LEVELS[k]}" for k in LEVEL_ORDER) + ".",
              "3. Dimensions from IS are calculated practically as in the costing logic (insulation nominal +5 %, inner sheath +0.1 mm, outer sheath minimum +0.2 mm); "
              "diameters use the fictitious method of IEC 60502-1 Annex A (IS 10462-1 not on file).",
              "4. Weight = production BOM (MASTER BOM ACTUAL: non-chain BOM within +-1 % of the IS BOM, else the IS BOM).",
              ]
    if ux:
        footer.append(f"5. The utility prescribes its own GTP format ({ux_file}). Its fields are mapped to our layout above; "
                      "particulars our layout does not have are listed at the end with the value sent earlier - verify against this docket's spec.")
    for n in notes:
        footer.append("Note: " + n)
    footer += ["", f"For {COMPANY}", "", "Authorised Signatory", f"Status: {STATUS}"]
    stem = safe_name(it.code, 20)
    gx = folder / f"GTP_{stem}.xlsx"
    srows = []
    for k, v in vs.vals.items():
        srows.append({"key": k, "particular": next((p for _, p, _, kk in layout if kk == k), dd.LABEL.get(k, k)), "value": v.value, "unit": v.unit,
                      "level": v.level, "source": v.source, "note": v.note})
    for e in ux:
        srows.append({"key": e["key"], "particular": e["label"], "value": e["value"], "unit": "", "level": "L4", "source": f"{ux_file} [{e['cell']}]", "note": "utility-format particular"})
    gtp_xlsx.write(gx, title, header, rows, srows, footer, extra_title=size_row)
    gd = folder / f"GTP_{stem}.docx"
    gtp_docx.write(gd, title, size_row, {k: header[k] for k in ("ERP item", "Utility", "Quotation(s)", "Status")}, rows, footer)
    # ---- CSD / DD ----
    svg, cn = csd.draw(it, vs, geom, oi.utility, date)
    cs = folder / f"CSD_{stem}.svg"
    cs.write_text(svg, encoding="utf8")
    files_csd = [str(cs)]
    if pdf and svgdraw_pdf(svg, cs.with_suffix(".pdf")):
        files_csd.append(str(cs.with_suffix(".pdf")))
    kind_word = "STEEL" if any(v.key == "drum.type" and "Steel" in v.value for v in dvals) else "WOODEN"
    dsvg = dd.draw(it, dvals, ddims, oi.utility, date, kind_word)
    ds = folder / f"DD_{stem}.svg"
    ds.write_text(dsvg, encoding="utf8")
    files_dd = [str(ds)]
    if pdf and svgdraw_pdf(dsvg, ds.with_suffix(".pdf")):
        files_dd.append(str(ds.with_suffix(".pdf")))
    # ---- sources csv ----
    sc = folder / f"sources_{stem}.csv"
    with open(sc, "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.DictWriter(fh, ["key", "particular", "value", "unit", "level", "level meaning", "source", "note"])
        w.writeheader()
        for r in srows:
            w.writerow({**r, "level meaning": LEVELS.get(r["level"], "")})
        for rj in ctx.rejected:
            w.writerow({"key": rj["key"], "particular": "REJECTED past value", "value": rj["value"], "level": "-", "level meaning": "not used",
                        "source": rj["src"], "note": rj["rule"]})
    # ---- comparison ----
    pc = sorted([dd_ for dd_ in docs_for_code(it.code, "CSD") if dd_["ext"] == ".pdf"], key=lambda x: x["date"], reverse=True)[:1]
    for x in pc:
        x["pvt"] = _csd_pvt(x["path"])
    cmp_rows = compare.compare_item(oi, it, vs, ctx, cols, dvals, ddims, pc)
    tbc = sum(1 for r in rows if str(r.get("value", "")).startswith(TBC)) + sum(1 for v in dvals if v.value == TBC)
    levels: dict[str, int] = {}
    for r in rows:
        if r.get("level"):
            levels[r["level"]] = levels.get(r["level"], 0) + 1
    for v in dvals:
        levels[v.level] = levels.get(v.level, 0) + 1
    rec = {"utility": oi.utility, "item_code": it.code, "item_name": it.name, "family": it.family, "quotation_nos": ", ".join(qnos),
           "quotation_dates": ", ".join(qdates), "latest_quotation_date": oi.latest.isoformat(), "enquiry_nos": ", ".join(sorted({q.enquiry_no for q in oi.quotes if q.enquiry_no})),
           "dockets": ", ".join(oi.dockets), "folder": str(folder), "gtp_file": f"{gx} ; {gd}", "csd_file": " ; ".join(files_csd), "dd_file": " ; ".join(files_dd),
           "sources_file": str(sc), "status": STATUS, "to_confirm_count": tbc, "major_count": sum(1 for c in cmp_rows if c["severity"] == "MAJOR"),
           "minor_count": sum(1 for c in cmp_rows if c["severity"] == "MINOR"), "drum": f"{d.get('code', '')} {d.get('size', '')}".strip(),
           "bom": ctx.bom.get("ref", "") if ctx.bom.get("status") != "NONE" else "none", "created": TODAY.isoformat(), "levels": levels,
           "values": [{"key": r["key"], "particular": r["particular"], "value": r["value"], "unit": r["unit"], "level": r["level"], "source": r["source"], "note": r.get("note", "")} for r in srows]}
    return rec, cmp_rows


def svgdraw_pdf(svg, path) -> bool:
    from .svgdraw import to_pdf
    return to_pdf(svg, path)


# ---------------------------------------------------------------------------------------------------------
CMP_COLS = ["utility", "item_code", "item_name", "particular", "standard_value", "standard_source", "sent_value", "sent_file", "sent_ref", "sent_date",
            "difference", "severity", "rule", "evidence"]


def write_comparison(root: Path, utility: str, rows: list[dict]):
    p = root / safe_name(utility, 40) / f"comparison_{safe_name(utility, 40)}.csv"
    p.parent.mkdir(parents=True, exist_ok=True)
    with open(p, "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.DictWriter(fh, CMP_COLS, extrasaction="ignore")
        w.writeheader()
        for r in sorted(rows, key=lambda r: (r["severity"] != "MAJOR", r["item_code"])):
            w.writerow(r)
    return p


def write_report(root: Path, items: list[dict], cmps: list[dict]):
    from openpyxl import Workbook
    from openpyxl.styles import Font, PatternFill
    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    ws.append(["COMPARATIVE REPORT - our master GTP / CSD / DD vs documents sent / approved, BOM, costing, IS"])
    ws["A1"].font = Font(bold=True, size=12)
    ws.append([f"{COMPANY} | prepared {TODAY:%d-%b-%Y} | {STATUS}"])
    ws.append([])
    ws.append(["Utility", "Items", "Items with MAJOR", "MAJOR", "MINOR", "TO CONFIRM (all items)"])
    for c in ws[4]:
        c.font = Font(bold=True)
    by: dict[str, dict] = {}
    for it in items:
        b = by.setdefault(it["utility"], {"n": 0, "im": 0, "maj": 0, "min": 0, "tbc": 0})
        b["n"] += 1
        b["im"] += 1 if it["major_count"] else 0
        b["maj"] += it["major_count"]
        b["min"] += it["minor_count"]
        b["tbc"] += it["to_confirm_count"]
    for u, b in by.items():
        ws.append([u, b["n"], b["im"], b["maj"], b["min"], b["tbc"]])
    for col, w in zip("ABCDEF", (34, 8, 14, 8, 8, 20)):
        ws.column_dimensions[col].width = w
    red = PatternFill("solid", fgColor="F8CBAD")
    for name, sev in (("MAJOR", "MAJOR"), ("MINOR", "MINOR")):
        s = wb.create_sheet(name)
        s.append(CMP_COLS)
        for c in s[1]:
            c.font = Font(bold=True)
        for r in cmps:
            if r["severity"] == sev:
                s.append([r.get(k, "") for k in CMP_COLS])
                if sev == "MAJOR":
                    s.cell(s.max_row, 12).fill = red
        for col, w in zip("ABCDEFGHIJKLMN", (16, 12, 34, 26, 22, 40, 22, 50, 16, 11, 18, 8, 46, 50)):
            s.column_dimensions[col].width = w
        s.freeze_panes = "A2"
    p = root / "COMPARATIVE_REPORT.xlsx"
    wb.save(p)
    return p


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--utility", default="")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--no-pdf", action="store_true")
    a = ap.parse_args(argv)
    root = OUT_ROOT
    t0 = time.time()
    items = offered_items()
    order = utilities_in_order(items)
    if a.utility:
        want = {x.strip() for x in a.utility.split(",")}
        order = [u for u in order if u in want]
    all_recs, all_cmp, errors = [], [], []
    names: dict[str, list[str]] = {}
    state = root / "_work" / "build_state.json"
    for u in order:
        uitems = sorted([i for i in items if i.utility == u], key=lambda i: i.latest, reverse=True)
        same_util = {d["path"] for d in docs_for_utility(u, "GTP")}
        urecs, ucmp = [], []
        for oi in uitems:
            try:
                rec, cmp_rows = build_item(oi, root, not a.no_pdf, same_util)
                urecs.append(rec)
                ucmp += cmp_rows
                names.setdefault(u, sorted(set(oi.utility_names)))
            except Exception as e:
                errors.append({"utility": u, "item": oi.item_code, "error": f"{type(e).__name__}: {e}", "trace": traceback.format_exc()[-800:]})
        write_comparison(root, u, ucmp)
        all_recs += urecs
        all_cmp += ucmp
        state.write_text(json.dumps({"done_utilities": [r for r in dict.fromkeys(x["utility"] for x in all_recs)], "items": len(all_recs),
                                     "errors": len(errors), "elapsed_s": round(time.time() - t0)}, indent=1), encoding="utf8")
        print(f"{u}: {len(urecs)} items, MAJOR {sum(1 for c in ucmp if c['severity'] == 'MAJOR')}, {time.time() - t0:.0f}s", flush=True)
        if a.limit and len(all_recs) >= a.limit:
            break
    index_db.write(root, all_recs, names, all_cmp, LEVELS)
    write_report(root, all_recs, all_cmp)
    (root / "_work" / "build_errors.json").write_text(json.dumps(errors, indent=1), encoding="utf8")
    lv: dict[str, int] = {}
    for r in all_recs:
        for k, n in r["levels"].items():
            lv[k] = lv.get(k, 0) + n
    summ = {"utilities": len({r['utility'] for r in all_recs}), "items": len(all_recs), "errors": len(errors), "levels": lv,
            "to_confirm": sum(r["to_confirm_count"] for r in all_recs), "major": sum(1 for c in all_cmp if c["severity"] == "MAJOR"),
            "minor": sum(1 for c in all_cmp if c["severity"] == "MINOR"), "elapsed_s": round(time.time() - t0)}
    (root / "_work" / "build_summary.json").write_text(json.dumps(summ, indent=1), encoding="utf8")
    write_readme(root, summ, all_recs)
    print(json.dumps(summ))


def _asof(p: Path) -> str:
    try:
        return dt.datetime.fromtimestamp(p.stat().st_mtime).strftime("%d-%b-%Y %H:%M")
    except OSError:
        return "not fetched"


def write_readme(root: Path, summ: dict, recs: list[dict]):
    sh = root / "_work" / "sheets"
    f = lambda pat: max((p for p in sh.glob(pat)), key=lambda p: p.stat().st_mtime, default=sh / pat)  # noqa: E731
    sources = [
        ("Offered items (quotations of the last 2 months)", "TENDER DUMP > QTN DUMP (Google Sheet, read-only)", f("tender_dump__QTN*")),
        ("Costing: drum, packing length, design basis, RM kg/km", "CLAUDE COSTINGS > ITEM COSTING / PENDING COSTINGS / DRUM LINES / DRUM MASTER / DRUM BOM COST / TOUHID ITEMS", f("claude_costings__ITEM*")),
        ("Production BOM (weights)", "MASTER BOM ACTUAL > NON CHAIN BOM and MRP/IS (non-chain BOM within +-1 % of IS BOM, else IS BOM)", f("master_bom__*")),
        ("Same-utility spec (L2)", "Specification Master (Hourly Sync)", f("spec_master__*")),
        ("Approved GTP list (L3)", "PREE APPROVED GTP ATTACHMENT (Responses) - only 11 of 709 attachments readable", f("approved_gtp__*")),
        ("Past GTP / CSD / drum drawings (L4, format)", "file server 192.168.1.242 (GTP_WORKING, Technical\\Drawing, Approved GTP), last 3 years", root / "_work" / "pastdocs_index.json"),
        ("IS tables (L5)", "IS copies on the file server: IS 8130, 7098-1/-2, 1554-1, 14255, 398-1/2/4/5, 10418; IEC 60502-1 Annex A (IS 10462-1 not on file)", root / "_work" / "is_tables.json"),
        ("ERP item names", "SFG Data API (LAN) item master", f("erp__*")),
    ]
    L = ["LPI TECH MASTER - GTP / CSD / DRUM DRAWING per offered item per utility",
         f"{COMPANY}. Built {dt.datetime.now():%d-%b-%Y %H:%M} on this PC. Status of every document: {STATUS}.",
         "Nothing here is approved. Never upload this folder to any cloud service.", "",
         "FOLDERS", "  <Utility>\\<ERP item code>_<short name>\\  GTP_<code>.xlsx (+ .docx), CSD_<code>.svg/.pdf, DD_<code>.svg/.pdf, sources_<code>.csv",
         "  <Utility>\\comparison_<Utility>.csv - our master vs GTPs sent / approved, BOM, costing, IS",
         "  COMPARATIVE_REPORT.xlsx (Summary / MAJOR / MINOR), tech_master.csv, tech_master.sqlite (tables utility, item, document, source, value, comparison)",
         "  _work\\ - input caches (sheets, parsed past GTPs, IS tables, format study). Not for issue.", "",
         "SOURCE ORDER FOR EVERY VALUE (never guessed; otherwise 'TO CONFIRM' with the reason)",
         "  L1 this docket's spec > L2 same-utility spec > L3 approved GTP > L4 GTP sent to the same utility > L5 IS (calculated practically).",
         "  BOM = production BOM weights; COST = costing logic (drum, length); CALC = calculated from the above (method stated); ITEM = ERP item name; STD = our standard wording.",
         "  Practical allowances (costing logic): insulation nominal +5 %, inner sheath table +0.1 mm, outer sheath minimum +0.2 mm.",
         "  Diameters: fictitious method of IEC 60502-1 Annex A (IS 10462-1 is not on the server).", "",
         "OUR FORMAT", "  GTP: SL No | Description | UoM | Parameters (base files listed in _work/format/gtp_layouts.json;",
         "  family study in _work\\format\\gtp_layouts.json). Rows marked (+) are added dimension rows the CSD needs. Utility-format particulars not in our",
         "  format are listed at the end of the GTP with the value sent earlier and a note.",
         "  CSD / DD: A4 landscape, our title block (product name, ERP code, designed / checked / approved, company, DRG NO, edition, sheet) - now to scale with a layer / dimension table.", "",
         "DATA SOURCES (data as of = local cache time).  MD approval: NOT YET RECORDED for this master - to be confirmed by the MD before these outputs are used for offers.",
         ]
    for what, src, p in sources:
        L.append(f"  - {what}: {src}. Data as of {_asof(p)}. Approved by MD: pending.")
    L += ["", "NOT USED: Smartsheet; Club & Run; other companies' documents (GMD / UIC / Ceebuild / Dailmer).", "",
          "SUMMARY", f"  Utilities {summ['utilities']}, items {summ['items']}, build errors {summ['errors']}.",
          f"  Values by source level: {summ['levels']}.", f"  TO CONFIRM: {summ['to_confirm']}.  Comparative: MAJOR {summ['major']}, MINOR {summ['minor']}.", "",
          "REFRESH", "  powershell -ExecutionPolicy Bypass -File <repo>\\tools\\techdocs\\refresh.ps1   (options: -Utility \"TPCODL\" -SkipFetch -SkipParse -NoPdf)"]
    (root / "README.txt").write_text("\r\n".join(L) + "\r\n", encoding="utf-8")


if __name__ == "__main__":
    main()
