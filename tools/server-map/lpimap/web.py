r"""
LAN service for the LPI document map (Python stdlib http.server + sqlite3, no external dependencies).

Read-only on the index (sqlite opened with mode=ro) and on \\fileserver (originals are only read to fill formats and
to build bid packs). The ONLY write is the service's own data folder: generated formats / bid packs and status.json
(tender review status, POST /tender/<ref>/status). Clients outside allow_networks are refused.
"""
import datetime as _dt
import html
import ipaddress
import json
import os
import re
import threading
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import bidpack as B
from . import common as C
from . import query as Q

E = lambda s: html.escape("" if s is None else str(s), quote=True)
CSS = """body{font-family:Segoe UI,Arial,sans-serif;font-size:13px;margin:16px;color:#222}a{color:#0645ad;text-decoration:none}
a:hover{text-decoration:underline}table{border-collapse:collapse;margin:6px 0}td,th{border:1px solid #ccc;padding:3px 6px;vertical-align:top;text-align:left}
th{background:#f3f3f3}h1{font-size:20px}h2{font-size:16px;margin-top:22px;border-bottom:1px solid #ddd}h3{font-size:14px}
.unc{font-family:Consolas,monospace;font-size:12px;color:#555;user-select:all}.muted{color:#777}.pill{display:inline-block;padding:1px 6px;border-radius:8px;background:#eee;margin-right:4px}
.ready,.valid{background:#dff3df}.check,.expiring,.tofill{background:#fff4cc}.missing,.expired{background:#fbdcdc}nav a{margin-right:14px}
.banner{padding:8px;border:1px solid #ccc;background:#fafafa;margin:8px 0}input[type=text]{width:420px;padding:4px}"""


def _cfg_path(base, p):
    return p if not p or os.path.isabs(p) else os.path.normpath(os.path.join(base, p))


class App:
    def __init__(self, config_dir):
        self.config_dir = config_dir
        self.cfg = C.load_json("service_config.json", config_dir)
        self.db_path = _cfg_path(config_dir, self.cfg["db"])
        self.data_dir = _cfg_path(config_dir, self.cfg["data_dir"])
        self.cfg["_tech_master_dir"] = _cfg_path(config_dir, self.cfg.get("tech_master_dir", ""))
        self.cfg["_costing_dir"] = _cfg_path(config_dir, self.cfg.get("costing_dir", ""))
        self.nets = [ipaddress.ip_network(n, strict=False) for n in self.cfg.get("allow_networks", ["127.0.0.1/32"])]
        self.local = threading.local()

    def con(self):
        """One read-only connection per request (closed after it), so a refresh can swap the index file at any time."""
        c = getattr(self.local, "con", None)
        if c is None:
            c = Q.connect(self.db_path)
            self.local.con = c
        return c

    def close_con(self):
        c = getattr(self.local, "con", None)
        if c is not None:
            c.close()
            self.local.con = None

    def rules(self, name):
        return C.load_json(name, self.config_dir)

    def allowed(self, ip):
        try:
            a = ipaddress.ip_address(ip)
        except ValueError:
            return False
        return any(a in n for n in self.nets)


# =============================================================================================== HTML helpers
def page(title, body):
    nav = ("<nav><a href='/'>Search</a><a href='/stages'>Stages</a><a href='/tenders'>Tenders</a><a href='/kit'>Tender kit</a>"
           "<a href='/health'>Health</a></nav>")
    return (f"<!doctype html><html><head><meta charset='utf-8'><title>{E(title)} – LPI document map</title><style>{CSS}</style></head>"
            f"<body>{nav}<h1>{E(title)}</h1>{body}<p class='muted'>LASER POWER AND INFRA – office network only. Paths open from a PC on the LAN "
            "(copy the \\\\fileserver path into Explorer if the link does not open).</p></body></html>")


def file_link(path):
    url = "file:" + urllib.parse.quote(path.replace("\\", "/"), safe="/:")
    return f"<a href='{E(url)}'>open</a> <span class='unc'>{E(path)}</span>"


def doc_table(docs, show_keys=True, limit=500):
    if not docs:
        return "<p class='muted'>none</p>"
    rows = []
    for d in docs[:limit]:
        copies = f" <span class='pill'>+{d['copies']} copies</span>" if d.get("copies") else ""
        shared = f" <span class='pill'>shared with {E(d['sharedWith'])}</span>" if d.get("sharedWith") else ""
        conf = f" <span class='pill'>{E(d.get('confidence'))}</span>" if d.get("confidence") and d.get("confidence") != "high" else ""
        rows.append(f"<tr><td>{E((d.get('modified') or '')[:10])}</td><td><b>{E(d['name'])}</b>{copies}{shared}{conf}<br>{file_link(d['path'])}</td>"
                    f"<td>{E(d.get('docType'))}</td><td>{E(d.get('party'))}</td>"
                    + (f"<td>{E(', '.join(d.get('keys', [])))}</td>" if show_keys else "") + "</tr>")
    more = f"<p class='muted'>{len(docs) - limit} more not shown</p>" if len(docs) > limit else ""
    return ("<table><tr><th>Modified</th><th>Document</th><th>Type (content)</th><th>Party</th>"
            + ("<th>Matched number</th>" if show_keys else "") + "</tr>" + "".join(rows) + "</table>" + more)


def staged_docs(con, docs):
    out = []
    for sid, name, items in Q.group_by_stage(con, docs):
        out.append(f"<h2>{E(name)} <span class='muted'>({len(items)})</span></h2>" + doc_table(items))
    return "".join(out) or "<p class='muted'>No documents linked.</p>"


# =============================================================================================== handlers
def h_home(app, qs):
    con = app.con()
    meta = {r[0]: json.loads(r[1]) for r in con.execute("SELECT k, v FROM meta")}
    body = ("<form action='/search'><input type='text' name='q' placeholder='document no. (S426Y-00082, LQ25Y-01014, TM22Y-00507, GEM/2026/B/...), "
            "party, or part of a file name' autofocus> <button>Search</button></form>"
            f"<p class='muted'>Index built {E(meta.get('built'))}: {meta.get('files_kept', 0):,} LPI documents mapped from "
            f"{meta.get('files_in', 0):,} files on \\\\fileserver.</p>"
            "<p><a href='/stages'>Browse by business stage</a> · <a href='/tenders'>Tenders and bid packs</a> · <a href='/kit'>Tender kit library</a></p>")
    return page("LPI document map", body)


def h_search(app, qs):
    con = app.con()
    q = (qs.get("q", [""])[0] or "").strip()[:120]
    if not q:
        return h_home(app, qs)
    keys = Q.resolve_key(con, q)
    if keys:
        return ("redirect", "/chain/" + urllib.parse.quote(keys[0][1], safe=""))
    like = "%" + q.replace("%", "").replace("_", "\\_") + "%"
    parties = con.execute("SELECT party, COUNT(*) n FROM files WHERE party LIKE ? ESCAPE '\\' GROUP BY party ORDER BY n DESC LIMIT 30", (like,)).fetchall()
    keyhits = con.execute("SELECT DISTINCT keyType, key FROM keys WHERE key LIKE ? ESCAPE '\\' LIMIT 30", (like.upper(),)).fetchall()
    files = [dict(r) for r in con.execute("SELECT * FROM files WHERE name LIKE ? ESCAPE '\\' ORDER BY modified DESC LIMIT 200", (like,))]
    tenders = con.execute("SELECT tkey, refNo, org, dueDate FROM tenders WHERE refNo LIKE ? OR org LIKE ? OR desc LIKE ? LIMIT 30", (like, like, like)).fetchall()
    body = f"<p>Results for <b>{E(q)}</b></p>"
    if parties:
        body += "<h2>Parties</h2><ul>" + "".join(f"<li><a href='/party/{E(urllib.parse.quote(p[0], safe=''))}'>{E(p[0])}</a> ({p[1]})</li>" for p in parties if p[0]) + "</ul>"
    if keyhits:
        body += "<h2>Document numbers</h2><ul>" + "".join(f"<li><a href='/chain/{E(urllib.parse.quote(k[1], safe=''))}'>{E(k[1])}</a> {E(k[0])}</li>" for k in keyhits) + "</ul>"
    if tenders:
        body += "<h2>Tenders</h2><ul>" + "".join(f"<li><a href='/tender/{E(urllib.parse.quote(t[0], safe=''))}'>{E(t[1] or t[0])}</a> {E(t[2])} {E(t[3])}</li>" for t in tenders) + "</ul>"
    body += "<h2>Files whose name contains it</h2>" + doc_table(files, show_keys=False)
    return page("Search", body)


def h_chain(app, raw):
    con = app.con()
    start = Q.resolve_key(con, raw)
    if not start:
        return page(f"Chain {raw}", "<p>This number is not in the index or the reference data.</p>"), 404
    keys = Q.chain(con, start)
    docs = Q.docs_for_keys(con, keys)
    low = Q.docs_for_keys(con, keys, min_conf=("low",))
    party = Q.key_party(con, keys)
    by_level = {}
    for kt, k in keys:
        by_level.setdefault(C.LEVELS.get(kt, kt), []).append(k)
    chain_html = "".join(f"<tr><th>{E(lvl)}</th><td>" + ", ".join(f"<a href='/chain/{E(urllib.parse.quote(k, safe=''))}'>{E(k)}</a>" for k in by_level[lvl][:60])
                         + (f" … +{len(by_level[lvl]) - 60}" if len(by_level[lvl]) > 60 else "") + "</td></tr>"
                         for lvl in C.LEVEL_ORDER if lvl in by_level)
    t = None
    for kt, k in keys:
        if kt in ("tender", "tender_ref"):
            t = k
            break
    body = (f"<p>Party: <b>{E(party) or '–'}</b>" + (f" · <a href='/tender/{E(urllib.parse.quote(t, safe=''))}'>tender page / bid pack</a>" if t else "")
            + f"</p><h2>Number chain</h2><table>{chain_html}</table>"
            f"<p class='muted'>{len(docs)} documents (exact numbers and series patterns). Grouped by business stage in process order, newest first.</p>"
            + staged_docs(con, docs))
    if low:
        body += "<h2>Low-confidence matches (check)</h2>" + doc_table(low[:200])
    return page(f"Chain of {start[0][1]}", body)


def h_party(app, name):
    con = app.con()
    name = name.strip()[:120]
    docs = [dict(r) for r in con.execute("SELECT * FROM files WHERE party = ? ORDER BY modified DESC LIMIT 3000", (name,))]
    keys = con.execute("SELECT keyType, key FROM key_party WHERE party = ? ORDER BY keyType, key DESC LIMIT 400", (name,)).fetchall()
    kl = {}
    for kt, k in keys:
        kl.setdefault(C.LEVELS.get(kt, kt), []).append(k)
    khtml = "".join(f"<tr><th>{E(l)}</th><td>" + ", ".join(f"<a href='/chain/{E(urllib.parse.quote(k, safe=''))}'>{E(k)}</a>" for k in kl[l][:80]) + "</td></tr>"
                    for l in C.LEVEL_ORDER if l in kl)
    body = f"<h2>Numbers of this party</h2><table>{khtml}</table>" + staged_docs(con, docs)
    return page(f"Party: {name}", body)


def h_stages(app, qs):
    con = app.con()
    counts = dict(con.execute("SELECT stage, COUNT(*) FROM files GROUP BY stage").fetchall())
    total = sum(counts.values()) or 1
    rows = "".join(f"<tr><td>{E(s['code'])}</td><td><a href='/stage/{s['id']}'>{E(s['name'])}</a></td><td>{E(s['kind'])}</td>"
                   f"<td style='text-align:right'>{counts.get(s['id'], 0):,}</td><td style='text-align:right'>{100.0 * counts.get(s['id'], 0) / total:.1f}%</td></tr>"
                   for s in Q.stages(con))
    return page("Business stages", "<table><tr><th>Code</th><th>Stage / cost centre / company bucket</th><th>Kind</th><th>Documents</th><th>Share</th></tr>"
                + rows + "</table><p class='muted'>Stage rules: config\\stage_rules.json (editable; re-run refresh).</p>")


def h_stage(app, sid, qs):
    con = app.con()
    st = {s["id"]: s for s in Q.stages(con)}.get(sid)
    if not st:
        return page("Stage", "<p>Unknown stage.</p>"), 404
    party = (qs.get("party", [None])[0] or None)
    order = (qs.get("order", [None])[0] or None)
    title = f"{st['code']} {st['name']}"
    if party is None:
        rows = con.execute("SELECT party, COUNT(*) n FROM files WHERE stage = ? GROUP BY party ORDER BY n DESC LIMIT 500", (sid,)).fetchall()
        body = "<table><tr><th>Party</th><th>Documents</th></tr>" + "".join(
            f"<tr><td><a href='/stage/{sid}?party={E(urllib.parse.quote(p or '', safe=''))}'>{E(p or '(party not known)')}</a></td><td>{n:,}</td></tr>" for p, n in rows) + "</table>"
        return page(title, body)
    if order is None:
        rows = con.execute("SELECT orderKey, COUNT(*) n, MAX(modified) m FROM files WHERE stage = ? AND party = ? GROUP BY orderKey ORDER BY m DESC LIMIT 500",
                           (sid, party)).fetchall()
        body = f"<p>Party: <b>{E(party or '(not known)')}</b></p><table><tr><th>Order (sales contract)</th><th>Documents</th><th>Latest</th></tr>" + "".join(
            f"<tr><td><a href='/stage/{sid}?party={E(urllib.parse.quote(party, safe=''))}&order={E(urllib.parse.quote(o or '', safe=''))}'>{E(o or '(no order no.)')}</a>"
            + (f" · <a href='/chain/{E(urllib.parse.quote(o, safe=''))}'>chain</a>" if o else "") + f"</td><td>{n:,}</td><td>{E((m or '')[:10])}</td></tr>" for o, n, m in rows) + "</table>"
        return page(title, body)
    docs = [dict(r) for r in con.execute("SELECT * FROM files WHERE stage = ? AND party = ? AND orderKey = ? ORDER BY modified DESC LIMIT 2000", (sid, party, order))]
    return page(title, f"<p>Party <b>{E(party)}</b> · order <b>{E(order or '(none)')}</b></p>" + doc_table(docs, show_keys=False))


def h_kit(app, qs):
    con = app.con()
    rules = app.rules("tender_kit_rules.json")
    lib = B.library(con, rules)
    parts = []
    for sec in rules["sections"]:
        parts.append(f"<h2>{E(sec)}</h2>")
        for c in [x for x in lib if x["category"]["section"] == sec]:
            cat = c["category"]
            rows = "".join(f"<tr class='{'' if d['latest'] else 'muted'}'><td class='{E(d['status']).replace(' ', '')}'>{E(d['status'])}</td><td>{E(d['validUpto'])}</td>"
                           f"<td>{E(d['fy'])}</td><td>{E(d['product'])}</td><td>{E(d['customer'])}</td><td>{'latest' if d['latest'] else 'history'} <span class='check'>{E(d.get('nameNote'))}</span></td>"
                           f"<td><b>{E(d['name'])}</b><br>{file_link(d['path'])}</td></tr>" for d in c["rows"][:25])
            parts.append(f"<h3>{E(cat['label'])} <span class='muted'>({c['count']} found, {c['expired']} expired, {c['expiring']} expiring ≤30 days)</span></h3>"
                         + (f"<table><tr><th>Validity</th><th>Valid upto</th><th>FY</th><th>Product</th><th>Customer</th><th>Version</th><th>File</th></tr>{rows}</table>"
                            if rows else "<p class='missing'>nothing found</p>"))
    return page("Tender kit library (LPI)", "".join(parts))


def _tender_href(t):
    return "/tender/" + urllib.parse.quote(t["tkey"], safe="")


_MISSING_MEMO = {}  # (index build, tender, day) -> missing count; the kit rules file is re-read per request, so edits show next day


def h_tenders(app, qs):
    con = app.con()
    status = B.load_status(app.data_dir)
    today = _dt.date.today()
    show = qs.get("show", ["upcoming"])[0]
    if show == "all":
        rows = con.execute("SELECT * FROM tenders ORDER BY dueDate DESC LIMIT 3000").fetchall()
    else:
        since = (today - _dt.timedelta(days=30)).isoformat()
        rows = con.execute("SELECT * FROM tenders WHERE dueDate >= ? ORDER BY dueDate ASC LIMIT 1000", (since,)).fetchall()
    rules = app.rules("tender_kit_rules.json")
    b = con.execute("SELECT v FROM meta WHERE k = 'built'").fetchone()
    built = b[0] if b else ""
    if len(_MISSING_MEMO) > 5000:
        _MISSING_MEMO.clear()
    base_missing = None
    out = []
    for r in rows:
        t = dict(r)
        t["items"] = json.loads(t["items"] or "[]")
        dl = Q.days_left(t["dueDate"], today)
        s = status.get(t["tkey"], {})
        miss = ""
        if show != "all" and dl is not None and -7 <= dl <= 30:  # missing count for tenders being prepared (open the pack for others)
            mk = (built, t["tkey"], today)
            if mk in _MISSING_MEMO:
                miss = _MISSING_MEMO[mk]
            elif base_missing is None:
                base_missing = sum(1 for k in B.select_for_tender(con, {"items": [], "org": ""}, rules, today,
                                                                  only=lambda c: not c.get("productSpecific"))
                                   if k["category"]["required"] and k["state"] in ("missing", "expired"))
            if mk not in _MISSING_MEMO:
                tech = sum(1 for k in B.select_for_tender(con, t, rules, today, only=lambda c: bool(c.get("productSpecific")))
                           if k["category"]["required"] and k["state"] in ("missing", "expired"))
                miss = _MISSING_MEMO[mk] = base_missing + tech
        out.append(f"<tr><td>{E(t['dueDate'])}</td><td>{'' if dl is None else dl}</td><td><a href='{E(_tender_href(t))}'>{E(t['refNo'] or t['tm'])}</a> "
                   f"<span class='muted'>{E(t['tm'])}</span></td><td>{E(t['org'])}</td><td>{E((t['desc'] or t['execDesc'] or '')[:90])}</td>"
                   f"<td>{E(s.get('state', ''))}</td><td>{miss}</td></tr>")
    link = "<a href='/tenders?show=all'>all tenders</a>" if show != "all" else "<a href='/tenders'>upcoming only</a>"
    return page("Tenders", f"<p>{link}</p><table><tr><th>Due date</th><th>Days left</th><th>Tender</th><th>Organisation</th><th>Description</th>"
                f"<th>Status</th><th>Missing</th></tr>{''.join(out)}</table>")


def _status_block(app, t):
    s = B.load_status(app.data_dir).get(t["tkey"], {})
    hist = "".join(f"<li>{E(h['state'])} by {E(h['by'])} at {E(h['at'])} {E(h.get('portalRef', ''))}</li>" for h in s.get("history", []))
    form = (f"<form method='post' action='{E(_tender_href(t))}/status'>Your name <input type='text' name='by' maxlength='60' style='width:180px' required> "
            "<select name='state'><option>Prepared</option><option>Reviewed</option><option>Submitted</option></select> "
            "Portal ref (when submitted) <input type='text' name='portalRef' maxlength='80' style='width:160px'> <button>Save status</button></form>")
    return f"<div class='banner'>Review status: <b>{E(s.get('state', 'not started'))}</b><ul>{hist}</ul>{form}</div>"


def h_tender(app, t):
    con = app.con()
    keys = Q.chain(con, Q.tender_keys(t)) if Q.tender_keys(t) else []
    docs = Q.docs_for_keys(con, keys)
    dl = Q.days_left(t["dueDate"])
    body = (f"<table><tr><th>Ref no.</th><td>{E(t['refNo'])}</td></tr><tr><th>ERP tender</th><td>{E(t['tm'])}</td></tr>"
            f"<tr><th>Organisation</th><td>{E(t['org'])}</td></tr><tr><th>Description</th><td>{E(t['desc'] or t['execDesc'])}</td></tr>"
            f"<tr><th>Items (ERP)</th><td>{'<br>'.join(E(Q.item_name(i)) for i in t['items'][:20])}</td></tr>"
            f"<tr><th>Due date</th><td>{E(t['dueDate'])} {'' if dl is None else f'({dl} days)'}</td></tr><tr><th>EMD / BG</th><td>{E(t['emd'])} {E(t['bg'])}</td></tr>"
            f"<tr><th>Docket</th><td>{E(t['docket'])}</td></tr><tr><th>Source</th><td>{E(t['source'])}</td></tr></table>"
            + _status_block(app, t)
            + f"<p><a href='{E(_tender_href(t))}/pack'><b>Bid pack</b></a> · <a href='{E(_tender_href(t))}/forms'>Formats and autofill</a></p>"
            + f"<h2>Numbers</h2><p>{', '.join(E(k) for _, k in keys[:80])}</p>" + staged_docs(con, docs))
    return page(f"Tender {t['refNo'] or t['tm']}", body)


def h_forms(app, t):
    con = app.con()
    keys = Q.chain(con, Q.tender_keys(t)) if Q.tender_keys(t) else []
    own_docs = [d for d in Q.docs_for_keys(con, keys) if d["stage"] in (0, 1, 2, 99)]
    own, lib = B.tender_forms(con, t, own_docs)

    def rows(fs):
        return "".join(f"<tr><td>{E(f['label'])}</td><td><b>{E(f['name'])}</b><br>{file_link(f['path'])}</td><td>{E(f['ext'])}</td>"
                       f"<td><a href='{E(_tender_href(t))}/forms/{f['fileId']}/fill'>Fill (download)</a> · "
                       f"<a href='{E(_tender_href(t))}/forms/{f['fileId']}/report'>fill report</a></td></tr>" for f in fs)
    head = "<table><tr><th>Format type</th><th>File</th><th>Type</th><th>Autofill</th></tr>"
    body = ("<p>.docx / .xlsx formats are filled in a copy; PDF and old .doc / .xls formats get an answer sheet. Originals are never changed. "
            "Unknown values stay blank and are listed 'to fill'. AI step: " + ("ON" if app.cfg.get("ai_enabled") else "OFF") + ".</p>"
            f"<h2>This tender's formats ({len(own)})</h2>" + (head + rows(own) + "</table>" if own else "<p class='missing'>none found in this tender's folders</p>")
            + f"<h2>Standard library formats ({len(lib)})</h2>" + (head + rows(lib) + "</table>" if lib else "<p class='muted'>none</p>"))
    return page(f"Formats – {t['refNo'] or t['tm']}", body)


def _form_by_id(con, fid):
    r = con.execute("SELECT fm.*, f.path, f.name, f.ext, f.modified FROM formats fm JOIN files f ON f.id = fm.fileId WHERE fm.fileId = ?", (fid,)).fetchone()
    return dict(r) if r else None


def h_fill(app, t, fid, report_only):
    con = app.con()
    form = _form_by_id(con, fid)
    if not form:
        return page("Format", "<p>Not a format file in the index.</p>"), 404
    out_dir = os.path.join(app.data_dir, "generated", B.safe_name(t["tkey"], 60), "forms")
    try:
        op, rep = B.fill_form(form, t, app.rules("format_rules.json"), app.rules("company_profile.json"), app.cfg, out_dir)
    except OSError as ex:
        return page("Format", f"<p>Could not read the original on the file server ({E(type(ex).__name__)}).</p>"), 502
    if report_only:
        rows = "".join(f"<tr class='{E(r['status']).replace(' ', '')}'><td>{E(r['field'])}</td><td>{E(r['value'])}</td><td>{E(r['source'])}</td>"
                       f"<td>{E(r['status'])}</td><td>{E(r.get('context', ''))}</td></tr>" for r in rep)
        return page(f"Fill report – {form['name']}", f"<p>{file_link(form['path'])}</p><table><tr><th>Field</th><th>Value</th><th>Source</th>"
                    f"<th>Status</th><th>Context</th></tr>{rows}</table>")
    with open(op, "rb") as f:
        data = f.read()
    return ("file", os.path.basename(op), data)


def h_pack(app, t, as_zip):
    con = app.con()
    pack = B.build_pack(con, t, app.rules("tender_kit_rules.json"), app.rules("format_rules.json"), app.rules("company_profile.json"), app.cfg)
    if as_zip:
        zp, skipped = B.write_zip(pack, app.rules("format_rules.json"), app.rules("company_profile.json"), app.cfg, app.data_dir)
        with open(zp, "rb") as f:
            return ("file", os.path.basename(zp), f.read())
    c = pack["counts"]
    banner = (f"<div class='banner'><span class='pill ready'>ready {c.get('ready', 0)}</span><span class='pill check'>check {c.get('check', 0) + c.get('to fill', 0)}</span>"
              f"<span class='pill missing'>missing {c.get('missing', 0) + c.get('expired', 0)}</span> &nbsp; "
              f"<a href='{E(_tender_href(t))}/pack.zip'><b>Download bid pack (zip)</b></a></div>")
    summary = (f"<table><tr><th>Ref no.</th><td>{E(t['refNo'])} {E(t['tm'])}</td></tr><tr><th>Organisation</th><td>{E(t['org'])}</td></tr>"
               f"<tr><th>Due date</th><td>{E(t['dueDate'])}</td></tr><tr><th>EMD / BG</th><td>{E(t['emd'])} {E(t['bg'])}</td></tr>"
               f"<tr><th>Items</th><td>{'<br>'.join(E(i) for i in Q.tender_items(t)[:12])}</td></tr></table>")
    cl = "".join(f"<tr><td>{E(x['section'])}</td><td>{E(x['item'])}</td><td class='{E(x['state']).replace(' ', '')}'>{E(x['state'])}</td><td>{E(x['note'])}</td>"
                 f"<td>{'<br>'.join(file_link(p) for p in x['files'][:3])}</td></tr>" for x in pack["checklist"])
    forms = "".join(f"<li>{E(f['label'])}: <b>{E(f['name'])}</b> – <a href='{E(_tender_href(t))}/forms/{f['fileId']}/fill'>fill</a> · "
                    f"<a href='{E(_tender_href(t))}/forms/{f['fileId']}/report'>report</a></li>" for f in pack["forms_own"])
    sec_html = []
    for sec in ("STATUTORY", "FINANCIAL", "TECHNICAL", "EXPERIENCE"):
        sec_html.append(f"<h2>{E(sec)}</h2>")
        for k in [x for x in pack["kit"] if x["category"]["section"] == sec]:
            docs = "".join(f"<tr><td class='{E(d['status']).replace(' ', '')}'>{E(d['status'])}</td><td>{E(d['validUpto'])}</td><td>{E(d['fy'])}</td>"
                           f"<td>{E(d['product'])}</td><td>{E(d['customer'])}</td><td><b>{E(d['name'])}</b> <span class='check'>{E(d.get('nameNote'))}</span><br>{file_link(d['path'])}</td></tr>" for d in k["docs"])
            sec_html.append(f"<h3>{E(k['category']['label'])} <span class='pill {E(k['state']).replace(' ', '')}'>{E(k['state'])}</span> <span class='muted'>{E(k['note'])}</span></h3>"
                            + (f"<table>{docs}</table>" if docs else ""))
    tech = "".join(f"<li>{E(r['type'])} {E(r['item'])} ({E(r['utility'])}) – {E(r['status'])} – Draft – review by Touhid / techsupport<br>{file_link(r['path'])}</li>" for r in pack["tech"])
    com = pack["commercial"]
    com_rows = B.price_schedule_html(pack, fragment=True) if com["rows"] else f"<p class='tofill'>{E(com['note'])}</p>"
    price_formats = [f for f in pack["forms_own"] if f.get("commercial")]
    body = (banner + summary + _status_block(app, t) + f"<h2>Checklist (review list)</h2><table><tr><th>Section</th><th>Item</th><th>State</th><th>Note</th><th>File</th></tr>{cl}</table>"
            + f"<h2>01 Forms (autofill)</h2><ul>{forms or '<li class=missing>no formats found in the tender folders</li>'}</ul>" + "".join(sec_html)
            + (f"<h3>GTP / CSD / drum drawing (tech master)</h3><ul>{tech}</ul>" if tech else "")
            + "<h2>06 Commercial</h2>" + "".join(f"<p>Price format: <b>{E(f['name'])}</b> {file_link(f['path'])}</p>" for f in price_formats) + com_rows
            + "<h2>The tender's own documents on the server</h2>" + doc_table(pack["own_tender"][:300])
            + "<p class='muted'>Still manual: portal upload, digital signature (DSC), EMD payment, and any value marked 'to fill' or 'check'.</p>")
    return page(f"Bid pack – {t['refNo'] or t['tm']}", body)


def h_tech(app, utility, item):
    rows = B.tech_master(app.cfg.get("_tech_master_dir"), utility, [item] if item else [])
    if not rows:
        return page("Tech master", "<p class='muted'>No tech master rows (LPI_Tech_Master\\tech_master.csv not found or no match).</p>")
    lis = "".join(f"<tr><td>{E(r['utility'])}</td><td>{E(r['item'])}</td><td>{E(r['type'])}</td><td>{E(r['status'])}</td><td>{file_link(r['path']) if r['path'] else ''}</td></tr>" for r in rows)
    return page(f"Tech master – {utility} {item}", "<p>Draft – review by Touhid / techsupport</p><table><tr><th>Utility</th><th>Item</th><th>Type</th><th>Status</th><th>File</th></tr>"
                + lis + "</table>")


# =============================================================================================== HTTP plumbing
RX_BAD = re.compile(r"\.\.|\\|%2e%2e|%5c|\x00", re.I)
RX_TENDER = re.compile(r"^/tender/(.+?)(/forms/(\d{1,9})/(fill|report)|/forms|/pack\.zip|/pack|/status)?$")


class Handler(BaseHTTPRequestHandler):
    app = None
    server_version = "LPIDocMap/1.0"
    sys_version = ""

    def log_message(self, fmt, *args):  # keep the console quiet; one line per request
        print("%s %s" % (self.client_address[0], fmt % args), flush=True)

    def _send(self, code, body, ctype="text/html; charset=utf-8", extra=None):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'")
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _guard(self):
        if not self.app.allowed(self.client_address[0]):
            self._send(403, "forbidden: office network only", "text/plain; charset=utf-8")
            return False
        if RX_BAD.search(self.path) or len(self.path) > 600:
            self._send(400, "bad request", "text/plain; charset=utf-8")
            return False
        return True

    def _result(self, res):
        code = 200
        if isinstance(res, tuple) and len(res) == 2 and isinstance(res[1], int):
            res, code = res
        if isinstance(res, tuple) and res[0] == "redirect":
            self.send_response(303)
            self.send_header("Location", res[1])
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if isinstance(res, tuple) and res[0] == "file":
            name = re.sub(r"[^A-Za-z0-9._-]", "_", res[1])
            ctype = "application/zip" if name.endswith(".zip") else "application/octet-stream"
            self._send(200, res[2], ctype, {"Content-Disposition": f'attachment; filename="{name}"'})
            return
        self._send(code, res)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self._guard():
            return
        try:
            self._result(self.route_get())
        except Exception as ex:  # never leak a traceback to the browser
            print("ERROR", self.path, type(ex).__name__, ex, flush=True)
            self._send(500, page("Error", "<p>Something went wrong on the server. IT can see the details in the service log.</p>"))
        finally:
            self.app.close_con()

    def route_get(self):
        u = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(u.path)
        qs = urllib.parse.parse_qs(u.query)
        app = self.app
        if path in ("/", ""):
            return h_home(app, qs)
        if path == "/health":
            con = app.con()
            n = con.execute("SELECT COUNT(*) FROM files").fetchone()[0]
            built = con.execute("SELECT v FROM meta WHERE k = 'built'").fetchone()
            return ("file_json", json.dumps({"status": "ok", "files": n, "built": json.loads(built[0]) if built else None}))
        if path == "/search":
            return h_search(app, qs)
        if path.startswith("/chain/"):
            return h_chain(app, path[len("/chain/"):])
        if path.startswith("/party/"):
            return h_party(app, path[len("/party/"):])
        if path == "/stages":
            return h_stages(app, qs)
        m = re.match(r"^/stage/(\d{1,3})$", path)
        if m:
            return h_stage(app, int(m.group(1)), qs)
        if path == "/kit":
            return h_kit(app, qs)
        if path == "/tenders":
            return h_tenders(app, qs)
        m = re.match(r"^/tech/([^/]{1,120})(?:/([^/]{0,160}))?$", path)
        if m:
            return h_tech(app, m.group(1), m.group(2) or "")
        m = RX_TENDER.match(path)
        if m:
            t = Q.find_tender(app.con(), m.group(1))
            if not t:
                return page("Tender", f"<p>Tender {E(m.group(1))} is not in the reference data.</p>"), 404
            suffix = m.group(2) or ""
            if suffix == "":
                return h_tender(app, t)
            if suffix == "/forms":
                return h_forms(app, t)
            if suffix.startswith("/forms/"):
                return h_fill(app, t, int(m.group(3)), m.group(4) == "report")
            if suffix in ("/pack", "/pack.zip"):
                return h_pack(app, t, suffix == "/pack.zip")
            return page("Method", "<p>Use the form on the tender page.</p>"), 405
        return page("Not found", "<p>Not found.</p>"), 404

    def do_POST(self):
        if not self._guard():
            return
        path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        m = RX_TENDER.match(path)
        if not m or m.group(2) != "/status":
            self._send(405, "only the tender review status can be posted", "text/plain; charset=utf-8")
            return
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin") or self.headers.get("Referer") or ""
        if not origin or urllib.parse.urlsplit(origin).netloc != host:
            self._send(403, "cross-site form refused", "text/plain; charset=utf-8")
            return
        n = int(self.headers.get("Content-Length") or 0)
        if n > 4000:
            self._send(413, "too large", "text/plain; charset=utf-8")
            return
        form = urllib.parse.parse_qs(self.rfile.read(n).decode("utf-8", "replace"))
        t = Q.find_tender(self.app.con(), m.group(1))
        if not t:
            self._send(404, "unknown tender", "text/plain; charset=utf-8")
            return
        self.app.close_con()
        try:
            B.set_status(self.app.data_dir, t["tkey"], form.get("state", [""])[0], form.get("by", [""])[0], form.get("portalRef", [""])[0])
        except ValueError:
            self._send(400, page("Status", "<p>Please type your name and choose a status.</p>"))
            return
        self.send_response(303)
        self.send_header("Location", "/tender/" + urllib.parse.quote(t["tkey"], safe=""))
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_PUT(self):
        self._send(405, "read-only service", "text/plain; charset=utf-8")

    do_DELETE = do_PATCH = do_PUT


def _patch_json(handler_cls):
    orig = handler_cls._result

    def _result(self, res):
        if isinstance(res, tuple) and res and res[0] == "file_json":
            self._send(200, res[1], "application/json")
            return
        orig(self, res)
    handler_cls._result = _result


_patch_json(Handler)


def serve(config_dir, host=None, port=None):
    app = App(config_dir)
    Handler.app = app
    h = host or app.cfg.get("host", "0.0.0.0")
    p = int(port or app.cfg.get("port", 8742))
    httpd = ThreadingHTTPServer((h, p), Handler)
    httpd.daemon_threads = True
    print(f"LPI document map on http://{h}:{p}/  (db {app.db_path}, data {app.data_dir})", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
