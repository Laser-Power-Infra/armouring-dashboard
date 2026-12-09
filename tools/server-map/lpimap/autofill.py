"""
Deterministic autofill of tender formats (stdlib only). Originals are never changed: the caller gives the bytes of the
original and receives new bytes plus a fill report.

  .docx  -> text of each paragraph (word/document.xml, headers, footers) is searched for placeholders ("<Name of bidder>",
            "[Tender No.]") and for labels followed by a blank ("Name of bidder: ________", "M/s ……"); the blank is replaced.
  .xlsx  -> the same on xl/sharedStrings.xml.
  other  -> (.pdf / .doc / .xls ...) an answer sheet (.docx) listing every field of the format type with its value.

Unknown values stay blank and are listed "to fill". The optional AI step (ai_suggest) is OFF unless service_config.json
says ai_enabled = true, and even then only the format's own text and company_profile fields may be sent.
"""
import datetime as _dt
import html
import io
import re
import zipfile

BLANK = r"(?:_{3,}|\.{4,}|…+|(?:[ \t]*[.…][ \t]*){4,}|\[[ \t]*\]|\([ \t]*\))"
RX_BLANK = re.compile(BLANK)
RX_P = re.compile(r"<w:p[ >].*?</w:p>", re.S)
RX_T = re.compile(r"(<w:t(?: [^>]*)?>)(.*?)(</w:t>)", re.S)
RX_SI = re.compile(r"<si>.*?</si>", re.S)
RX_SI_T = re.compile(r"(<t(?: [^>]*)?>)(.*?)(</t>)", re.S)
# Standing rule (Puja, 16/23-Nov-26): the company name in every filled format is "Laser Power & Infra Limited", never "Pvt. Ltd."
COMPANY_NAME = "Laser Power & Infra Limited"
RX_OLD_NAME = re.compile(r"LASER\s*POWER\s*(?:&|AND)\s*INFRA(?:STRUCTURE)?\s*(?:PVT|PRIVATE)\.?\s*(?:LTD|LIMITED)\.?", re.I)
RX_PVT = re.compile(r"(?<![A-Z])(?:PVT|PRIVATE)\.?\s*(?:LTD|LIMITED)\.?", re.I)


# ----------------------------------------------------------------------------------------------- values
def resolve_values(fields, profile, tender, today=None):
    """field id -> (value, source text). Empty value = 'to fill'."""
    today = today or _dt.date.today()

    def prof(k):
        v = profile.get(k)
        v = v.get("value") if isinstance(v, dict) else v
        return v if isinstance(v, str) else ""

    out = {}
    for fid, spec in fields.items():
        src = spec.get("source", "")
        val = ""
        if src == "today":
            val = today.strftime("%d-%m-%Y")
        elif src == "profile.bank_line":
            val = ", ".join(x for x in (prof("bank_name"), prof("bank_branch"), ("IFSC " + prof("bank_ifsc")) if prof("bank_ifsc") else "") if x)
        elif src.startswith("profile."):
            val = prof(src.split(".", 1)[1])
        elif src.startswith("tender."):
            k = src.split(".", 1)[1]
            v = (tender or {}).get(k, "")
            if isinstance(v, list):
                v = "; ".join(str(x) for x in v[:5])
            val = str(v or "")
            if k == "dueDate" and re.match(r"\d{4}-\d{2}-\d{2}$", val):
                val = f"{val[8:10]}-{val[5:7]}-{val[:4]}"
        if src == "profile.legal_name":
            val = RX_PVT.sub("Limited", val) if val else COMPANY_NAME
        out[fid] = (val.strip(), "company_profile.json" if src.startswith("profile.") else
                    ("tender reference data" if src.startswith("tender.") else "today's date" if src == "today" else src))
    return out


# ----------------------------------------------------------------------------------------------- text filling
def compile_fields(fields):
    comp = []
    for fid, spec in fields.items():
        labels = [re.compile(r"(?i)(" + lb + r")(\s*[:\-–]?\s*)(" + BLANK + r")") for lb in spec.get("labels", [])]
        phs = [re.compile(r"(?i)" + ph) for ph in spec.get("placeholders", [])]
        comp.append((fid, spec, labels, phs))
    return comp


def fill_text(text, comp, values, report, where):
    """Replaces placeholders and label-blanks in one paragraph; appends to report. Returns the new text."""
    new = text
    for fid, spec, labels, phs in comp:
        val, src = values.get(fid, ("", ""))
        for rx in phs:
            if rx.search(new):
                if val:
                    new = rx.sub(lambda m: val, new)
                report.append({"field": spec.get("label", fid), "value": val, "source": src if val else "",
                               "status": "filled" if val else "to fill", "where": where, "context": text[:80]})
        for rx in labels:
            m = rx.search(new)
            if not m:
                continue
            if val:
                new = rx.sub(lambda mm: mm.group(1) + (mm.group(2) or " ") + val, new, count=1)
            report.append({"field": spec.get("label", fid), "value": val, "source": src if val else "",
                           "status": "filled" if val else "to fill", "where": where, "context": text[:80]})
    if RX_OLD_NAME.search(new):
        new = RX_OLD_NAME.sub(COMPANY_NAME, new)
        report.append({"field": "Company name", "value": COMPANY_NAME, "source": "standing rule (never 'Pvt. Ltd.')",
                       "status": "filled", "where": where, "context": text[:80]})
    if RX_BLANK.search(new):
        for m in RX_BLANK.finditer(new):
            ctx = new[max(0, m.start() - 60):m.start()].strip()
            report.append({"field": "(unrecognised blank)", "value": "", "source": "", "status": "to fill",
                           "where": where, "context": ctx[-60:] or text[:60]})
    return new


def _fill_xml_paragraphs(xml, rx_block, rx_text, comp, values, report, where):
    def per_block(m):
        block = m.group(0)
        parts = list(rx_text.finditer(block))
        if not parts:
            return block
        text = "".join(html.unescape(p.group(2)) for p in parts)
        new = fill_text(text, comp, values, report, where)
        if new == text:
            return block
        out, last = [], 0
        for i, p in enumerate(parts):
            out.append(block[last:p.start()])
            open_tag = p.group(1)
            if i == 0:
                if "xml:space" not in open_tag:
                    open_tag = open_tag[:-1] + ' xml:space="preserve">'
                out.append(open_tag + html.escape(new, quote=False) + p.group(3))
            else:
                out.append(open_tag + p.group(3))
            last = p.end()
        out.append(block[last:])
        return "".join(out)

    return rx_block.sub(per_block, xml)


def fill_docx(data, fields, values):
    """-> (new docx bytes, report list)"""
    comp = compile_fields(fields)
    report = []
    zin = zipfile.ZipFile(io.BytesIO(data))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            raw = zin.read(item.filename)
            if re.match(r"word/(document|header\d*|footer\d*)\.xml$", item.filename):
                xml = raw.decode("utf-8")
                xml = _fill_xml_paragraphs(xml, RX_P, RX_T, comp, values, report, item.filename)
                raw = xml.encode("utf-8")
            zout.writestr(item, raw)
    return buf.getvalue(), report


def fill_xlsx(data, fields, values):
    comp = compile_fields(fields)
    report = []
    zin = zipfile.ZipFile(io.BytesIO(data))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            raw = zin.read(item.filename)
            if item.filename == "xl/sharedStrings.xml":
                xml = raw.decode("utf-8")
                xml = _fill_xml_paragraphs(xml, RX_SI, RX_SI_T, comp, values, report, "sharedStrings")
                raw = xml.encode("utf-8")
            zout.writestr(item, raw)
    return buf.getvalue(), report


def docx_text(data):
    """Plain text of a .docx (for the optional AI step and for tests)."""
    z = zipfile.ZipFile(io.BytesIO(data))
    xml = z.read("word/document.xml").decode("utf-8")
    paras = []
    for p in RX_P.finditer(xml):
        paras.append("".join(html.unescape(t.group(2)) for t in RX_T.finditer(p.group(0))))
    return "\n".join(paras)


# ----------------------------------------------------------------------------------------------- answer sheet (.docx)
def make_docx(title, rows, note=""):
    """Minimal Word document: a title, a note and a 4-column table (field, value, source, status)."""
    def para(t, bold=False):
        r = '<w:r>' + ('<w:rPr><w:b/></w:rPr>' if bold else '') + f'<w:t xml:space="preserve">{html.escape(t, quote=False)}</w:t></w:r>'
        return f"<w:p>{r}</w:p>"

    def cell(t, bold=False):
        return f'<w:tc><w:tcPr><w:tcW w:w="2400" w:type="dxa"/></w:tcPr>{para(t, bold)}</w:tc>'

    head = "<w:tr>" + "".join(cell(h, True) for h in ("Field", "Value", "Source", "Status")) + "</w:tr>"
    body = "".join("<w:tr>" + "".join(cell(str(c)) for c in r) + "</w:tr>" for r in rows)
    tbl = ('<w:tbl><w:tblPr><w:tblBorders>' + "".join(f'<w:{b} w:val="single" w:sz="4"/>' for b in ("top", "left", "bottom", "right", "insideH", "insideV"))
           + '</w:tblBorders></w:tblPr>' + head + body + '</w:tbl>')
    doc = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
           + para(title, True) + (para(note) if note else "") + tbl + '<w:sectPr/></w:body></w:document>')
    ct = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
          '<Default Extension="xml" ContentType="application/xml"/>'
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", ct)
        z.writestr("_rels/.rels", rels)
        z.writestr("word/document.xml", doc)
    return buf.getvalue()


def answer_sheet(title, field_ids, fields, values):
    rows, report = [], []
    for fid in field_ids:
        spec = fields.get(fid, {"label": fid})
        val, src = values.get(fid, ("", ""))
        rows.append((spec.get("label", fid), val or "________ (to fill)", src if val else "", "filled" if val else "to fill"))
        report.append({"field": spec.get("label", fid), "value": val, "source": src if val else "",
                       "status": "filled" if val else "to fill", "where": "answer sheet", "context": ""})
    note = ("Answer sheet: this format cannot be edited automatically (PDF / old Office file). Copy each value into the "
            "original format. Values marked 'to fill' are not known yet.")
    return make_docx(title, rows, note), report


# ----------------------------------------------------------------------------------------------- optional AI step
def ai_suggest(format_text, profile_fields, blanks, config):
    """OFF by default. With ai_enabled = false this returns [] and makes NO network call.
    If it is ever switched on, ONLY the format's own text and company_profile fields may be sent (never server documents,
    never personal data); each suggestion comes back marked 'AI – check'. No provider is wired up yet."""
    if not config or not config.get("ai_enabled"):
        return []
    # Deliberately not implemented: a provider must be approved and configured first (see README.txt, 'AI step').
    return [{"field": b.get("context", ""), "value": "", "source": "AI – check", "status": "AI – check (provider not configured)"}
            for b in blanks]


def fill_format(data, ext, fmt_type, fmt_rules, profile, tender, title, config=None, today=None):
    """-> (output bytes, output extension, report rows). Never touches the original."""
    fields = {k: v for k, v in fmt_rules["fields"].items()}
    values = resolve_values(fields, profile, tender, today)
    ext = ext.lower()
    if ext == ".docx":
        out, report = fill_docx(data, fields, values)
        out_ext = ".docx"
        text = docx_text(out)
    elif ext == ".xlsx":
        out, report = fill_xlsx(data, fields, values)
        out_ext = ".xlsx"
        text = ""
    else:
        ids = fmt_rules["typeFields"].get(fmt_type) or fmt_rules["typeFields"]["_default"]
        out, report = answer_sheet(title, ids, fields, values)
        out_ext = ".docx"
        text = ""
    blanks = [r for r in report if r["status"] == "to fill"]
    report += ai_suggest(text, {k: v for k, v in (profile or {}).items() if not k.startswith("_")}, blanks, config)
    return out, out_ext, report
