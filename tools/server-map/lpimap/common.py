"""Shared rules: document-number patterns, normalisation, FY, product attributes, rule-file loading. Stdlib only."""
import datetime as _dt
import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_DIR = os.path.join(os.path.dirname(HERE), "config")

# ---------------------------------------------------------------- levels (Company -> ... -> Invoice; supplies side)
LEVELS = {
    "party": "Party / utility",
    "tender": "Tender", "tender_ref": "Tender", "bg": "Tender",
    "enquiry": "Enquiry", "docket": "Enquiry",
    "quotation": "Quotation",
    "contract": "Sales contract", "party_po": "Sales contract",
    "mc": "MC",
    "prod_order": "Production order",
    "offer": "Offer / inspection", "inspection": "Offer / inspection",
    "di": "DI",
    "invoice": "Invoice / LR / FO", "freight_order": "Invoice / LR / FO",
    "vendor_po": "Supplies: vendor PO", "grn": "Supplies: GRN", "supplier": "Supplies: supplier",
}
LEVEL_ORDER = ["Party / utility", "Tender", "Enquiry", "Quotation", "Sales contract", "MC", "Production order",
               "Offer / inspection", "DI", "Invoice / LR / FO", "Supplies: vendor PO", "Supplies: GRN", "Supplies: supplier"]
KEY_STAGE = {"tender": 0, "tender_ref": 0, "bg": 0, "enquiry": 1, "docket": 1, "quotation": 2, "contract": 3,
             "party_po": 3, "mc": 4, "prod_order": 5, "offer": 8, "inspection": 10, "di": 12, "invoice": 15,
             "freight_order": 15}

# ---------------------------------------------------------------- ERP document-number series (LPI)
# (keyType, regex body, width of the running number for the canonical form; 0 = keep as integer)
_SEP = r"[ _]?-[ _]?|[ _]"
SERIES = [
    ("tender", r"TM\d{2}Y", 5),
    ("quotation", r"L[QTGB]\d{2}[0-9NODY]", 5),
    ("contract", r"(?:S[1-5]|RC|SD|SR)\d{2}Y", 5),
    ("mc", r"(?:L[1-9]|SP)\d{2}Y", 5),
    ("prod_order", r"P[137]\d{2}Y", 5),
    ("offer", r"O1\d{2}Y", 0),
    ("di", r"D1\d{2}Y", 0),
    ("invoice", r"L[PE]\d{2}Y", 5),
    ("freight_order", r"F[PR]\d{2}[YD]", 5),
    ("vendor_po", r"P[CVFEBTWIU]\d{2}[YNOD0-9]", 5),
    ("grn", r"G[12]\d{2}[0-9A-Z]", 5),
]
_SERIES_RX = [(kt, re.compile(r"(?<![A-Z0-9])(" + body + r")(?:" + _SEP + r")(\d{%d,5})(?![0-9])" % (1 if w == 0 else 3)), w)
              for kt, body, w in SERIES]  # offers / DIs run from 1 (O126Y-7), the 5-digit series from 001
RX_ENQUIRY = re.compile(r"(?<![A-Z0-9])(E\d{3}[0-9NOD]\d{2})[ _]?-[ _]?(\d{3})(?![0-9])")
RX_INSPECTION = re.compile(r"(?<![A-Z0-9])(S1\d{2}[0-9NOD]\d{2})-(\d{1,3})(?![0-9])")
RX_DOCKET = re.compile(r"(?<![A-Z0-9])ENQ[ _.-]{0,2}(?:NO[ _.-]{0,2})?(\d{4,5})(?:[ _-]+(\d{2})[ _-]+(\d{2}))?(?![0-9])")
RX_GEM = re.compile(r"(?<![A-Z0-9])GEM[ _/.-]{1,3}(20\d{2})[ _/.-]{1,3}([A-Z])[ _/.-]{1,3}(\d{5,8})(?![0-9])")
# other group companies' series seen on the server (used only as an exclusion hint for files with no readable content)
RX_OTHER_SERIES = re.compile(r"(?<![A-Z0-9])(?:UD|GD|O2)\d{2}Y[ _]?-[ _]?\d{3,5}(?![0-9])")
RX_OTHER_NAME = re.compile(r"(?<![A-Z])(?:UIC|U\.I\.C|G\.?\s?M\.?\s?DALUI|DALUI|CEE ?BUILD|CEEBILD|DAILMER)(?![A-Z])")
RX_LPI_NAME = re.compile(r"LASER\s*POWER|(?<![A-Z])LPI(?:PL|L)?(?![A-Z])|LASER[ _-]?CABLE")


def canon(keytype, prefix, number):
    prefix = prefix.upper()
    if keytype in ("offer", "di"):
        return f"{prefix}-{int(number)}"
    width = dict((k, w) for k, _, w in SERIES).get(keytype, 5)
    return f"{prefix}-{int(number):0{width}d}"


def find_doc_numbers(text_upper):
    """All ERP-style document numbers in an upper-case string -> list of (keyType, canonicalKey, start)."""
    out = []
    for kt, rx, _ in _SERIES_RX:
        for m in rx.finditer(text_upper):
            out.append((kt, canon(kt, m.group(1), m.group(2)), m.start()))
    for m in RX_ENQUIRY.finditer(text_upper):
        out.append(("enquiry", f"{m.group(1)}-{int(m.group(2)):03d}", m.start()))
    for m in RX_INSPECTION.finditer(text_upper):
        out.append(("inspection", f"{m.group(1)}-{int(m.group(2))}", m.start()))
    for m in RX_DOCKET.finditer(text_upper):
        out.append(("docket", f"ENQ-{int(m.group(1))}", m.start()))
    for m in RX_GEM.finditer(text_upper):
        out.append(("tender_ref", f"GEM/{m.group(1)}/{m.group(2)}/{m.group(3)}", m.start()))
    return out


def norm_doc_no(v):
    """A reference-data document number -> canonical key (or None). Accepts 'L126Y-00183(3.195)' style values."""
    if v is None:
        return None
    s = str(v).upper().strip()
    if not s:
        return None
    hits = find_doc_numbers(s)
    return hits[0][1] if hits else None


def doc_numbers_in(v):
    return [k for _, k, _ in find_doc_numbers(str(v or "").upper())]


# ---------------------------------------------------------------- tokens / phrases
RX_TOKEN = re.compile(r"[A-Z0-9]+")


def tokens(s):
    return RX_TOKEN.findall(str(s or "").upper())


def ref_tokens(ref):
    """Tender ref / party PO no. -> token tuple used for matching in paths (prefix words such as 'NIT No.' dropped)."""
    s = str(ref or "").upper().strip()
    if not s:
        return ()
    gem = RX_GEM.search(s)
    if gem:
        return ("GEM", gem.group(1), gem.group(2), gem.group(3))
    s = re.sub(r"^\W*(TENDER\s+ENQUIRY\s+NO|TENDER\s+NO|NIT\s+NO|IFB\s+NO|TS\s+NO|RFX\s+NO|NIT|PO\s+NO|LOA\s+NO)[.:\s-]*", "", s)
    s = re.split(r"\s+\(|\(|\s+-\s+|\s+DT\.?\s|\s+DATED\s", s)[0]
    return tuple(tokens(s))


def ref_key(ref):
    t = ref_tokens(ref)
    return "/".join(t) if t else ""


REF_COMMON = {"PO", "NO", "DT", "DTD", "LOA", "LOI", "DATED", "REF", "THE", "AND", "FOR", "LOT", "WO", "ORDER", "NIT", "TENDER",
              "BID", "GEM", "DATE", "AMD", "AMENDMENT", "REV", "SL", "SR"}


def ref_confidence(tok):
    """How safe a token sequence is to match in a path: 'high', 'medium' or None (too generic, e.g. '08/2026')."""
    if not tok:
        return None
    year = lambda t: t.isdigit() and (len(t) == 4 and t[:2] in ("19", "20") or len(t) <= 2)
    distinctive = [t for t in tok if (t.isdigit() and len(t) >= 5) or
                   (not t.isdigit() and len(t) >= 3 and t not in REF_COMMON and not year(t))]
    if not distinctive:
        return None
    joined = "".join(tok)
    digits = sum(c.isdigit() for c in joined)
    if len(tok) == 1:
        t = tok[0]
        if t.isdigit():
            return "high" if len(t) >= 10 else "medium" if len(t) >= 8 else None
        return "medium" if digits >= 4 and len(t) >= 8 else None
    if digits >= 6 and len(joined) >= 10:
        return "high"
    if digits >= 2 and len(joined) >= 8:
        return "medium"
    return None


# ---------------------------------------------------------------- party names
SUFFIX = {"LTD", "LIMITED", "PVT", "PRIVATE", "CO", "COMPANY", "MS", "M", "S", "THE", "AND", "OF", "INC", "LLP", "CORP"}
GENERIC = {"INDIA", "POWER", "ELECTRIC", "ELECTRICALS", "ELECTRICITY", "INFRA", "INFRASTRUCTURE", "PROJECTS", "PROJECT",
           "ENTERPRISES", "ENTERPRISE", "INDUSTRIES", "TRADERS", "CABLES", "CABLE", "ENGINEERING", "WORKS", "SERVICES",
           "SOLUTIONS", "CONSTRUCTION", "CONSTRUCTIONS", "RAILWAY", "RAILWAYS", "STATE", "BOARD", "CORPORATION", "LASER",
           "NEW", "GROUP", "STEEL", "METAL", "METALS", "TECH", "GLOBAL", "INTERNATIONAL", "TRADING", "SALES"}
SELF = re.compile(r"LASER\s*POWER")


def party_tokens(name):
    t = [x for x in tokens(str(name or "").replace("&", " AND ")) if x not in SUFFIX]
    return tuple(t)


def party_display(name):
    return re.sub(r"\s+", " ", str(name or "").strip().strip(".")).upper()


def party_phrase_ok(tok):
    """A party name is matched in paths only when it is specific enough."""
    if not tok:
        return False
    specific = [t for t in tok if t not in GENERIC and not t.isdigit() and len(t) >= 3]
    if len(tok) == 1:
        return len(tok[0]) >= 6 and tok[0] not in GENERIC
    return bool(specific) and len("".join(tok)) >= 8


def acronyms(name):
    """'BHARAT HEAVY ELECTRICALS LIMITED (BHEL)' -> {'BHEL'}; also initials with / without the legal suffix."""
    s = str(name or "").upper()
    out = set(re.findall(r"\(([A-Z]{3,10})\)", s))
    words = [w for w in tokens(re.sub(r"\(.*?\)", " ", s).replace("&", " ")) if not w.isdigit()]
    if len(words) >= 3:
        full = "".join(w[0] for w in words if w not in ("OF", "THE", "AND", "M", "S", "MS"))
        out.add(full)
        trimmed = [w for w in words if w not in ("LIMITED", "LTD", "PVT", "PRIVATE", "OF", "THE", "AND", "M", "S", "MS")]
        out.add("".join(w[0] for w in trimmed))
    return {a for a in out if 4 <= len(a) <= 10}


# ---------------------------------------------------------------- FY / dates
def fy_from_yy(yy):
    y = int(yy)
    return f"20{y:02d}-{(y + 1) % 100:02d}"


RX_FY = re.compile(r"(?<!\d)(20\d{2})\s*[-_/]\s*(\d{2}|20\d{2})(?!\d)|(?<![\dA-Z])(\d{2})\s*[-_]\s*(\d{2})(?![\dA-Z])")


def fy_from_path(p):
    for m in RX_FY.finditer(p):
        if m.group(1):
            a, b = int(m.group(1)), int(m.group(2)) % 100
            if (a + 1) % 100 == b and 2005 <= a <= 2030:
                return f"{a}-{b:02d}"
        else:
            a, b = int(m.group(3)), int(m.group(4))
            if (a + 1) % 100 == b and 5 <= a <= 30:
                return f"20{a:02d}-{b:02d}"
    return ""


def fy_from_date(d):
    if not d:
        return ""
    y, m = d.year, d.month
    s = y if m >= 4 else y - 1
    return f"{s}-{(s + 1) % 100:02d}"


def parse_scan_time(s):
    """'14-04-2026 05:06:51 PM' (all_files.csv) -> datetime or None."""
    for fmt in ("%d-%m-%Y %I:%M:%S %p", "%d-%m-%Y %H:%M:%S", "%Y-%m-%d %H:%M:%S"):
        try:
            return _dt.datetime.strptime(s.strip(), fmt)
        except (ValueError, AttributeError):
            pass
    return None


MONTHS = {m: i for i, m in enumerate(["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], 1)}


def parse_any_date(v):
    """Reference-data dates: '21-dec-2018', '2026-07-28 00:00:00', ISO, Sheets serial -> 'yyyy-mm-dd' or ''."""
    if v is None or v == "":
        return ""
    if isinstance(v, (int, float)) and 20000 < v < 80000:
        return (_dt.date(1899, 12, 30) + _dt.timedelta(days=int(v))).isoformat()
    s = str(v).strip()
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"
    m = re.match(r"(\d{1,2})[-/. ]([A-Za-z]{3})[A-Za-z]*[-/. ](\d{2,4})", s)
    if m and m.group(2).upper() in MONTHS:
        y = int(m.group(3))
        y = y + 2000 if y < 100 else y
        try:
            return _dt.date(y, MONTHS[m.group(2).upper()], int(m.group(1))).isoformat()
        except ValueError:
            return ""
    m = re.match(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$", s)
    if m:
        y = int(m.group(3))
        y = y + 2000 if y < 100 else y
        try:
            return _dt.date(y, int(m.group(2)), int(m.group(1))).isoformat()
        except ValueError:
            return ""
    return ""


RX_VALID = re.compile(r"(?:VALID(?:ITY)?|EXPIR(?:Y|ES|ING)|EXP\.?|TILL|UPTO|UP TO)\s*(?:UP\s*TO|UPTO|TILL|UNTIL|ON|DATE|DT\.?)?\s*[:\-_ ]*"
                      r"(\d{1,2}[-./_ ](?:\d{1,2}|[A-Z]{3,9})[-./_ ]\d{2,4}|(?:[A-Z]{3,9})[-._ ]?\d{4}|20\d{2})")


def valid_upto(name_upper):
    m = RX_VALID.search(name_upper)
    if not m:
        return ""
    s = m.group(1).replace("_", "-").replace(" ", "-")
    d = parse_any_date(s)
    if d:
        return d
    m2 = re.match(r"([A-Z]{3})[A-Z]*-?(\d{4})$", s)
    if m2 and m2.group(1) in MONTHS:
        y, mo = int(m2.group(2)), MONTHS[m2.group(1)]
        nxt = _dt.date(y + (mo == 12), mo % 12 + 1, 1)
        return (nxt - _dt.timedelta(days=1)).isoformat()
    if re.match(r"20\d{2}$", s):
        return f"{s}-12-31"
    return ""


# ---------------------------------------------------------------- product attributes (cables / conductors)
CONDUCTOR_CODES = ["SQUIRREL", "WEASEL", "RABBIT", "RACCOON", "DOG", "WOLF", "LYNX", "PANTHER", "ZEBRA", "MOOSE", "BEAR",
                   "GOAT", "DEER", "ELK", "KUNDAH", "BERSIMIS", "LAPWING", "MINK", "FERRET", "GOPHER", "OTTER", "HYENA",
                   "LEOPARD", "TIGER", "LION", "CAMEL", "MULE", "SHEEP", "ANTELOPE", "BISON", "COYOTE", "COUGAR"]
RX_CORE = re.compile(r"(?<![\d.])(\d{1,2}(?:\.\d)?)\s*(?:C|CORE|CORES|CR)?\s*[X\*]\s*(\d{1,4}(?:\.\d{1,2})?)\s*(?:SQ\.?\s*MM|SQMM|MM2|MM|SQ)?")
RX_KV = re.compile(r"(?<![\d.])(\d{1,3}(?:\.\d{1,2})?)\s*/?\s*(?:\d{1,3}(?:\.\d)?\s*)?KV(?![A-Z])")
FAMILIES = [("ACSR", r"ACSR"), ("AAAC", r"AAAC"), ("AL59", r"AL\s*59"), ("HTLS", r"HTLS"), ("AB CABLE", r"\bL?T?\s*AB\s*CABLE|\bABC\b|AERIAL\s*BUNCH"),
            ("CONTROL", r"CONTROL"), ("QUAD", r"QUAD"), ("SIGNALLING", r"SIGNAL"), ("JELLY FILLED", r"JELLY|JFTC"),
            ("INSTRUMENTATION", r"INSTRUMENT"), ("OPTICAL FIBRE", r"OFC|OPTICAL"), ("SOLAR", r"SOLAR"),
            ("HT POWER", r"\bHT\b|(?<!\d)(?:11|22|33|66|110|132)\s*KV"), ("LT POWER", r"\bLT\b|1\.1\s*KV"), ("SERVICE WIRE", r"SERVICE|HOUSE\s*WIR")]
RX_FAMILIES = [(n, re.compile(p)) for n, p in FAMILIES]


def product_attrs(text_upper):
    """-> dict with cores, size, metal, insulation, kv, family, code (any may be missing)."""
    t = text_upper
    a = {}
    m = RX_CORE.search(t)
    if m:
        cores, size = m.group(1), m.group(2)
        try:
            if 0 < float(cores) <= 61 and 0 < float(size) <= 1200:
                a["cores"] = cores.rstrip("0").rstrip(".") if "." in cores else cores
                a["size"] = size.rstrip("0").rstrip(".") if "." in size else size
        except ValueError:
            pass
    if re.search(r"(?<![A-Z])(?:AL|ALU|ALUMINIUM|ALUMINUM)(?![A-Z])", t):
        a["metal"] = "AL"
    elif re.search(r"(?<![A-Z])(?:CU|COPPER)(?![A-Z])", t):
        a["metal"] = "CU"
    if "XLPE" in t:
        a["insulation"] = "XLPE"
    elif "PVC" in t:
        a["insulation"] = "PVC"
    m = RX_KV.search(t)
    if m:
        a["kv"] = m.group(1)
    for code in CONDUCTOR_CODES:
        if re.search(r"(?<![A-Z])" + code + r"(?![A-Z])", t):
            a["code"] = code
            break
    for n, rx in RX_FAMILIES:
        if rx.search(t):
            a["family"] = n
            break
    return a


def product_label(a):
    parts = []
    if a.get("cores") and a.get("size"):
        parts.append(f"{a['cores']}C x {a['size']} sq mm")
    for k in ("metal", "insulation"):
        if a.get(k):
            parts.append(a[k])
    if a.get("kv"):
        parts.append(f"{a['kv']} kV")
    if a.get("code"):
        parts.append(a["code"])
    if a.get("family") and a.get("family") not in parts:
        parts.append(a["family"])
    return ", ".join(parts)


def product_score(want, have):
    """How well a document's product attributes fit a tender item's (0 = unrelated)."""
    if not want or not have:
        return 0
    s = 0
    if want.get("family") and want.get("family") == have.get("family"):
        s += 3
    if want.get("code") and want.get("code") == have.get("code"):
        s += 5
    if want.get("size") and want.get("size") == have.get("size"):
        s += 3
    if want.get("cores") and want.get("cores") == have.get("cores"):
        s += 2
    for k in ("metal", "insulation"):
        if want.get(k) and want.get(k) == have.get(k):
            s += 1
    if want.get("kv") and want.get("kv") == have.get("kv"):
        s += 2
    for k in ("metal", "insulation", "family"):  # a clear mismatch (AL vs CU, XLPE vs PVC) halves the score
        if want.get(k) and have.get(k) and want.get(k) != have.get(k):
            s //= 2
    return s


# ---------------------------------------------------------------- rule files
def load_json(name, config_dir=None):
    with open(os.path.join(config_dir or CONFIG_DIR, name), encoding="utf-8") as f:
        return json.load(f)


def compile_rules(rules):
    """Pre-compiles the regex fields ('name', 'folder', 'path', 'docType', 'anyDocType') of an ordered rule list."""
    out = []
    for r in rules:
        c = dict(r)
        for f in ("name", "folder", "path", "docType", "anyDocType", "notName", "notPath"):
            if r.get(f):
                c[f + "_rx"] = re.compile(r[f], re.I)
        out.append(c)
    return out


def rule_matches(rule, ctx):
    """ctx: name, folder, path, share, ext, docType, primaryDocType, nameKeys (set), folderKeys (set), company."""
    for f, key in (("name", "name"), ("folder", "folder"), ("path", "path")):
        rx = rule.get(f + "_rx")
        if rx and not rx.search(ctx[key]):
            return False
    if rule.get("notName_rx") and rule["notName_rx"].search(ctx["name"]):
        return False
    if rule.get("notPath_rx") and rule["notPath_rx"].search(ctx["path"]):
        return False
    if rule.get("docType_rx") and not rule["docType_rx"].search(ctx["primaryDocType"] or ""):
        return False
    if rule.get("anyDocType_rx") and not rule["anyDocType_rx"].search(ctx["docType"] or ""):
        return False
    if rule.get("share") and ctx["share"].lower() not in [s.lower() for s in rule["share"]]:
        return False
    if rule.get("notShare") and ctx["share"].lower() in [s.lower() for s in rule["notShare"]]:
        return False
    if rule.get("ext") and ctx["ext"] not in rule["ext"]:
        return False
    if rule.get("nameKeys") and not (set(rule["nameKeys"]) & ctx["nameKeys"]):
        return False
    if rule.get("folderKeys") and not (set(rule["folderKeys"]) & ctx["folderKeys"]):
        return False
    if rule.get("anyKeys") and not (set(rule["anyKeys"]) & (ctx["nameKeys"] | ctx["folderKeys"])):
        return False
    if rule.get("noKeys") and (set(rule["noKeys"]) & (ctx["nameKeys"] | ctx["folderKeys"])):
        return False
    return True


# content_classify.py document types (compound values such as 'Purchase Order / Tax Invoice' are split on these names)
KNOWN_DOCTYPES = [
    "Purchase Order", "Work Order", "Sales Order / Order Acceptance", "Letter of Intent / Award", "Tax Invoice",
    "Proforma Invoice", "Credit / Debit Note", "Delivery Challan", "E-way Bill", "Lorry Receipt / Transport",
    "Quotation / Offer", "Enquiry / RFQ", "Tender / NIT / BOQ", "Performance / Completion Certificate", "Type Test Report",
    "Routine / Acceptance Test Report", "Inspection Call / Certificate / MDCC", "GTP / Technical Specification",
    "Drawing / Drawing Approval", "Contract / Agreement", "Bank Guarantee", "Letter of Credit", "Bank Statement / Advice",
    "Insurance Policy / Claim", "GST Return / GST Document", "TDS / Income Tax", "Audit / Financial Statements",
    "Ledger / Accounts Working", "ROC / Statutory (CS)", "Licence / Certificate (BIS/ISO/Registration)",
    "Notice / Show Cause / Legal", "Indent / Material Requisition", "BOM / Costing", "Price List / Catalogue",
    "Salary / HR Document", "CV / Resume", "Letter / Correspondence", "Other / unclassified"]
_KNOWN_SORTED = sorted(KNOWN_DOCTYPES, key=len, reverse=True)


def primary_doctype(dt):
    dt = (dt or "").strip()
    for k in _KNOWN_SORTED:
        if dt.startswith(k):
            return k
    return dt
