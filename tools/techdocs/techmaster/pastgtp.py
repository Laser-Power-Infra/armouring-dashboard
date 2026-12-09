"""Read values out of our past GTPs (xlsx / xls / docx / pdf) - read-only, cached locally.

Each parsed file gives a list of 'columns' (one per item the GTP covers):
  {"sheet", "col", "header", "cores", "size", "kv", "code_name", "values": {key: [raw, cellref]}}
"""
from __future__ import annotations

import hashlib
import json
import re
import warnings
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

from .common import WORK, server_path
from .keys import canonical, label_of, section_of

warnings.filterwarnings("ignore")
CACHE = WORK / "pastgtp_parsed"
SIZE_RX = re.compile(r"(\d+(?:\.\d+)?)\s*(?:C|CORE|CR)\s*[X×\*]\s*(\d+(?:\.\d+)?)", re.I)
SIZE_RX2 = re.compile(r"(\d+(?:\.\d+)?)\s*[X×\*]\s*(\d+(?:\.\d+)?)\s*(?:SQ|MM|SQMM)", re.I)
KV_RX = re.compile(r"(\d+(?:\.\d+)?)\s*(?:/\s*(\d+(?:\.\d+)?))?\s*K\.?V", re.I)
CODE_NAMES = ["squirrel", "weasel", "rabbit", "raccoon", "racoon", "dog", "wolf", "lynx", "panther", "zebra", "moose", "bersimis",
              "coyote", "tiger", "kundah", "lapwing", "mink", "ant", "gnat", "spider", "deer", "elk", "camel", "goat", "sheep"]


def _sizes(text: str):
    m = SIZE_RX.search(text) or SIZE_RX2.search(text)
    if not m:
        return None, None
    return float(m.group(1)), float(m.group(2))


def _kv(text: str):
    m = KV_RX.search(text)
    if not m:
        return None
    return float(m.group(2) or m.group(1))


def _code_name(text: str):
    t = text.lower()
    for c in CODE_NAMES:
        if re.search(rf"\b{c}\b", t):
            return "raccoon" if c == "racoon" else c
    return None


def _grid_to_columns(sheet: str, grid: list[list[str]], refs: list[list[str]] | None = None) -> list[dict]:
    """grid: rows of cell strings. Find label column(s) and value columns; walk rows tracking the section."""
    if not grid:
        return []
    width = max(len(r) for r in grid)
    # label column = the column with most recognised labels
    best, best_n = 0, -1
    for c in range(min(width, 6)):
        n = 0
        for r in grid:
            t = r[c] if c < len(r) else ""
            if t and (label_of(t, None) or section_of(t)):
                n += 1
        if n > best_n:
            best, best_n = c, n
    if best_n < 5:
        return []
    lc = best
    grid = [[("" if x.strip() in (":", "-", ";") else x) for x in r] for r in grid]
    valcols = [c for c in range(lc + 1, width)
               if sum(1 for r in grid if c < len(r) and len(r[c].strip()) > 0) >= 4]
    # unit column: mostly short tokens like mm, Ohm/km
    unitcols = {c for c in valcols if sum(1 for r in grid if c < len(r) and re.fullmatch(r"\s*(mm|nos?\.?|ohm/?km|kg/km|deg\.?\s*c|kv|%|sq\.?\s*mm|amp|ka|m|mtrs?|µf/km|uf/km)\s*", r[c], re.I)) >= 3}
    valcols = [c for c in valcols if c not in unitcols]
    cols = []
    title = " ".join(" ".join(r) for r in grid[:3])
    for c in valcols:
        header = " ".join((r[c] if c < len(r) else "") for r in grid[:6])
        col = {"sheet": sheet, "col": c, "header": header.strip()[:200], "values": {}}
        section = None
        for i, r in enumerate(grid):
            lab = " ".join(x for x in r[max(0, lc - 1):lc + 1] if x).strip()
            if not lab:
                continue
            val = r[c].strip() if c < len(r) else ""
            cell = r[lc] if lc < len(r) else ""
            sec = section_of(cell) if cell.strip() else section_of(lab)
            if sec and (not val or len(val) < 2):
                section = sec
                continue
            if sec and label_of(r[lc], None) is None:
                section = sec
            key = canonical(section, label_of(r[lc] if lc < len(r) else lab, section))
            if key and key.endswith((".thickness_nom", ".thickness_min")):
                if re.search(r"\bmin", val, re.I):
                    key = key.rsplit(".", 1)[0] + ".thickness_min"
                elif re.search(r"\bnom", val, re.I):
                    key = key.rsplit(".", 1)[0] + ".thickness_nom"
            if key and val and key not in col["values"]:
                ref = refs[i][c] if refs else f"r{i + 1}c{c + 1}"
                col["values"][key] = [val[:300], ref]
        cs = col["values"].get("cores_size", [""])[0] + " " + header + " " + sheet
        col["cores"], col["size"] = _sizes(cs)
        col["kv"] = _kv(col["values"].get("voltage_grade", [""])[0] + " " + header + " " + sheet + " " + title)
        col["code_name"] = _code_name(cs + " " + title)
        if len(col["values"]) >= 5:
            cols.append(col)
    return cols


def _read_xlsx(p: str) -> list[dict]:
    import openpyxl
    wb = openpyxl.load_workbook(p, data_only=True, read_only=True)
    out = []
    for ws in wb.worksheets:
        grid, refs = [], []
        for row in ws.iter_rows(max_row=400, max_col=30):
            grid.append([("" if c.value is None else str(c.value)).strip() for c in row])
            refs.append([getattr(c, "coordinate", "") for c in row])
        out += _grid_to_columns(ws.title, grid, refs)
    return out


def _read_xls(p: str) -> list[dict]:
    import xlrd
    wb = xlrd.open_workbook(p)
    out = []
    for sh in wb.sheets():
        grid = [[str(sh.cell_value(r, c)).strip() for c in range(min(sh.ncols, 30))] for r in range(min(sh.nrows, 400))]
        out += _grid_to_columns(sh.name, grid)
    return out


W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def _read_docx(p: str) -> list[dict]:
    with zipfile.ZipFile(p) as z:
        root = ET.fromstring(z.read("word/document.xml"))
    out = []
    for ti, tbl in enumerate(root.iter(W_NS + "tbl")):
        grid = []
        for tr in tbl.iter(W_NS + "tr"):
            row = []
            for tc in tr.findall(W_NS + "tc"):
                row.append(" ".join("".join(t.text or "" for t in p_.iter(W_NS + "t")) for p_ in tc.iter(W_NS + "p")).strip())
            grid.append(row)
        out += _grid_to_columns(f"table{ti + 1}", grid)
    return out


def _read_pdf(p: str) -> list[dict]:
    import fitz
    doc = fitz.open(p)
    grid = []
    for pno, page in enumerate(doc):
        if pno > 25:
            break
        words = page.get_text("words")
        lines: dict[int, list] = {}
        for w in words:
            lines.setdefault(round(w[1] / 4), []).append(w)
        for y in sorted(lines):
            ws = sorted(lines[y], key=lambda w: w[0])
            # split into cells where the horizontal gap is large
            cells, cur, lastx = [], [], None
            for w in ws:
                if lastx is not None and w[0] - lastx > 14:
                    cells.append(" ".join(cur)); cur = []
                cur.append(w[4]); lastx = w[2]
            if cur:
                cells.append(" ".join(cur))
            grid.append(cells)
    # pdf rows: label is the longest leading text cell, value the last cell
    norm = []
    for r in grid:
        if len(r) >= 2:
            norm.append([" ".join(r[:-1]), r[-1]])
        elif r:
            norm.append([r[0], ""])
    return _grid_to_columns("pdf", norm)


def parse_file(path: str) -> list[dict]:
    CACHE.mkdir(parents=True, exist_ok=True)
    h = hashlib.sha1(path.lower().encode()).hexdigest()[:16]
    cf = CACHE / f"{h}.json"
    if cf.exists():
        return json.loads(cf.read_text(encoding="utf8"))["columns"]
    p = server_path(path)
    ext = Path(p).suffix.lower()
    cols: list[dict] = []
    err = ""
    try:
        if ext == ".xlsx":
            cols = _read_xlsx(p)
        elif ext == ".xls":
            cols = _read_xls(p)
        elif ext == ".docx":
            cols = _read_docx(p)
        elif ext == ".pdf":
            cols = _read_pdf(p)
    except Exception as e:  # unreadable file: recorded, never fatal
        err = f"{type(e).__name__}: {e}"[:200]
    cf.write_text(json.dumps({"path": path, "error": err, "columns": cols}), encoding="utf8")
    return cols
