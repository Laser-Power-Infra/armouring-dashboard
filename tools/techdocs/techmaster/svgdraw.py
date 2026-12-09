"""SVG drawing helpers (mm units, A3 landscape sheets) and the LPI title block. PDF via PyMuPDF when available."""
from __future__ import annotations

import html
import math

A3 = (420.0, 297.0)


def esc(s) -> str:
    return html.escape(str(s if s is not None else ""), quote=True)


class Svg:
    def __init__(self, w: float = A3[0], h: float = A3[1]):
        self.w, self.h = w, h
        self.parts: list[str] = []

    def add(self, s: str) -> None:
        self.parts.append(s)

    def line(self, x1, y1, x2, y2, sw=0.25, col="#000", dash: str | None = None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.add(f'<line x1="{x1:.3f}" y1="{y1:.3f}" x2="{x2:.3f}" y2="{y2:.3f}" stroke="{col}" stroke-width="{sw}"{d}/>')

    def rect(self, x, y, w, h, sw=0.3, fill="none", col="#000"):
        self.add(f'<rect x="{x:.3f}" y="{y:.3f}" width="{w:.3f}" height="{h:.3f}" fill="{fill}" stroke="{col}" stroke-width="{sw}"/>')

    def circle(self, cx, cy, r, fill="none", sw=0.2, col="#000"):
        self.add(f'<circle cx="{cx:.3f}" cy="{cy:.3f}" r="{max(r, 0.01):.3f}" fill="{fill}" stroke="{col}" stroke-width="{sw}"/>')

    def ring(self, cx, cy, r_in, r_out, fill, sw=0.15, col="#000"):
        # annulus as an even-odd path
        p = (f"M {cx + r_out:.3f} {cy:.3f} A {r_out:.3f} {r_out:.3f} 0 1 0 {cx - r_out:.3f} {cy:.3f} A {r_out:.3f} {r_out:.3f} 0 1 0 {cx + r_out:.3f} {cy:.3f} Z "
             f"M {cx + r_in:.3f} {cy:.3f} A {r_in:.3f} {r_in:.3f} 0 1 1 {cx - r_in:.3f} {cy:.3f} A {r_in:.3f} {r_in:.3f} 0 1 1 {cx + r_in:.3f} {cy:.3f} Z")
        self.add(f'<path d="{p}" fill="{fill}" fill-rule="evenodd" stroke="{col}" stroke-width="{sw}"/>')

    def text(self, x, y, s, size=2.5, anchor="start", bold=False, col="#000", italic=False):
        w = ' font-weight="bold"' if bold else ""
        it = ' font-style="italic"' if italic else ""
        self.add(f'<text x="{x:.3f}" y="{y:.3f}" font-family="Arial, Helvetica, sans-serif" font-size="{size}" text-anchor="{anchor}" fill="{col}"{w}{it}>{esc(s)}</text>')

    def wrap(self, x, y, s, width_mm, size=2.2, lh=None, **kw) -> float:
        """Simple word wrap; returns y after the last line."""
        lh = lh or size * 1.25
        maxc = max(8, int(width_mm / (size * 0.52)))
        words, line = str(s).split(), ""
        for wd in words:
            if len(line) + len(wd) + 1 > maxc and line:
                self.text(x, y, line, size, **kw)
                y += lh
                line = wd
            else:
                line = (line + " " + wd).strip()
        if line:
            self.text(x, y, line, size, **kw)
            y += lh
        return y

    def arrow(self, x1, y1, x2, y2, sw=0.2):
        self.line(x1, y1, x2, y2, sw)
        a = math.atan2(y2 - y1, x2 - x1)
        for s in (-1, 1):
            self.line(x2, y2, x2 - 2.2 * math.cos(a + s * 0.35), y2 - 2.2 * math.sin(a + s * 0.35), sw)

    def dim_h(self, x1, x2, y, label, size=2.2):
        self.arrow((x1 + x2) / 2, y, x1, y)
        self.arrow((x1 + x2) / 2, y, x2, y)
        self.text((x1 + x2) / 2, y - 1.0, label, size, "middle")

    def render(self) -> str:
        return (f'<?xml version="1.0" encoding="UTF-8"?>\n'
                f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}mm" height="{self.h}mm" viewBox="0 0 {self.w} {self.h}">\n'
                f'<rect x="0" y="0" width="{self.w}" height="{self.h}" fill="#fff"/>\n' + "\n".join(self.parts) + "\n</svg>\n")


def border(s: Svg, margin: float = 10.0) -> None:
    s.rect(margin, margin, s.w - 2 * margin, s.h - 2 * margin, 0.6)
    s.rect(margin + 2, margin + 2, s.w - 2 * margin - 4, s.h - 2 * margin - 4, 0.2)


def title_block(s: Svg, f: dict, x: float | None = None, y: float | None = None, w: float = 180.0) -> tuple[float, float]:
    """LPI title block, bottom-right. f keys: company, address, title, item, item_code, utility, drg_no, rev, date,
    scale, units, sheet, status, notes. Returns (x, y) of its top-left corner."""
    rows = [
        ("", f.get("company", ""), 7.0, True),
        ("", f.get("address", ""), 5.0, False),
        ("TITLE", f.get("title", ""), 8.0, True),
        ("ITEM", f.get("item", ""), 7.0, False),
        ("ERP CODE", f.get("item_code", ""), 5.0, False),
        ("CUSTOMER / UTILITY", f.get("utility", ""), 6.0, False),
    ]
    h = sum(r[2] for r in rows) + 6.0 + 12.0 + 6.0
    x = x if x is not None else s.w - 12 - w
    y = y if y is not None else s.h - 12 - h
    s.rect(x, y, w, h, 0.5)
    cy = y
    for lab, val, hh, bold in rows:
        s.line(x, cy + hh, x + w, cy + hh, 0.25)
        if lab:
            s.text(x + 1.5, cy + 3.0, lab, 1.8, col="#444")
            s.wrap(x + 32, cy + 3.6, val, w - 34, 2.6 if bold else 2.3, bold=bold)
            s.line(x + 30, cy, x + 30, cy + hh, 0.2)
        else:
            s.text(x + w / 2, cy + hh / 2 + 1.4, val, 4.0 if bold else 2.0, "middle", bold=bold)
        cy += hh
    # drawing no / rev / date / scale / sheet
    cells = [("DRG. NO.", f.get("drg_no", ""), 0.42), ("REV", f.get("rev", "R0"), 0.1), ("DATE", f.get("date", ""), 0.18),
             ("SCALE", f.get("scale", ""), 0.15), ("SHEET", f.get("sheet", "1 OF 1"), 0.15)]
    cx = x
    for lab, val, frac in cells:
        cw = w * frac
        s.rect(cx, cy, cw, 6.0, 0.2)
        s.text(cx + 1, cy + 2.0, lab, 1.6, col="#444")
        s.text(cx + 1, cy + 5.0, val, 2.2, bold=(lab == "DRG. NO."))
        cx += cw
    cy += 6.0
    cx = x
    for lab in ("PREPARED BY", "CHECKED BY", "APPROVED BY"):
        s.rect(cx, cy, w / 3, 12.0, 0.2)
        s.text(cx + 1, cy + 2.2, lab, 1.6, col="#444")
        s.text(cx + 1, cy + 10.6, "Name / Sign / Date", 1.5, col="#999")
        cx += w / 3
    cy += 12.0
    s.rect(x, cy, w, 6.0, 0.2)
    s.text(x + 1.5, cy + 2.6, f.get("units", "ALL DIMENSIONS ARE IN mm UNLESS OTHERWISE STATED"), 1.9)
    s.text(x + 1.5, cy + 5.2, f.get("status", ""), 1.9, bold=True, col="#b00")
    return x, y


def to_pdf(svg_text: str, pdf_path) -> bool:
    try:
        import fitz  # PyMuPDF (already installed; no new dependency)
    except ImportError:
        return False
    try:
        src = fitz.open(stream=svg_text.encode("utf8"), filetype="svg")
        pdf = fitz.open("pdf", src.convert_to_pdf())
        pdf.save(str(pdf_path))
        return True
    except Exception:
        return False
