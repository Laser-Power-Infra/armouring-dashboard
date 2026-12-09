"""GTP as Word (.docx) in our issue format: A4, letterhead line 'LASER POWER & INFRA LIMITED' (red, Cambria), title,
table SL No | Description | UoM | Parameters, page number in the footer (_work/format/gtp_layouts.json _common.letterhead).
Written with the standard library (zipfile) - no extra package. Sources stay in the .xlsx / sources csv."""
from __future__ import annotations

import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

from .common import COMPANY
from .values import TBC

CT = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>"""
RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""
DOC_RELS = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rIdF1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>"""
W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
FOOTER = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr {W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">{escape(COMPANY)} - Page </w:t></w:r>
<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>"""


def _run(text, bold=False, size=18, color=None, font=None):
    rpr = ""
    if font:
        rpr += f'<w:rFonts w:ascii="{font}" w:hAnsi="{font}"/>'
    if bold:
        rpr += "<w:b/>"
    if color:
        rpr += f'<w:color w:val="{color}"/>'
    rpr += f'<w:sz w:val="{size}"/>'
    parts = str(text).split("\n")
    out = ""
    for i, p in enumerate(parts):
        if i:
            out += f"<w:r><w:rPr>{rpr}</w:rPr><w:br/></w:r>"
        out += f'<w:r><w:rPr>{rpr}</w:rPr><w:t xml:space="preserve">{escape(p)}</w:t></w:r>'
    return out


def _p(text, bold=False, size=18, align=None, color=None, font=None):
    ppr = f'<w:pPr><w:spacing w:after="40"/>{f"<w:jc w:val={chr(34)}{align}{chr(34)}/>" if align else ""}</w:pPr>'
    return f"<w:p>{ppr}{_run(text, bold, size, color, font)}</w:p>"


def _cell(text, w, bold=False, shade=None, color=None):
    sh = f'<w:shd w:val="clear" w:color="auto" w:fill="{shade}"/>' if shade else ""
    return (f'<w:tc><w:tcPr><w:tcW w:w="{w}" w:type="dxa"/>{sh}</w:tcPr>'
            f'<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>{_run(text, bold, 17, color)}</w:p></w:tc>')


def write(path: Path, title: str, size_row: str, header: dict, rows: list[dict], footer: list[str]) -> None:
    widths = (800, 4300, 1000, 3500)
    body = _p(COMPANY.upper(), True, 32, "center", "C00000", "Cambria")
    body += _p(title, True, 22, "center") + _p(size_row, True, 20, "center")
    for k, v in header.items():
        body += _p(f"{k}: {v}", k == "Status", 16, None, "C00000" if k == "Status" else None)
    borders = "".join(f'<w:{b} w:val="single" w:sz="4" w:space="0" w:color="000000"/>' for b in ("top", "left", "bottom", "right", "insideH", "insideV"))
    tbl = f'<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/><w:tblBorders>{borders}</w:tblBorders></w:tblPr><w:tblGrid>'
    tbl += "".join(f'<w:gridCol w:w="{w}"/>' for w in widths) + "</w:tblGrid>"
    tbl += '<w:tr><w:trPr><w:tblHeader/></w:trPr>' + "".join(_cell(h, w, True, "D9E1F2") for h, w in zip(("SL No", "Description", "UoM", "Parameters"), widths)) + "</w:tr>"
    for r in rows:
        v = str(r.get("value", ""))
        tbl += "<w:tr>" + _cell(r.get("sl", ""), widths[0], r.get("section")) + _cell(r.get("particular", ""), widths[1], r.get("section")) + \
               _cell(r.get("unit", ""), widths[2]) + _cell(v, widths[3], False, "FFF2CC" if v.startswith(TBC) else None, "C00000" if v.startswith(TBC) else None) + "</w:tr>"
    tbl += "</w:tbl>"
    body += tbl
    for line in footer:
        body += _p(line, line.isupper(), 16)
    sect = ('<w:sectPr><w:footerReference w:type="default" r:id="rIdF1"/><w:pgSz w:w="11906" w:h="16838"/>'
            '<w:pgMar w:top="1000" w:right="900" w:bottom="1000" w:left="1100" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr>')
    doc = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document {W}><w:body>{body}{sect}</w:body></w:document>'
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", CT)
        z.writestr("_rels/.rels", RELS)
        z.writestr("word/_rels/document.xml.rels", DOC_RELS)
        z.writestr("word/document.xml", doc)
        z.writestr("word/footer1.xml", FOOTER)
