r"""
Builds lpi_document_map.sqlite from the scan of \\fileserver (all_files.csv + Content Scan results + validation
decisions) and the reference keys (refs/*.json).  Read-only on every input; nothing is sent anywhere.
"""
import csv
import datetime as _dt
import json
import os
import re
import sqlite3
import sys
import time
from collections import Counter, defaultdict

from . import common as C
from .refs import load_refs, party_phrases

csv.field_size_limit(2 ** 31 - 1)

OTHER_SHARES = {"ceebild", "uic backup", "pritikana gmd"}
GROUP = {"Laser", "UIC", "GMD", "Ceebuild", "Dailmer"}
RX_SYSTEM = re.compile(r"\\(APPDATA|APPLICATION DATA|LOCAL SETTINGS|INETCACHE|TEMPORARY INTERNET FILES|COOKIES|\$RECYCLE\.BIN|"
                       r"SYSTEM VOLUME INFORMATION|WINDOWS|PROGRAM FILES( \(X86\))?|PROGRAMDATA|NODE_MODULES|SITE-PACKAGES|\.VENV|"
                       r"\.GIT|__PYCACHE__|MOZILLA|GOOGLE\\CHROME|MICROSOFT\\EDGE|CACHE2?|THUMBNAILS)\\", re.I)
RX_CONFIDENTIAL = re.compile(r"^CREDENTIAL_|PERSONAL DOCUMENTS REGISTER|^PERSONAL_REGISTER|^EMPLOYEE_MASTER", re.I)
DOC_KEYS = {"tender", "tender_ref", "bg", "enquiry", "docket", "quotation", "contract", "party_po", "mc", "prod_order",
            "offer", "inspection", "di", "invoice", "freight_order", "vendor_po", "grn"}
CONF_RANK = {"high": 3, "medium": 2, "low": 1}
WHERE_RANK = {"name": 3, "folder": 2, "content": 1}
RX_YY = re.compile(r"^[A-Z]{1,2}\d?(\d{2})[A-Z0-9]-")


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ------------------------------------------------------------------------------------------------ phrase index
class PhraseIndex:
    """Token-sequence matcher: first token -> [(tokens, keyType, key, confidence)]."""

    def __init__(self, phrases):
        self.idx = defaultdict(list)
        for p in phrases:
            if p[0]:
                self.idx[p[0][0]].append(p)

    def find(self, toks):
        out = []
        idx = self.idx
        for i, t in enumerate(toks):
            cands = idx.get(t)
            if not cands:
                continue
            for tok, kt, k, conf in cands:
                n = len(tok)
                if n == 1 or tuple(toks[i:i + n]) == tok:
                    out.append((kt, k, conf))
        return out


# ------------------------------------------------------------------------------------------------ staging
SCAN_SOURCES = [  # (file, column offset of 'Company (content)', has original-path first column)
    ("content_results_v2.csv", 1),
    ("content_recheck.csv", 1),
    ("ocr_results.csv", 1),
    ("content_longpath.csv", 1),
    ("repair_results.csv", 5),
]


def stage_scan(scan_dir, st):
    st.execute("CREATE TABLE sc (k TEXT PRIMARY KEY, company TEXT, hits TEXT, personal TEXT, others TEXT, status TEXT, doctype TEXT) WITHOUT ROWID")
    sql = """INSERT INTO sc VALUES (?,?,?,?,?,?,?) ON CONFLICT(k) DO UPDATE SET
        company = CASE WHEN excluded.company <> '' THEN excluded.company ELSE sc.company END,
        hits    = CASE WHEN excluded.company <> '' THEN excluded.hits ELSE sc.hits END,
        personal= CASE WHEN excluded.personal <> '' THEN excluded.personal ELSE sc.personal END,
        others  = CASE WHEN excluded.others <> '' THEN excluded.others ELSE sc.others END,
        status  = CASE WHEN excluded.company <> '' OR sc.company = '' THEN excluded.status ELSE sc.status END,
        doctype = CASE WHEN excluded.doctype <> '' THEN excluded.doctype ELSE sc.doctype END"""
    counts = {}
    for fn, o in SCAN_SOURCES:
        p = os.path.join(scan_dir, fn)
        if not os.path.exists(p):
            continue
        n, batch = 0, []
        with open(p, newline="", encoding="utf-8", errors="ignore") as f:
            r = csv.reader(f)
            next(r, None)
            for row in r:
                if len(row) < o + 8 or not row[0].startswith("\\\\"):
                    continue
                g = lambda i: row[i].strip() if len(row) > i else ""
                comp = g(o)
                batch.append((row[0].lower(), comp, g(o + 1), "Yes" if g(o + 2) == "Yes" else "", g(o + 6), g(o + 7), g(o + 8)))
                n += 1
                if len(batch) >= 50000:
                    st.executemany(sql, batch)
                    batch = []
        st.executemany(sql, batch)
        st.commit()
        counts[fn] = n
        log(f"  scan source {fn}: {n:,} rows")
    return counts


def stage_validation(val_csv, st):
    st.execute("CREATE TABLE val (k TEXT PRIMARY KEY, company TEXT, personal TEXT, dup TEXT, kept TEXT, suggest TEXT, decision TEXT) WITHOUT ROWID")
    if not val_csv or not os.path.exists(val_csv):
        return 0
    n, batch = 0, []
    with open(val_csv, newline="", encoding="utf-8") as f:
        r = csv.reader(f)
        next(r, None)
        for row in r:
            if len(row) < 7:
                continue
            batch.append((row[0].lower(), row[1], row[2], row[3], row[4], row[5], row[6]))
            n += 1
            if len(batch) >= 50000:
                st.executemany("INSERT OR REPLACE INTO val VALUES (?,?,?,?,?,?,?)", batch)
                batch = []
    st.executemany("INSERT OR REPLACE INTO val VALUES (?,?,?,?,?,?,?)", batch)
    st.commit()
    log(f"  validation decisions: {n:,} rows")
    return n


# ------------------------------------------------------------------------------------------------ helpers
def parse_companies(s):
    s = (s or "").strip()
    if s.startswith("Multiple:"):
        return [x.strip() for x in s[len("Multiple:"):].split("+") if x.strip()]
    return [s] if s in GROUP else []


def file_fy(name_keys, path_upper, mod):
    for kt, k in name_keys:
        m = RX_YY.match(k)
        if m and kt not in ("docket", "tender_ref", "party_po", "bg", "enquiry", "inspection"):
            return C.fy_from_yy(m.group(1))
        if kt in ("enquiry", "inspection"):
            return C.fy_from_yy(k[2:4])
    fy = C.fy_from_path(path_upper)
    return fy or C.fy_from_date(mod)


class Chain:
    """Parent / alias look-ups over the reference edges (used for party and order of a file)."""

    def __init__(self, R):
        self.parents = defaultdict(list)
        self.aliases = defaultdict(list)
        for kt, k, pt, pk, rel in R.edges:
            if rel == "alias":
                self.aliases[(kt, k)].append((pt, pk))
                self.aliases[(pt, pk)].append((kt, k))
            else:
                self.parents[(kt, k)].append((pt, pk))
        self.R = R
        self._party, self._order = {}, {}

    def up(self, node, depth=6):
        seen, todo = {node}, [node]
        for _ in range(depth):
            nxt = []
            for n in todo:
                for p in self.parents.get(n, []) + self.aliases.get(n, []):
                    if p not in seen:
                        seen.add(p)
                        nxt.append(p)
            todo = nxt
        return seen

    def party(self, node):
        if node not in self._party:
            res = self.R.party_of.get(node)
            if not res:
                for n in sorted(self.up(node), key=lambda x: (x[0] != "contract", x[0] != "quotation")):
                    res = self.R.party_of.get(n)
                    if res:
                        break
            self._party[node] = res or ""
        return self._party[node]

    def order(self, node):
        if node[0] == "contract":
            return node[1]
        if node not in self._order:
            cs = sorted(k for t, k in self.up(node) if t == "contract")
            self._order[node] = cs[0] if cs else ""
        return self._order[node]


# ------------------------------------------------------------------------------------------------ main build
def build(server_dir, refs_dir, out_db, config_dir=None, validation_csv=None, work_dir=None, today=None, limit=None, keep_stage=False):
    t0 = time.time()
    today = today or _dt.date.today()
    scan_dir = os.path.join(server_dir, "Content Scan")
    all_files = os.path.join(server_dir, "all_files.csv")
    work_dir = work_dir or os.path.join(os.path.dirname(out_db), "work")
    os.makedirs(work_dir, exist_ok=True)

    stage_rules = C.load_json("stage_rules.json", config_dir)
    kit_rules = C.load_json("tender_kit_rules.json", config_dir)
    fmt_rules = C.load_json("format_rules.json", config_dir)
    rules = C.compile_rules(stage_rules["rules"])
    stages = stage_rules["stages"]
    stage_by_name = {s["name"]: s["id"] for s in stages}
    kit_cats = C.compile_rules(kit_rules["categories"])
    fmt_types = C.compile_rules(fmt_rules["types"])
    fmt_ext = set(fmt_rules["extensions"])
    fmt_path = re.compile(fmt_rules["tenderPath"], re.I)
    fmt_shares = {s.lower() for s in fmt_rules["shares"]}

    log("reference keys ...")
    R = load_refs(refs_dir)
    chain = Chain(R)
    known = R.keys
    docidx = PhraseIndex(R.phrases)
    pphr = party_phrases(R)
    partyidx = PhraseIndex(pphr)
    party_by_tokens = {p[0]: (p[1], p[2]) for p in pphr if p[3] == "medium"}
    log(f"  {sum(len(v) for v in known.values()):,} keys, {len(R.edges):,} chain edges, {len(R.phrases):,} ref phrases, "
        f"{len(pphr):,} party phrases, {len(R.tenders):,} tenders")

    stage_path = os.path.join(work_dir, "stage.sqlite")
    reuse = keep_stage and os.path.exists(stage_path)
    if os.path.exists(stage_path) and not reuse:
        os.remove(stage_path)
    st = sqlite3.connect(stage_path)
    st.execute("PRAGMA journal_mode=OFF")
    st.execute("PRAGMA synchronous=OFF")
    if reuse:
        log("re-using staged scan + validation (--keep-stage)")
        scan_counts, val_rows = {"(re-used stage)": st.execute("SELECT COUNT(*) FROM sc").fetchone()[0]}, st.execute("SELECT COUNT(*) FROM val").fetchone()[0]
    else:
        log("staging content scan ...")
        scan_counts = stage_scan(scan_dir, st)
        log("staging validation decisions ...")
        val_rows = stage_validation(validation_csv, st)

    tmp_db = out_db + ".building"
    if os.path.exists(tmp_db):
        os.remove(tmp_db)
    db = sqlite3.connect(tmp_db)
    db.execute("PRAGMA journal_mode=OFF")
    db.execute("PRAGMA synchronous=OFF")
    db.executescript(SCHEMA)

    q_sc = "SELECT company, hits, personal, others, status, doctype FROM sc WHERE k = ?"
    q_val = "SELECT company, personal, dup, kept, suggest, decision FROM val WHERE k = ?"
    excluded = Counter()
    unmapped = Counter()
    kept = Counter()
    files_batch, links_batch, kit_batch, fmt_batch = [], [], [], []
    folder_cache = {}
    fid = 0
    n_in = 0

    def flush():
        db.executemany("INSERT INTO files VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", files_batch)
        db.executemany("INSERT INTO link_rows VALUES (?,?,?,?,?,?,?)", links_batch)
        db.executemany("INSERT INTO kit VALUES (?,?,?,?,?,?,?,?,?,?,?)", kit_batch)
        db.executemany("INSERT INTO formats VALUES (?,?,?,?)", fmt_batch)
        files_batch.clear(), links_batch.clear(), kit_batch.clear(), fmt_batch.clear()

    log("mapping files ...")
    with open(all_files, newline="", encoding="utf-8-sig", errors="ignore") as f:
        rd = csv.reader(f)
        next(rd, None)
        for row in rd:
            if len(row) < 6:
                continue
            n_in += 1
            if limit and n_in > limit:
                break
            if n_in % 250000 == 0:
                log(f"  {n_in:,} files read, {fid:,} kept")
            share, path, name, ext, size, mod = row[0], row[1], row[2], row[3].lower(), row[4], row[5]
            sl = share.lower()
            if sl in OTHER_SHARES:
                excluded["other-company share"] += 1
                continue
            if RX_SYSTEM.search(path):
                excluded["system / app data / browser cache"] += 1
                continue
            if RX_CONFIDENTIAL.search(name):
                excluded["credential file / confidential register"] += 1
                continue
            k = path.lower()
            sc = st.execute(q_sc, (k,)).fetchone()
            va = st.execute(q_val, (k,)).fetchone()
            if (sc and sc[2] == "Yes") or (va and (va[1] or va[4].startswith("Personal"))):
                excluded["personal document"] += 1
                continue
            comp_s = sc[0] if sc else ""
            if va and (va[0] in GROUP or va[0].startswith("Multiple:")) and va[0] != comp_s:
                comp_s = va[0]  # company corrected in the validation sheet
            comps = parse_companies(comp_s)

            P = path.upper()
            N = name.upper()
            folder = P[: len(P) - len(N)] if P.endswith(N) else P.rsplit("\\", 1)[0] + "\\"

            # ---- numbers / refs / parties in the folder (cached per folder) and in the name
            fc = folder_cache.get(folder)
            if fc is None:
                if len(folder_cache) > 200000:
                    folder_cache.clear()
                ftoks = C.tokens(folder.split("\\", 4)[-1] if folder.count("\\") >= 4 else folder)
                fc = ([(kt, key) for kt, key, _ in C.find_doc_numbers(folder)], docidx.find(ftoks), partyidx.find(ftoks),
                      bool(C.RX_OTHER_NAME.search(folder) or C.RX_OTHER_SERIES.search(folder)), bool(C.RX_LPI_NAME.search(folder)))
                folder_cache[folder] = fc
            f_nums, f_refs, f_parties, f_other, f_lpi = fc
            ntoks = C.tokens(N)
            n_nums = [(kt, key) for kt, key, _ in C.find_doc_numbers(N)]
            n_refs = docidx.find(ntoks)
            n_parties = partyidx.find(ntoks)

            links = {}

            def add(kt, key, where, conf, how):
                cur = links.get((kt, key))
                cand = (CONF_RANK[conf], WHERE_RANK[where], where, conf, how)
                if cur is None or cand[:2] > cur[:2]:
                    links[(kt, key)] = cand

            for where, nums in (("name", n_nums), ("folder", f_nums)):
                for kt, key in nums:
                    if key in known.get(kt, ()):
                        add(kt, key, where, "high", "exact number (in reference data)")
                    else:
                        add(kt, key, where, "medium", "number pattern (series only)")
            for where, refs in (("name", n_refs), ("folder", f_refs)):
                for kt, key, conf in refs:
                    add(kt, key, where, conf, "reference no. (token match)")
            for where, ps in (("name", n_parties), ("folder", f_parties)):
                for kt, pname, conf in ps:
                    add(kt, pname, where, conf, "party acronym" if conf == "low" else "party name")
            if sc and sc[3]:
                for nm in sc[3].split(";"):
                    hit = party_by_tokens.get(C.party_tokens(nm))
                    if hit:
                        add(hit[0], hit[1], "content", "medium", "party name in document text")

            has_doc_key = any(kt in DOC_KEYS and v[3] in ("high", "medium") for (kt, _), v in links.items())
            lpi_name = f_lpi or bool(C.RX_LPI_NAME.search(N))
            if "Laser" in comps:
                company = "Laser"
                shared = ", ".join(c for c in comps if c != "Laser")
            elif comps:
                excluded["other company only (content)"] += 1
                continue
            else:
                if (f_other or C.RX_OTHER_NAME.search(N) or C.RX_OTHER_SERIES.search(N)) and not lpi_name:
                    excluded["other company (path / name hint, no readable content)"] += 1
                    continue
                party_tie = any(kt in ("party", "supplier") and v[3] == "medium" for (kt, _), v in links.items())
                if has_doc_key:
                    company = "Laser (by document no.)"
                elif lpi_name:
                    company = "Laser (by name in path)"
                elif party_tie:
                    company = "Laser? (party name only - check)"
                else:
                    reason = "no company in content, no LPI number" if sc else "not read, no LPI number"
                    if any(kt in ("party", "supplier") for kt, _ in links):
                        reason += " (party acronym only)"
                    unmapped[reason] += 1
                    continue
                shared = ""

            # ---- file record
            fid += 1
            mod_dt = C.parse_scan_time(mod)
            name_keys = [(kt, key) for (kt, key), v in links.items() if v[2] == "name" and kt in DOC_KEYS]
            fy = file_fy(name_keys, P, mod_dt)
            doctype = (sc[5] if sc else "") or ""
            pdt = C.primary_doctype(doctype)
            name_kt = {kt for (kt, _), v in links.items() if v[2] == "name" and kt in DOC_KEYS and v[3] != "low"}
            folder_kt = {kt for (kt, _), v in links.items() if v[2] == "folder" and kt in DOC_KEYS and v[3] != "low"}
            ctx = {"name": N, "folder": folder, "path": P, "share": share, "ext": ext, "docType": doctype,
                   "primaryDocType": pdt, "nameKeys": name_kt, "folderKeys": folder_kt}
            stage_id, cc, why = 99, "", ""
            for rl in rules:
                if C.rule_matches(rl, ctx):
                    why = rl.get("why", "")
                    cc = rl.get("costCentre") or ""
                    if rl.get("bucket"):
                        stage_id = stage_by_name.get(rl["bucket"], 99)
                    elif rl.get("stage") is not None:
                        stage_id = rl["stage"]
                    elif cc in stage_by_name:
                        stage_id = stage_by_name[cc]
                    break

            # party + order from the chain of exact numbers (name first), else party names
            party, order = "", ""
            ranked = sorted(((v[:2], kt, key) for (kt, key), v in links.items() if kt in DOC_KEYS and v[3] == "high"), reverse=True)
            for _, kt, key in ranked:
                if not party:
                    party = chain.party((kt, key))
                if not order:
                    order = chain.order((kt, key))
                if party and order:
                    break
            if not party:
                pl = sorted(((v[:2], key) for (kt, key), v in links.items() if kt in ("party", "supplier") and v[3] != "low"), reverse=True)
                party = pl[0][1] if pl else ""
            dup_of = va[3] if va and va[2].lower().startswith("extra") and va[3] and va[3].lower() != k else ""
            decision = va[5] if va else ""
            try:
                sz = int(size)
            except ValueError:
                sz = 0
            files_batch.append((fid, path, share, name, ext, sz, mod_dt.isoformat(sep=" ") if mod_dt else "", company, shared,
                                doctype, fy, party, stage_id, cc, order, dup_of, decision, why, (sc[4] if sc else "Not read")))
            for (kt, key), v in links.items():
                links_batch.append((fid, kt, key, C.LEVELS.get(kt, kt), f"{v[2]}: {v[4]}", v[3], stage_id))
            kept[company] += 1

            # ---- tender kit library
            if not dup_of:
                for cat in kit_cats:
                    ok = bool(cat.get("name_rx") and cat["name_rx"].search(N))
                    if not ok and cat.get("docType_rx") and cat["docType_rx"].search(pdt or ""):
                        ok = not cat.get("path_rx") or bool(cat["path_rx"].search(P))
                    if ok and cat.get("needKeys") and not ({kt for kt, _ in links} & set(cat["needKeys"])):
                        ok = False
                    if ok:
                        attrs = C.product_attrs(N + " " + folder.split("\\", 4)[-1]) if cat.get("productSpecific") else {}
                        kit_batch.append((fid, cat["section"], cat["id"], cat["label"], C.product_label(attrs), json.dumps(attrs),
                                          party, fy, mod_dt.date().isoformat() if mod_dt else "", C.valid_upto(N), order))
                        break
            # ---- tender format library
            if ext in fmt_ext and sl in fmt_shares and fmt_path.search(folder):
                for ft in fmt_types:
                    if ft["name_rx"].search(N):
                        fmt_batch.append((fid, ft["id"], ft["label"], 1 if ft.get("commercial") else 0))
                        break
            if len(files_batch) >= 20000:
                flush()
    flush()
    st.close()
    log(f"  done: {n_in:,} files read, {fid:,} LPI files kept")

    # ------------------------------------------------------------------ keys, stages, tenders
    log("writing keys, stages, tenders ...")
    rows = []
    with_parent = set()
    for kt, k, pt, pk, rel in R.edges:
        rows.append((kt, k, pt, pk, rel, C.LEVELS.get(kt, kt)))
        with_parent.add((kt, k))
    for kt, ks in R.keys.items():
        for k in ks:
            if (kt, k) not in with_parent:
                rows.append((kt, k, None, None, None, C.LEVELS.get(kt, kt)))
    db.executemany("INSERT INTO keys VALUES (?,?,?,?,?,?)", rows)
    db.executemany("INSERT INTO key_party VALUES (?,?,?)", [(kt, k, p) for (kt, k), p in R.party_of.items()])
    info_rows = []
    for (kt, k), inf in R.info.items():
        items = inf.get("items") or ([inf["item"]] if inf.get("item") else [])
        info_rows.append((kt, k, inf.get("date", ""), json.dumps(sorted(set(i for i in items if i))[:30]), inf.get("value") or 0,
                          inf.get("partyOrder", "")))
    db.executemany("INSERT INTO key_info VALUES (?,?,?,?,?,?)", info_rows)
    db.executemany("INSERT INTO stages VALUES (?,?,?,?)", [(s["id"], s["code"], s["name"], s["kind"]) for s in stages])
    trows = []
    for t in R.tenders.values():
        items = []
        if t.get("tm"):
            seen = {}
            for it in R.tender_items.get(t["tm"], []):  # one line per item code (latest quotation wins)
                seen[it["item_code"] or it["item_name"]] = it
            items = list(seen.values())[:40]
        trows.append((t["tkey"], t.get("tm", ""), t.get("refNo", ""), t.get("refKey", ""), t.get("org", ""), t.get("desc", ""),
                      t.get("execDesc", ""), t.get("type", ""), t.get("dueDate", ""), t.get("submitted", ""), t.get("emd", ""),
                      t.get("bg", ""), t.get("bgExpiry", ""), t.get("docket", ""), json.dumps(items), t.get("source", ""),
                      t.get("decision", ""), t.get("participated", ""), t.get("loiPo", "")))
    db.executemany("INSERT INTO tenders VALUES (" + ",".join("?" * 19) + ")", trows)
    meta = {"built": _dt.datetime.now().isoformat(timespec="seconds"), "files_in": n_in, "files_kept": fid,
            "refs": R.counts, "scan_sources": scan_counts, "validation_rows": val_rows}
    db.executemany("INSERT INTO meta VALUES (?,?)", [(k, json.dumps(v)) for k, v in meta.items()])
    log("indexing ...")
    db.executescript(INDEXES)
    db.commit()

    # ------------------------------------------------------------------ summary.csv
    summary = []
    summary.append(("input", "files in all_files.csv", n_in))
    summary.append(("input", "LPI files kept", fid))
    for c, n in kept.most_common():
        summary.append(("kept by company basis", c, n))
    for r_, n in excluded.most_common():
        summary.append(("excluded", r_, n))
    for r_, n in unmapped.most_common():
        summary.append(("unmapped (not LPI-tied, count only)", r_, n))
    for lvl, n in db.execute("SELECT level, COUNT(DISTINCT fileId) FROM link_rows WHERE confidence IN ('high','medium') GROUP BY level"):
        summary.append(("files mapped per level (high+medium)", lvl, n))
    for kt, conf, n in db.execute("SELECT keyType, confidence, COUNT(DISTINCT fileId) FROM link_rows GROUP BY keyType, confidence ORDER BY keyType"):
        summary.append(("files per key type / confidence", f"{kt} / {conf}", n))
    for how, n in db.execute("SELECT matchedBy, COUNT(*) FROM link_rows GROUP BY matchedBy ORDER BY 2 DESC"):
        summary.append(("links by match method", how, n))
    n_nolink = db.execute("SELECT COUNT(*) FROM files WHERE id NOT IN (SELECT fileId FROM link_rows WHERE confidence IN ('high','medium'))").fetchone()[0]
    summary.append(("mapping", "LPI files with no high/medium number or party link", n_nolink))
    for sid, sname, n in db.execute("SELECT s.id, s.name, COUNT(f.id) FROM stages s LEFT JOIN files f ON f.stage = s.id GROUP BY s.id ORDER BY s.id"):
        summary.append(("files per stage", f"{sid:02d} {sname}", n))
    unk = db.execute("SELECT COUNT(*) FROM files WHERE stage = 99").fetchone()[0]
    summary.append(("files per stage", "share with unknown stage (%)", round(100.0 * unk / max(fid, 1), 1)))
    for cc, n in db.execute("SELECT costCentre, COUNT(*) FROM files WHERE costCentre <> '' GROUP BY costCentre ORDER BY 2 DESC"):
        summary.append(("files per cost centre", cc, n))
    for dt, n in db.execute("SELECT CASE WHEN docType = '' THEN '(not read)' ELSE docType END, COUNT(*) FROM files GROUP BY 1 ORDER BY 2 DESC LIMIT 40"):
        summary.append(("files per doc type (top 40)", dt, n))
    for s_, n in db.execute("SELECT share, COUNT(*) FROM files GROUP BY share ORDER BY 2 DESC"):
        summary.append(("files per share", s_, n))
    for s_, n in db.execute("SELECT CASE WHEN sharedWith = '' THEN '(Laser only)' ELSE 'shared with ' || sharedWith END, COUNT(*) FROM files GROUP BY 1 ORDER BY 2 DESC LIMIT 15"):
        summary.append(("shared with other group company", s_, n))
    # tender kit
    tdy = today.isoformat()
    soon = (today + _dt.timedelta(days=int(kit_rules.get("expiringDays", 30)))).isoformat()
    cat_counts = dict(((c, s), n) for c, s, n in db.execute("SELECT category, section, COUNT(*) FROM kit GROUP BY 1, 2"))
    for cat in kit_rules["categories"]:
        n = cat_counts.get((cat["id"], cat["section"]), 0)
        summary.append(("tender kit per category", f"{cat['section']} / {cat['label']}", n))
        if n == 0:
            summary.append(("tender kit: categories with nothing found", f"{cat['section']} / {cat['label']}", 0))
    exp = db.execute("SELECT COUNT(*) FROM kit WHERE validUpto <> '' AND validUpto < ?", (tdy,)).fetchone()[0]
    expg = db.execute("SELECT COUNT(*) FROM kit WHERE validUpto >= ? AND validUpto <= ?", (tdy, soon)).fetchone()[0]
    withv = db.execute("SELECT COUNT(*) FROM kit WHERE validUpto <> ''").fetchone()[0]
    summary += [("tender kit validity", "with a valid-upto date in the name", withv), ("tender kit validity", "expired", exp),
                ("tender kit validity", "expiring within 30 days", expg)]
    for ft, lbl, n in db.execute("SELECT formatType, label, COUNT(*) FROM formats GROUP BY 1, 2 ORDER BY 3 DESC"):
        summary.append(("tender format files per type", lbl, n))
    summary.append(("reference data", "tenders (ERP + dashboard)", len(R.tenders)))
    for k_, v in R.counts.items():
        summary.append(("reference data rows", k_, v))
    db.close()
    for attempt in range(40):  # the LAN service opens the index per request; retry until no request holds it
        try:
            os.replace(tmp_db, out_db)
            break
        except PermissionError:
            if attempt == 39:
                raise
            time.sleep(3)
    with open(os.path.join(os.path.dirname(out_db), "summary.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["section", "item", "count"])
        w.writerows(summary)
    if not keep_stage:
        try:
            os.remove(stage_path)
        except OSError:
            pass
    log(f"built {out_db} in {time.time() - t0:.0f}s")
    return dict(meta, excluded=dict(excluded), unmapped=dict(unmapped))


SCHEMA = """
CREATE TABLE files (id INTEGER PRIMARY KEY, path TEXT, share TEXT, name TEXT, ext TEXT, size INTEGER, modified TEXT,
    company TEXT, sharedWith TEXT, docType TEXT, fy TEXT, party TEXT, stage INTEGER, costCentre TEXT, orderKey TEXT,
    dupOf TEXT, decision TEXT, stageRule TEXT, readStatus TEXT);
CREATE TABLE link_rows (fileId INTEGER, keyType TEXT, key TEXT, level TEXT, matchedBy TEXT, confidence TEXT, stage INTEGER);
CREATE VIEW links AS SELECT f.path AS path, l.keyType, l.key, l.level, l.matchedBy, l.confidence, l.stage, f.costCentre, l.fileId
    FROM link_rows l JOIN files f ON f.id = l.fileId;
CREATE TABLE keys (keyType TEXT, key TEXT, parentKeyType TEXT, parentKey TEXT, rel TEXT, level TEXT);
CREATE TABLE key_party (keyType TEXT, key TEXT, party TEXT);
CREATE TABLE key_info (keyType TEXT, key TEXT, date TEXT, items TEXT, value REAL, partyOrder TEXT);
CREATE TABLE stages (id INTEGER PRIMARY KEY, code TEXT, name TEXT, kind TEXT);
CREATE TABLE kit (fileId INTEGER, section TEXT, category TEXT, label TEXT, product TEXT, attrs TEXT, customer TEXT, fy TEXT,
    issueDate TEXT, validUpto TEXT, orderKey TEXT);
CREATE TABLE formats (fileId INTEGER, formatType TEXT, label TEXT, commercial INTEGER);
CREATE TABLE tenders (tkey TEXT PRIMARY KEY, tm TEXT, refNo TEXT, refKey TEXT, org TEXT, desc TEXT, execDesc TEXT, type TEXT,
    dueDate TEXT, submitted TEXT, emd TEXT, bg TEXT, bgExpiry TEXT, docket TEXT, items TEXT, source TEXT, decision TEXT,
    participated TEXT, loiPo TEXT);
CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT);
"""

INDEXES = """
CREATE INDEX ix_files_path ON files(path);
CREATE INDEX ix_files_party ON files(party);
CREATE INDEX ix_files_stage ON files(stage, party);
CREATE INDEX ix_files_order ON files(orderKey);
CREATE INDEX ix_files_name ON files(name COLLATE NOCASE);
CREATE INDEX ix_links_key ON link_rows(key, keyType);
CREATE INDEX ix_links_file ON link_rows(fileId);
CREATE INDEX ix_keys_key ON keys(key);
CREATE INDEX ix_keys_parent ON keys(parentKey);
CREATE INDEX ix_keyparty ON key_party(key);
CREATE INDEX ix_keyinfo ON key_info(key);
CREATE INDEX ix_kit_cat ON kit(category, section);
CREATE INDEX ix_kit_file ON kit(fileId);
CREATE INDEX ix_formats_file ON formats(fileId);
CREATE INDEX ix_tenders_ref ON tenders(refKey);
CREATE INDEX ix_tenders_tm ON tenders(tm);
"""
