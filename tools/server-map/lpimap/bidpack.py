"""
Tender kit selection, bid pack (page + zip) and the review status store.
Originals on \\fileserver are only READ. Everything generated goes to the service's own data folder.
"""
import datetime as _dt
import heapq
import html
import io
import json
import os
import re
import sys
import threading
import zipfile

from . import autofill
from . import common as C
from . import query as Q

STATUS_RANK = {"valid": 3, "expiring": 2, "no date in name": 1, "expired": 0}
_status_lock = threading.Lock()


# --------------------------------------------------------------------------------------------- validity
def validity(valid_upto, today, expiring_days=30):
    if not valid_upto:
        return "no date in name"
    try:
        d = _dt.date.fromisoformat(valid_upto)
    except ValueError:
        return "no date in name"
    if d < today:
        return "expired"
    if (d - today).days <= expiring_days:
        return "expiring"
    return "valid"


RX_PVT_NAME = re.compile(r"(?<![A-Z])(PVT|PRIVATE)(?![A-Z])", re.I)


_KIT_CACHE = {}


def _kit_rows(con, category, copy=True):
    """Kit rows of one category (cached per index build; callers get fresh dict copies unless copy=False: then read only)."""
    built = con.execute("SELECT v FROM meta WHERE k = 'built'").fetchone()
    ck = (built[0] if built else "", category)
    if ck not in _KIT_CACHE:
        if len(_KIT_CACHE) > 200:
            _KIT_CACHE.clear()
        q = ("SELECT k.*, f.path, f.name, f.modified, f.party, f.ext, f.size FROM kit k JOIN files f ON f.id = k.fileId "
             "WHERE k.category = ?")
        rows = [dict(r) for r in con.execute(q, (category,))]
        for d in rows:
            d["_attrs"] = json.loads(d["attrs"] or "{}")
            d["_ptok"] = frozenset(C.party_tokens(d.get("customer") or d.get("party") or ""))
            # standing rule: the company is now "Limited"; an old "Pvt. Ltd." document is attached as it is, but flagged
            d["nameNote"] = "name differs – check validity" if RX_PVT_NAME.search(d["name"]) else ""
        _KIT_CACHE[ck] = rows
    return [dict(d) for d in _KIT_CACHE[ck]] if copy else _KIT_CACHE[ck]


def _rank(d):
    return (STATUS_RANK.get(d["status"], 1), d.get("validUpto") or "", d.get("fy") or "", d.get("issueDate") or "")


def library(con, rules, today=None, per_category=50):
    """Whole kit by category: newest valid first; 'latest' marks the version to use, the rest is history."""
    today = today or _dt.date.today()
    exp_days = int(rules.get("expiringDays", 30))
    out = []
    for cat in rules["categories"]:
        if only and not only(cat):
            continue
        rows = _kit_rows(con, cat["id"])
        for d in rows:
            d["status"] = validity(d["validUpto"], today, exp_days)
        rows.sort(key=_rank, reverse=True)
        groups = {}
        for d in rows:
            g = (d["fy"] if cat.get("perFY") else "") + "|" + (d["product"] if cat.get("productSpecific") else "")
            d["latest"] = g not in groups
            groups.setdefault(g, d)
        out.append({"category": cat, "count": len(rows), "rows": rows[:per_category],
                    "expired": sum(d["status"] == "expired" for d in rows),
                    "expiring": sum(d["status"] == "expiring" for d in rows)})
    return out


def select_for_tender(con, t, rules, today=None, only=None):
    """-> list of {category, docs, state, note} for every kit category (or those passing only(cat)), chosen for this tender."""
    today = today or _dt.date.today()
    exp_days = int(rules.get("expiringDays", 30))
    items = [C.product_attrs(str(i).upper()) for i in Q.tender_items(t)]
    items = [a for a in items if a]
    org_tok = set(C.party_tokens(t.get("org", ""))) - C.GENERIC
    res = []
    for cat in rules["categories"]:
        if only and not only(cat):
            continue
        cached = _kit_rows(con, cat["id"], copy=False)  # read only: status / score are kept outside the shared rows
        vmemo = {}

        def status(d):
            v = d["validUpto"]
            if v not in vmemo:
                vmemo[v] = validity(v, today, exp_days)
            return vmemo[v]

        rank = lambda d: (STATUS_RANK.get(status(d), 1), d.get("validUpto") or "", d.get("fy") or "", d.get("issueDate") or "")
        keep = int(cat.get("keep", 3))
        score = {}
        if cat.get("productSpecific"):
            memo = {}
            for d in cached:
                sc = memo.get(d["attrs"])
                if sc is None:
                    sc = memo[d["attrs"]] = max((C.product_score(a, d["_attrs"]) for a in items), default=0)
                if org_tok and org_tok & d["_ptok"]:
                    sc += 2
                if sc > 0 or not items:
                    score[id(d)] = sc
            cand = [d for d in cached if id(d) in score]
            picked = heapq.nlargest(keep, cand, key=lambda d: (score[id(d)],) + rank(d))
        elif cat.get("perFY"):
            by_fy = {}
            for d in sorted(cached, key=rank, reverse=True):
                if d["fy"] and d["fy"] not in by_fy:
                    by_fy[d["fy"]] = d
            fys = sorted(by_fy, reverse=True)[: int(rules.get("financialYears", 3))]
            picked = [by_fy[f] for f in fys] or heapq.nlargest(1, cached, key=rank)
        else:
            picked = heapq.nlargest(keep, cached, key=rank)
        chosen = []
        for d in picked:
            c = dict(d)
            c["status"] = status(d)
            if id(d) in score:
                c["score"] = score[id(d)]
            chosen.append(c)
        valid = [d for d in chosen if d["status"] in ("valid", "expiring", "no date in name")]
        if not chosen:
            state = "missing"
        elif not valid:
            state = "expired"
        elif any(d["status"] == "expiring" for d in valid) or (cat.get("expires") and all(d["status"] == "no date in name" for d in valid)):
            state = "check"
        elif cat.get("productSpecific") and items and max(d.get("score", 0) for d in valid) < 3:
            state = "check"
        else:
            state = "ready"
        note = ""
        if state == "ready" and cat["section"] in ("STATUTORY", "FINANCIAL") and any(d.get("nameNote") for d in valid):
            state, note = "check", "name differs – check validity (document says Pvt. Ltd.)"
        if state == "check" and cat.get("expires") and all(d["status"] == "no date in name" for d in valid):
            note = "validity not in the file name – check the date on the document"
        elif state == "check" and cat.get("productSpecific"):
            note = "closest match only – check it fits the tender item"
        res.append({"category": cat, "docs": chosen, "state": state, "note": note})
    return res


# --------------------------------------------------------------------------------------------- forms
def tender_forms(con, t, own_docs, limit_folders=30):
    """Formats in the tender's own folders (and formats carrying its numbers), plus one standard library format per type."""
    folders = []
    for d in own_docs:
        fo = d["path"].rsplit("\\", 1)[0] + "\\"
        if fo not in folders:
            folders.append(fo)
    own, seen = [], set()
    q = ("SELECT fm.*, f.path, f.name, f.ext, f.modified, f.size FROM formats fm JOIN files f ON f.id = fm.fileId "
         "WHERE f.path >= ? AND f.path < ? AND f.dupOf = ''")
    for fo in folders[:limit_folders]:
        for r in con.execute(q, (fo, fo + "￿")):
            if r["fileId"] not in seen:
                seen.add(r["fileId"])
                own.append(dict(r))
    ids = [d["id"] for d in own_docs]
    if ids:
        for r in con.execute("SELECT fm.*, f.path, f.name, f.ext, f.modified, f.size FROM formats fm JOIN files f ON f.id = fm.fileId "
                             "WHERE fm.fileId IN (%s)" % ",".join("?" * len(ids[:900])), ids[:900]):
            if r["fileId"] not in seen:
                seen.add(r["fileId"])
                own.append(dict(r))
    lib = []
    for r in con.execute("SELECT formatType, MAX(fileId) AS fid FROM formats fm JOIN files f ON f.id = fm.fileId "
                         "WHERE f.ext IN ('.docx', '.xlsx') AND f.dupOf = '' GROUP BY formatType"):
        if r["fid"] in seen:
            continue
        x = con.execute("SELECT fm.*, f.path, f.name, f.ext, f.modified, f.size FROM formats fm JOIN files f ON f.id = fm.fileId "
                        "WHERE fm.fileId = ?", (r["fid"],)).fetchone()
        if x:
            lib.append(dict(x))
    return own, lib


def read_original(path, max_bytes=200 * 1024 * 1024):
    """Read-only access to an original on \\fileserver (long-path form when needed)."""
    p = path
    if os.name == "nt" and len(p) > 240 and p.startswith("\\\\") and not p.startswith("\\\\?\\"):
        p = "\\\\?\\UNC\\" + p[2:]
    with open(p, "rb") as f:
        return f.read(max_bytes)


def safe_name(s, n=80):
    s = re.sub(r"[^A-Za-z0-9._ -]+", "_", s or "").strip(" ._")
    return (s or "file")[:n]


def fill_form(form, t, fmt_rules, profile, config, out_dir, today=None):
    """Generates the filled copy of one format into out_dir. -> (output path, report rows)."""
    data = read_original(form["path"]) if form["ext"] in (".docx", ".xlsx") else b""
    tender = dict(t)
    tender["items"] = Q.tender_items(t)
    out, out_ext, report = autofill.fill_format(data, form["ext"], form["formatType"], fmt_rules, profile, tender,
                                                f"{form['label']} – {form['name']} – tender {t.get('refNo') or t.get('tm')}",
                                                config, today)
    os.makedirs(out_dir, exist_ok=True)
    base = os.path.splitext(form["name"])[0]
    suffix = "_FILLED" if form["ext"] in (".docx", ".xlsx") else "_ANSWER_SHEET"
    op = os.path.join(out_dir, f"{form['fileId']}_{safe_name(base, 60)}{suffix}{out_ext}")
    with open(op, "wb") as f:
        f.write(out)
    return op, report


# --------------------------------------------------------------------------------------------- tech master (read-only)
def tech_master(cfg_dir, org, items):
    """Rows of LPI_Tech_Master\\tech_master.csv for this utility (and items when given). Missing file -> []."""
    import csv
    if not cfg_dir:
        return []
    p = os.path.join(cfg_dir, "tech_master.csv")
    if not os.path.exists(p):
        return []
    org_tok = set(C.party_tokens(org)) - C.GENERIC
    want = [C.product_attrs(str(i).upper()) for i in items]
    out = []
    with open(p, newline="", encoding="utf-8-sig", errors="ignore") as f:
        for r in csv.DictReader(f):
            low = {k.lower().strip(): (v or "") for k, v in r.items() if k}
            util = next((v for k, v in low.items() if "utility" in k), "")
            item = next((v for k, v in low.items() if "item" in k and "code" not in k), "") or next((v for k, v in low.items() if "item" in k), "")
            if org_tok and not (org_tok & set(C.party_tokens(util))):
                continue
            score = max((C.product_score(a, C.product_attrs(item.upper())) for a in want if a), default=0)
            row = {"utility": util, "item": item, "score": score, "raw": low,
                   "path": next((v for k, v in low.items() if "path" in k or "file" in k), ""),
                   "type": next((v for k, v in low.items() if k in ("type", "doc type", "document", "kind")), ""),
                   "status": next((v for k, v in low.items() if "status" in k), "")}
            out.append(row)
    out.sort(key=lambda r: r["score"], reverse=True)
    return out[:30]


# --------------------------------------------------------------------------------------------- commercial (cost engine slot)
ENGINE_STATUS = "Prepared by engine – review by Touhid Alam"


def _not_priced_reason(r):
    why = [m for m in (r.get("missing") or []) if m] or [f for f in (r.get("flags") or []) if f]
    return "Not priced – " + ("; ".join(str(x) for x in why[:4]) if why else "the engine returned no price")


def commercial(t, items, costing_dir=None):  # items: item names (fallback when the ERP has no quotation lines)
    """06_Commercial: calls tools/costing/cost_engine.price_schedule(tender, items) when it is installed.
    Never invents costing: an item the engine cannot price is shown 'Not priced – <reason>', never 0."""
    dirs = [d for d in (costing_dir, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "costing"),
                        os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "costing")) if d]
    for d in dirs:
        if os.path.isdir(d) and d not in sys.path:
            sys.path.insert(0, d)
    try:
        import cost_engine  # owned by tools/costing (costing agent); stdlib only, reads its local inputs\snapshot.json
    except ImportError:
        return {"state": "to fill", "note": "Commercial (cost) – awaiting cost logic", "rows": []}
    lines = [dict(i) for i in (t.get("items") or []) if isinstance(i, dict)] or [{"item_name": i, "unit": "KM"} for i in items]
    if not lines:
        return {"state": "to fill", "note": "Commercial (cost) – no items for this tender in the ERP dumps", "rows": []}
    qtn = next((i.get("quotation_no") for i in lines if i.get("quotation_no")), "")
    tender = {"docket_no": t.get("docket") or "", "party": t.get("org") or "", "utility": t.get("org") or "",
              "quotation_no": qtn, "tender_ref": t.get("refNo") or "", "tender_vrno": t.get("tm") or ""}
    try:
        raw = cost_engine.price_schedule(tender, lines)
    except Exception as e:  # someone else's code: show its failure, do not hide the pack
        return {"state": "to fill", "note": f"Commercial (cost) – cost engine error: {type(e).__name__}: {e}", "rows": []}
    if not raw or isinstance(raw, str):
        return {"state": "to fill", "note": "Commercial (cost) – awaiting cost logic", "rows": []}
    rows = []
    for r in raw:
        priced = r.get("price_per_unit") not in (None, "") and r.get("total") not in (None, "")
        rows.append({
            "status": ENGINE_STATUS,
            "item_code": r.get("item_code") or "", "item_name": r.get("item_name") or "", "qty": r.get("qty"), "unit": r.get("unit"),
            "rate_basis": r.get("rate_basis"), "rate_date": r.get("rate_date"),
            "cost_per_unit": r.get("cost_per_unit") if priced else None,
            "exworks_per_unit": r.get("exworks_per_unit") if priced else None,
            "freight_per_unit": r.get("freight_per_unit") if priced else None,
            "price": r.get("price_per_unit") if priced else _not_priced_reason(r),
            "total": r.get("total") if priced else "Not priced",
            "priced": priced,
            "heads": r.get("heads") or [], "assumptions": r.get("assumptions") or [], "flags": r.get("flags") or [],
            "missing": r.get("missing") or [],
        })
    n_np = sum(not r["priced"] for r in rows)
    note = "Commercial (cost) – review by Touhid Alam" + (f" ({n_np} of {len(rows)} items not priced)" if n_np else "")
    return {"state": "to fill" if n_np else "check", "note": note, "rows": rows}


# --------------------------------------------------------------------------------------------- the pack
def build_pack(con, t, rules, fmt_rules, profile, config, today=None):
    today = today or _dt.date.today()
    keys = Q.chain(con, Q.tender_keys(t)) if Q.tender_keys(t) else []
    own = Q.docs_for_keys(con, keys)
    own_tender = [d for d in own if d["stage"] in (0, 1, 2) or d["stage"] == 99]
    kit = select_for_tender(con, t, rules, today)
    forms_own, forms_lib = tender_forms(con, t, own_tender)
    items = Q.tender_items(t)
    tm = tech_master(config.get("_tech_master_dir"), t.get("org", ""), items)
    com = commercial(t, items, config.get("_costing_dir"))
    checklist = []
    for k in kit:
        c = k["category"]
        if not c.get("required") and k["state"] == "missing":
            continue
        checklist.append({"section": c["section"], "item": c["label"], "state": k["state"], "note": k["note"],
                          "files": [d["path"] for d in k["docs"]]})
    for f in forms_own:
        checklist.append({"section": "FORMS", "item": f"{f['label']}: {f['name']}", "state": "to fill",
                          "note": "fill, then review every value in the fill report", "files": [f["path"]]})
    if not forms_own:
        checklist.append({"section": "FORMS", "item": "Tender's own formats", "state": "missing",
                          "note": "no format files found in this tender's folders – download them from the portal", "files": []})
    checklist.append({"section": "COMMERCIAL", "item": com["note"], "state": com["state"], "note": "", "files": []})
    if tm:
        checklist.append({"section": "TECHNICAL", "item": "GTP / CSD / drum drawing from the tech master",
                          "state": "check", "note": "Draft – review by Touhid / techsupport", "files": [r["path"] for r in tm[:5]]})
    if t.get("emd") and t.get("emd") not in ("0", "0.0"):
        checklist.append({"section": "TENDER", "item": f"EMD / BG {t.get('emd')}", "state": "ready" if t.get("bg") else "missing",
                          "note": f"BG {t['bg']}" if t.get("bg") else "no BG / UTR recorded in the EMD register", "files": []})
    counts = {"ready": 0, "check": 0, "missing": 0, "expired": 0, "to fill": 0}
    for c in checklist:
        counts[c["state"]] = counts.get(c["state"], 0) + 1
    return {"tender": t, "keys": keys, "own": own, "own_tender": own_tender, "kit": kit, "forms_own": forms_own,
            "forms_lib": forms_lib, "tech": tm, "commercial": com, "checklist": checklist, "counts": counts}


SECTION_FOLDER = {"STATUTORY": "02_Statutory", "FINANCIAL": "03_Financial", "TECHNICAL": "04_Technical", "EXPERIENCE": "05_Experience"}


def checklist_html(pack):
    t = pack["tender"]
    e = lambda s: html.escape(str(s or ""))
    rows = "".join(f"<tr><td>{e(c['section'])}</td><td>{e(c['item'])}</td><td class='{e(c['state']).replace(' ', '')}'>{e(c['state'])}</td>"
                   f"<td>{e(c['note'])}</td><td>{'<br>'.join(e(f) for f in c['files'][:5])}</td></tr>" for c in pack["checklist"])
    cnt = pack["counts"]
    return (f"<!doctype html><meta charset='utf-8'><title>Checklist {e(t.get('refNo') or t.get('tm'))}</title>"
            "<style>body{font-family:Segoe UI,Arial;font-size:13px}td,th{border:1px solid #bbb;padding:3px 6px;vertical-align:top}"
            "table{border-collapse:collapse}.ready{background:#dfd}.check,.tofill{background:#ffd}.missing,.expired{background:#fdd}</style>"
            f"<h2>Bid pack checklist – {e(t.get('refNo'))} {e(t.get('tm'))}</h2><p>{e(t.get('org'))} · due {e(t.get('dueDate'))} · EMD {e(t.get('emd'))}</p>"
            f"<p>ready {cnt.get('ready', 0)} · check {cnt.get('check', 0) + cnt.get('to fill', 0)} · missing {cnt.get('missing', 0) + cnt.get('expired', 0)}</p>"
            "<table><tr><th>Section</th><th>Item</th><th>State</th><th>Note</th><th>File(s) on the office network</th></tr>" + rows + "</table>"
            "<p>Generated from the LPI document map. Originals were not changed. Portal upload and digital signature are done by the tendering team.</p>")


def price_schedule_html(pack, fragment=False):
    """Price schedule page with workings. Unpriced items read 'Not priced – <reason>' (never 0)."""
    com = pack["commercial"]
    e = lambda s: html.escape("" if s is None else str(s))
    doc = "" if fragment else ("<!doctype html><meta charset='utf-8'><style>body{font-family:Segoe UI,Arial;font-size:13px}"
                               "td,th{border:1px solid #bbb;padding:3px 6px;vertical-align:top}table{border-collapse:collapse}</style>")
    if not com["rows"]:
        return f"{doc}<p>{e(com['note'])}</p>"
    money = lambda v: e(f"{v:,.2f}") if isinstance(v, (int, float)) else e(v if v is not None else "–")
    head = ("<tr><th>Item</th><th>Qty</th><th>Rate basis / date</th><th>Cost / unit</th><th>Ex-works / unit</th><th>Freight / unit</th>"
            "<th>Price / unit</th><th>Total</th><th>Status</th></tr>")
    body, work = [], []
    for r in com["rows"]:
        cls = "" if r["priced"] else " class='tofill'"
        body.append(f"<tr{cls}><td>{e(r['item_code'])} {e(r['item_name'])}</td><td>{e(r['qty'])} {e(r['unit'])}</td>"
                    f"<td>{e(r['rate_basis'])} {e(r['rate_date'])}</td><td>{money(r['cost_per_unit'])}</td><td>{money(r['exworks_per_unit'])}</td>"
                    f"<td>{money(r['freight_per_unit'])}</td><td>{money(r['price'])}</td><td>{money(r['total'])}</td><td>{e(r['status'])}</td></tr>")
        heads = "".join(f"<tr><td>{e(h.get('head'))}</td><td>{money(h.get('amount')) if h.get('amount') is not None else 'not found'}</td>"
                        f"<td>{e(h.get('working'))}</td><td>{e(h.get('source'))}</td></tr>" for h in r["heads"])
        work.append(f"<h4>{e(r['item_code'])} {e(r['item_name'])} – {e(r['status'])}</h4>"
                    f"<table><tr><th>Cost head</th><th>Amount</th><th>Working</th><th>Source</th></tr>{heads}</table>"
                    + ("<p><b>Assumptions:</b> " + "; ".join(e(x) for x in r["assumptions"]) + "</p>" if r["assumptions"] else "")
                    + ("<p><b>Check:</b> " + "; ".join(e(x) for x in r["flags"]) + "</p>" if r["flags"] else "")
                    + ("<p><b>Missing:</b> " + "; ".join(e(x) for x in r["missing"]) + "</p>" if r["missing"] else ""))
    return (f"{doc}<h3>Price schedule – {e(ENGINE_STATUS)}</h3><p>{e(com['note'])}</p><table>{head}{''.join(body)}</table>"
            "<h3>Workings</h3>" + "".join(work))


def write_zip(pack, fmt_rules, profile, config, data_dir, today=None):
    """Bid pack zip in <data_dir>\\generated\\<tender>\\. Originals are copied (read-only), never modified."""
    t = pack["tender"]
    tdir = os.path.join(data_dir, "generated", safe_name(t["tkey"], 60))
    os.makedirs(tdir, exist_ok=True)
    stamp = _dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    zpath = os.path.join(tdir, f"bidpack_{stamp}.zip")
    cap = int(config.get("pack_max_total_mb", 400)) * 1024 * 1024
    per_cat = int(config.get("pack_max_files_per_category", 5))
    total, skipped = 0, []
    used = set()

    def add_file(z, folder, path, arcname=None):
        nonlocal total
        try:
            data = read_original(path)
        except OSError as ex:
            skipped.append(f"{path} ({type(ex).__name__})")
            return
        if total + len(data) > cap:
            skipped.append(f"{path} (pack size limit)")
            return
        name = arcname or os.path.basename(path.replace("\\", "/"))
        arc = f"{folder}/{safe_name(name, 120)}"
        i = 1
        while arc in used:
            base, ext = os.path.splitext(safe_name(name, 110))
            arc = f"{folder}/{base}_{i}{ext}"
            i += 1
        used.add(arc)
        z.writestr(arc, data)
        total += len(data)

    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        fills = []
        for f in pack["forms_own"] or pack["forms_lib"]:
            folder = "06_Commercial" if f.get("commercial") else "01_Forms"
            try:
                op, rep = fill_form(f, t, fmt_rules, profile, config, os.path.join(tdir, "forms"), today)
                with open(op, "rb") as fh:
                    z.writestr(f"{folder}/{os.path.basename(op)}", fh.read())
                fills.append((f, rep))
            except OSError as ex:
                skipped.append(f"{f['path']} ({type(ex).__name__})")
            if f["ext"] not in (".docx", ".xlsx"):
                add_file(z, folder, f["path"])
        rep_rows = "".join(f"<tr><td>{html.escape(f['name'])}</td><td>{html.escape(r['field'])}</td><td>{html.escape(r['value'])}</td>"
                           f"<td>{html.escape(r['source'])}</td><td>{html.escape(r['status'])}</td><td>{html.escape(r.get('context', ''))}</td></tr>"
                           for f, rep in fills for r in rep)
        z.writestr("01_Forms/_fill_report.html", "<!doctype html><meta charset='utf-8'><table border=1><tr><th>Format</th><th>Field</th>"
                   "<th>Value</th><th>Source</th><th>Status</th><th>Context</th></tr>" + rep_rows + "</table>")
        for k in pack["kit"]:
            folder = SECTION_FOLDER.get(k["category"]["section"], "04_Technical")
            for d in k["docs"][:per_cat]:
                add_file(z, f"{folder}/{safe_name(k['category']['label'], 50)}", d["path"])
        for r in pack["tech"][:10]:
            if r["path"]:
                add_file(z, "04_Technical/Draft_review_by_Touhid_techsupport", r["path"])
        z.writestr("06_Commercial/price_schedule.html", price_schedule_html(pack))
        html_cl = checklist_html(pack)
        if skipped:
            html_cl += "<h3>Not included</h3><ul>" + "".join(f"<li>{html.escape(s)}</li>" for s in skipped) + "</ul>"
        z.writestr("00_Checklist.html", html_cl)
    return zpath, skipped


# --------------------------------------------------------------------------------------------- review status (service's own file)
STATES = ["Prepared", "Reviewed", "Submitted"]


def load_status(data_dir):
    p = os.path.join(data_dir, "status.json")
    if not os.path.exists(p):
        return {}
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def set_status(data_dir, tkey, state, by, portal_ref="", now=None):
    if state not in STATES:
        raise ValueError("state")
    by = re.sub(r"[\x00-\x1f<>]", "", by or "").strip()[:60]
    portal_ref = re.sub(r"[\x00-\x1f<>]", "", portal_ref or "").strip()[:80]
    if not by:
        raise ValueError("name")
    now = (now or _dt.datetime.now()).isoformat(timespec="seconds")
    with _status_lock:
        os.makedirs(data_dir, exist_ok=True)
        allst = load_status(data_dir)
        s = allst.setdefault(tkey, {"history": []})
        s["state"] = state
        s[state.lower() + "By"] = by
        s[state.lower() + "At"] = now
        if state == "Submitted" and portal_ref:
            s["portalRef"] = portal_ref
        s["history"].append({"state": state, "by": by, "at": now, "portalRef": portal_ref})
        p = os.path.join(data_dir, "status.json")
        with open(p + ".tmp", "w", encoding="utf-8") as f:
            json.dump(allst, f, indent=1)
        os.replace(p + ".tmp", p)
    return s
