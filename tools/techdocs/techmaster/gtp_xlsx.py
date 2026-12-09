"""GTP workbook in our layout (SL No | Description | UoM | Parameters) + a Source column and a Sources sheet.

TO CONFIRM values are shown in red on yellow. Nothing is marked approved: the status line says Draft.
"""
from __future__ import annotations

from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.page import PageMargins

from .values import LEVELS, TBC

THIN = Side(style="thin", color="000000")
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
YELLOW = PatternFill("solid", fgColor="FFF2CC")
GREY = PatternFill("solid", fgColor="EDEDED")
HEAD = PatternFill("solid", fgColor="D9E1F2")


def write(path: Path, title: str, header: dict, rows: list[dict], sources_rows: list[dict], footer: list[str], extra_title: str = "") -> None:
    """rows: [{'sl','particular','unit','value','level','source','section'(bool)}]"""
    wb = Workbook()
    ws = wb.active
    ws.title = "GTP"
    widths = {"A": 7, "B": 58, "C": 11, "D": 46, "E": 9, "F": 70}
    for k, v in widths.items():
        ws.column_dimensions[k].width = v
    r = 1
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
    ws.cell(r, 1, title).font = Font(bold=True, size=12)
    ws.cell(r, 1).alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[r].height = 30
    r += 1
    for k, v in header.items():
        ws.cell(r, 1, k).font = Font(bold=True, size=9)
        ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4)
        ws.cell(r, 2, v).font = Font(size=9, bold=(k == "Status"), color=("C00000" if k == "Status" else "000000"))
        ws.cell(r, 2).alignment = Alignment(wrap_text=True, vertical="top")
        r += 1
    if extra_title:
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
        ws.cell(r, 1, extra_title).font = Font(bold=True, size=10)
        ws.cell(r, 1).alignment = Alignment(horizontal="center")
        r += 1
    hdr = ["SL No", "Description", "UoM", "Parameters", "Src level", "Source (document / sheet row / IS clause)"]
    for c, h in enumerate(hdr, 1):
        cell = ws.cell(r, c, h)
        cell.font = Font(bold=True, size=10)
        cell.fill = HEAD if c <= 4 else GREY
        cell.border = BOX
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    head_row = r
    r += 1
    for row in rows:
        vals = [row.get("sl", ""), row.get("particular", ""), row.get("unit", ""), row.get("value", ""),
                row.get("level", ""), row.get("source", "")]
        for c, v in enumerate(vals, 1):
            cell = ws.cell(r, c, v)
            cell.border = BOX
            cell.alignment = Alignment(vertical="top", wrap_text=True, horizontal="center" if c in (1, 3, 5) else "left")
            cell.font = Font(size=9 if c <= 4 else 8, bold=bool(row.get("section")) and c <= 2,
                             color=("C00000" if (c == 4 and str(v).startswith(TBC)) else ("595959" if c > 4 else "000000")))
            if c == 4 and str(v).startswith(TBC):
                cell.fill = YELLOW
            if c > 4:
                cell.fill = GREY
        r += 1
    r += 1
    for line in footer:
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=4)
        ws.cell(r, 1, line).font = Font(size=9, bold=line.isupper())
        ws.cell(r, 1).alignment = Alignment(wrap_text=True)
        r += 1
    ws.print_title_rows = f"{head_row}:{head_row}"
    ws.print_area = f"A1:D{r}"
    ws.page_setup.orientation = "portrait"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_margins = PageMargins(left=0.5, right=0.4, top=0.5, bottom=0.5)
    ws.freeze_panes = ws.cell(head_row + 1, 1)

    s2 = wb.create_sheet("Sources")
    cols = ["key", "particular", "value", "unit", "level", "level meaning", "source", "note"]
    for c, h in enumerate(cols, 1):
        s2.cell(1, c, h).font = Font(bold=True)
        s2.cell(1, c).fill = HEAD
    for i, sr in enumerate(sources_rows, 2):
        for c, k in enumerate(cols, 1):
            v = LEVELS.get(sr.get("level", ""), "") if k == "level meaning" else sr.get(k, "")
            s2.cell(i, c, v)
    for k, w in zip("ABCDEFGH", (28, 44, 30, 8, 7, 38, 90, 50)):
        s2.column_dimensions[k].width = w
    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)
