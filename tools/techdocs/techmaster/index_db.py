"""MASTER index: tech_master.csv + tech_master.sqlite with plain tables (utility, item, document, value, source,
comparison) so the office app can import it later."""
from __future__ import annotations

import csv
import sqlite3
from pathlib import Path

SCHEMA = """
CREATE TABLE utility (utility_key TEXT PRIMARY KEY, names TEXT, item_count INTEGER);
CREATE TABLE item (item_id INTEGER PRIMARY KEY, utility_key TEXT, item_code TEXT, item_name TEXT, family TEXT,
  quotation_nos TEXT, quotation_dates TEXT, latest_quotation_date TEXT, enquiry_nos TEXT, dockets TEXT, folder TEXT,
  status TEXT, to_confirm_count INTEGER, major_count INTEGER, minor_count INTEGER, drum TEXT, bom TEXT);
CREATE TABLE document (doc_id INTEGER PRIMARY KEY, item_id INTEGER, kind TEXT, path TEXT, format TEXT, created TEXT);
CREATE TABLE source (source_id INTEGER PRIMARY KEY, level TEXT, level_name TEXT, reference TEXT UNIQUE);
CREATE TABLE value (value_id INTEGER PRIMARY KEY, item_id INTEGER, key TEXT, particular TEXT, value TEXT, unit TEXT,
  level TEXT, source_id INTEGER, note TEXT);
CREATE TABLE comparison (cmp_id INTEGER PRIMARY KEY, utility_key TEXT, item_code TEXT, item_name TEXT, particular TEXT,
  standard_value TEXT, standard_source TEXT, sent_value TEXT, sent_file TEXT, sent_ref TEXT, sent_date TEXT,
  difference TEXT, severity TEXT, rule TEXT, evidence TEXT);
"""

ITEM_CSV_COLS = ["utility", "item_code", "item_name", "family", "quotation_nos", "quotation_dates", "latest_quotation_date",
                 "enquiry_nos", "dockets", "folder", "gtp_file", "csd_file", "dd_file", "sources_file", "status",
                 "to_confirm_count", "major_count", "minor_count", "drum", "bom"]


def write(out_root: Path, items: list[dict], utilities: dict[str, list[str]], comparisons: list[dict], level_names: dict) -> None:
    db = out_root / "tech_master.sqlite"
    tmp = db.with_suffix(".sqlite.tmp")
    if tmp.exists():
        tmp.unlink()
    con = sqlite3.connect(tmp)
    con.executescript(SCHEMA)
    src_ids: dict[str, int] = {}

    def sid(level: str, ref: str) -> int:
        k = f"{level}|{ref}"
        if k not in src_ids:
            cur = con.execute("INSERT OR IGNORE INTO source(level, level_name, reference) VALUES (?,?,?)", (level, level_names.get(level, level), k))
            src_ids[k] = cur.lastrowid or con.execute("SELECT source_id FROM source WHERE reference=?", (k,)).fetchone()[0]
        return src_ids[k]

    counts: dict[str, int] = {}
    for it in items:
        counts[it["utility"]] = counts.get(it["utility"], 0) + 1
    for u, names in utilities.items():
        con.execute("INSERT INTO utility VALUES (?,?,?)", (u, " | ".join(names), counts.get(u, 0)))
    for it in items:
        cur = con.execute(
            "INSERT INTO item(utility_key,item_code,item_name,family,quotation_nos,quotation_dates,latest_quotation_date,enquiry_nos,dockets,folder,status,to_confirm_count,major_count,minor_count,drum,bom) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (it["utility"], it["item_code"], it["item_name"], it["family"], it["quotation_nos"], it["quotation_dates"], it["latest_quotation_date"],
             it["enquiry_nos"], it["dockets"], it["folder"], it["status"], it["to_confirm_count"], it["major_count"], it["minor_count"], it["drum"], it["bom"]))
        iid = cur.lastrowid
        for kind in ("gtp_file", "csd_file", "dd_file", "sources_file"):
            for p in str(it.get(kind, "")).split(" ; "):
                if p:
                    con.execute("INSERT INTO document(item_id,kind,path,format,created) VALUES (?,?,?,?,?)",
                                (iid, kind.replace("_file", "").upper(), p, Path(p).suffix.lstrip("."), it.get("created", "")))
        for v in it["values"]:
            con.execute("INSERT INTO value(item_id,key,particular,value,unit,level,source_id,note) VALUES (?,?,?,?,?,?,?,?)",
                        (iid, v["key"], v["particular"], v["value"], v["unit"], v["level"], sid(v["level"], v["source"]), v.get("note", "")))
    for c in comparisons:
        con.execute("INSERT INTO comparison(utility_key,item_code,item_name,particular,standard_value,standard_source,sent_value,sent_file,sent_ref,sent_date,difference,severity,rule,evidence) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    tuple(c.get(k, "") for k in ("utility", "item_code", "item_name", "particular", "standard_value", "standard_source", "sent_value",
                                                  "sent_file", "sent_ref", "sent_date", "difference", "severity", "rule", "evidence")))
    con.commit()
    con.close()
    if db.exists():
        db.unlink()
    tmp.rename(db)
    with open(out_root / "tech_master.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.DictWriter(fh, ITEM_CSV_COLS, extrasaction="ignore")
        w.writeheader()
        for it in items:
            w.writerow(it)
