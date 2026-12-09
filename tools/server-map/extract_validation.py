r"""
Extracts the earlier review decisions from "Validation Sheets - FINAL\Validate - *.xlsx" (sheet "Files") into one compact
CSV the index builder reads: path (\\fileserver\<share>\<folder>\<name>), company as corrected in column F, personal flag
(column I), duplicate status (L), copy kept (M), suggested action (O), decision (P).  Read-only on the sheets.

Run:  python -I extract_validation.py "<server_242>\Validation Sheets - FINAL" "<LPI_Document_Map>\work\validation.csv"
"""
import csv
import os
import re
import sys
import time


def share_of(instr_rows, fname):
    for r in instr_rows:
        if r and isinstance(r[0], str) and r[0].startswith("Server folder:"):
            return r[0].split("\\\\fileserver\\", 1)[-1].strip()
    m = re.match(r"Validate - (.+?)(?: - part \d+ of \d+)?\.xlsx$", fname)
    return m.group(1) if m else ""


def main(src, out):
    import openpyxl
    os.makedirs(os.path.dirname(out), exist_ok=True)
    files = sorted(f for f in os.listdir(src) if f.startswith("Validate - ") and f.endswith(".xlsx"))
    t0 = time.time()
    n = 0
    with open(out, "w", newline="", encoding="utf-8") as fo:
        w = csv.writer(fo)
        w.writerow(["path", "company", "personal", "dup", "kept", "suggest", "decision"])
        for fn in files:
            wb = openpyxl.load_workbook(os.path.join(src, fn), read_only=True)
            share = share_of(list(wb["Instructions"].iter_rows(max_row=3, values_only=True)), fn)
            ws = wb["Files"]
            head = None
            for row in ws.iter_rows(values_only=True):
                if head is None:
                    head = [str(h or "") for h in row]
                    continue
                if not row or row[1] is None:
                    continue
                folder = str(row[0] or "").strip().strip("\\")
                if folder in ("(root)", ".", "\\"):
                    folder = ""
                path = "\\\\fileserver\\" + share + ("\\" + folder if folder else "") + "\\" + str(row[1])
                g = lambda i: "" if len(row) <= i or row[i] is None else str(row[i]).strip()
                w.writerow([path, g(5), g(8), g(11), g(12), g(14), g(15)])
                n += 1
            wb.close()
            print(f"{fn}: total {n:,} rows, {time.time() - t0:.0f}s", flush=True)
    print("DONE", n)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
