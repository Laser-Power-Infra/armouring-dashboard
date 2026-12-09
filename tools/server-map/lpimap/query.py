"""Read-only queries on lpi_document_map.sqlite used by the LAN service and the bid pack."""
import datetime as _dt
import json
import sqlite3
from collections import defaultdict

from . import common as C

STAGE_ORDER_KINDS = ("stage", "costCentre", "company", "unknown")


def connect(db_path):
    """Read-only connection (mode=ro): the service can never change the index."""
    uri = "file:" + db_path.replace("\\", "/") + "?mode=ro"
    con = sqlite3.connect(uri, uri=True, check_same_thread=False)
    con.row_factory = sqlite3.Row
    return con


def resolve_key(con, raw):
    """User input -> list of (keyType, key) present in the index (keys table or links)."""
    s = (raw or "").strip()
    if not s:
        return []
    cands = []
    for kt, k, _ in C.find_doc_numbers(s.upper()):
        cands.append(k)
    rk = C.ref_key(s)
    if rk:
        cands.append(rk)
    cands.append(s.upper())
    cands.append(s)
    out = []
    for k in dict.fromkeys(cands):
        rows = con.execute("SELECT DISTINCT keyType FROM keys WHERE key = ?", (k,)).fetchall()
        rows += con.execute("SELECT DISTINCT keyType FROM link_rows WHERE key = ? LIMIT 5", (k,)).fetchall()
        for r in rows:
            if (r[0], k) not in out:
                out.append((r[0], k))
        if out:
            break
    return out


def chain(con, start, limit=400):
    """All numbers in the chain of `start` (list of (keyType, key)): alias group, every ancestor (up the levels) and every
    descendant (down the levels). Siblings reached only through a shared ancestor are not included."""
    def neighbours(node, direction):
        kt, k = node
        res = []
        if direction in ("up", "alias"):
            for r in con.execute("SELECT parentKeyType, parentKey, rel FROM keys WHERE keyType = ? AND key = ? AND parentKey IS NOT NULL", node):
                if (r[2] == "alias") == (direction == "alias"):
                    res.append((r[0], r[1]))
        if direction in ("down", "alias"):
            for r in con.execute("SELECT keyType, key, rel FROM keys WHERE parentKeyType = ? AND parentKey = ?", node):
                if (r[2] == "alias") == (direction == "alias"):
                    res.append((r[0], r[1]))
        return res

    def alias_group(nodes):
        seen, todo = set(nodes), list(nodes)
        while todo and len(seen) < limit:
            n = todo.pop()
            for m in neighbours(n, "alias"):
                if m not in seen:
                    seen.add(m)
                    todo.append(m)
        return seen

    base = alias_group(start)
    result = set(base)
    for direction in ("up", "down"):
        todo = list(base)
        seen = set(base)
        while todo and len(result) < limit:
            n = todo.pop()
            for m in neighbours(n, direction):
                for g in alias_group([m]):
                    if g not in seen:
                        seen.add(g)
                        result.add(g)
                        todo.append(g)
    return sorted(result, key=lambda x: (C.KEY_STAGE.get(x[0], 50), x[1]))


def docs_for_keys(con, keys, min_conf=("high", "medium"), limit=5000):
    """Files linked to any of the keys -> list of dict rows (with the matched key), duplicates folded into their master."""
    if not keys:
        return []
    out, seen = [], {}
    q = ("SELECT f.*, l.keyType AS lkt, l.key AS lkey, l.matchedBy, l.confidence FROM link_rows l JOIN files f ON f.id = l.fileId "
         "WHERE l.key = ? AND l.keyType = ? AND l.confidence IN (%s) LIMIT ?" % ",".join("?" * len(min_conf)))
    for kt, k in keys:
        for r in con.execute(q, (k, kt, *min_conf, limit)):
            d = dict(r)
            if d["id"] in seen:
                seen[d["id"]]["keys"].append(f"{d['lkt']} {d['lkey']}")
                continue
            d["keys"] = [f"{d['lkt']} {d['lkey']}"]
            seen[d["id"]] = d
            out.append(d)
    masters = {d["path"].lower(): d for d in out if not d["dupOf"]}
    final = []
    for d in out:
        if d["dupOf"] and d["dupOf"].lower() in masters:
            masters[d["dupOf"].lower()].setdefault("copies", 0)
            masters[d["dupOf"].lower()]["copies"] += 1
            continue
        final.append(d)
    return final


def stages(con):
    return [dict(r) for r in con.execute("SELECT * FROM stages ORDER BY CASE kind WHEN 'stage' THEN 0 WHEN 'costCentre' THEN 1 "
                                         "WHEN 'company' THEN 2 ELSE 3 END, id")]


def group_by_stage(con, docs):
    st = stages(con)
    order = {s["id"]: i for i, s in enumerate(st)}
    names = {s["id"]: s["name"] for s in st}
    groups = defaultdict(list)
    for d in docs:
        groups[d["stage"]].append(d)
    res = []
    for sid in sorted(groups, key=lambda x: order.get(x, 999)):
        items = sorted(groups[sid], key=lambda d: d["modified"] or "", reverse=True)
        res.append((sid, names.get(sid, str(sid)), items))
    return res


def key_party(con, keys):
    for kt, k in keys:
        r = con.execute("SELECT party FROM key_party WHERE key = ? AND keyType = ?", (k, kt)).fetchone()
        if r:
            return r[0]
    return ""


# --------------------------------------------------------------------------------------------- tenders
def find_tender(con, ref):
    s = (ref or "").strip()
    if not s:
        return None
    r = con.execute("SELECT * FROM tenders WHERE tkey = ? OR tm = ?", (s.upper(), s.upper())).fetchone()
    if not r:
        k = C.norm_doc_no(s)
        if k:
            r = con.execute("SELECT * FROM tenders WHERE tm = ?", (k,)).fetchone()
    if not r:
        rk = C.ref_key(s[4:] if s.upper().startswith("REF:") else s)
        if rk:
            r = con.execute("SELECT * FROM tenders WHERE refKey = ?", (rk,)).fetchone()
    if not r:
        return None
    t = dict(r)
    t["items"] = json.loads(t["items"] or "[]")
    return t


def tender_keys(t):
    keys = []
    if t.get("tm"):
        keys.append(("tender", t["tm"]))
    if t.get("refKey"):
        keys.append(("tender_ref", t["refKey"]))
    if t.get("docket"):
        keys.append(("docket", f"ENQ-{int(t['docket'])}"))
    if t.get("bg"):
        keys.append(("bg", "/".join(C.tokens(t["bg"]))))
    return keys


def item_name(i):
    return i.get("item_name", "") if isinstance(i, dict) else str(i)


def tender_items(t):
    """Item names of a tender (ERP quotation lines, then the tender description)."""
    items = [item_name(i) for i in (t.get("items") or []) if item_name(i)]
    for f in ("desc", "execDesc"):
        if t.get(f):
            items.append(t[f])
    return items


def days_left(due, today=None):
    if not due:
        return None
    today = today or _dt.date.today()
    try:
        return (_dt.date.fromisoformat(due[:10]) - today).days
    except ValueError:
        return None
