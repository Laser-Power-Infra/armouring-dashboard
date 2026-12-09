"""Tests with tiny SYNTHETIC fixtures (no real file names, parties or numbers from the server).
Run:  python -I tools/server-map/tests/test_server_map.py
"""
import csv
import datetime as dt
import io
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, ROOT)

from lpimap import autofill, bidpack, common as C  # noqa: E402
from lpimap.build import build  # noqa: E402

FS = "\\\\fileserver\\"
PARTY = "ACME POWER DISTRIBUTION COMPANY LIMITED"

FILES = [  # share, relative path, content company, personal, doc type
    ("markating", "ACME\\S499Y-00001\\LQ99Y-00001 offer.pdf", "Laser", "", "Quotation / Offer"),
    ("markating", "ACME\\S499Y-00001\\INSPECTION CALL O199Y-101.pdf", "Laser", "", "Inspection Call / Certificate / MDCC"),
    ("markating", "ACME\\S499Y-00001\\L199Y-00001 (MC).pdf", "", "", ""),
    ("railways", "LOT 1\\D199Y-55\\LP99Y-00007.pdf", "", "", ""),
    ("markating", "ACME\\PO 9900001234 ACME.pdf", "Laser", "", "Purchase Order"),
    ("tender laser", "GEM_2099_B_1234567\\NIT.pdf", "None found", "", "Tender / NIT / BOQ"),
    ("tender laser", "GEM_2099_B_1234567\\Annexure-1 Bid Form.docx", "", "", ""),
    ("tender laser", "GEM_2099_B_1234567\\Price Bid BOQ.xlsx", "", "", ""),
    ("e", "COMPANY DOCS\\ISO 9001 CERTIFICATE VALID UPTO 31.03.2098.pdf", "Laser", "", "Licence / Certificate (BIS/ISO/Registration)"),
    ("e", "COMPANY DOCS\\GST REGISTRATION CERTIFICATE PVT LTD.pdf", "Laser", "", "GST Return / GST Document"),
    ("e", "TYPE TEST\\TYPE TEST 3.5C X 150 SQ MM AL XLPE 1.1KV.pdf", "Laser", "", "Type Test Report"),
    ("e", "OTHER\\random notes.txt", "None found", "", "Other / unclassified"),
    ("e", "HR\\someone payslip.pdf", "Laser", "Yes", "Salary / HR Document"),
    ("e", "UIC - Document\\UD99Y-00001.pdf", "", "", ""),
    ("e", "Group\\ledger.xlsx", "UIC", "", "Ledger / Accounts Working"),
    ("e", "Shared\\joint letter.pdf", "Multiple: Laser + UIC", "", "Letter / Correspondence"),
    ("Users", "x\\AppData\\Local\\cache.txt", "", "", ""),
    ("ceebild", "anything.pdf", "Ceebuild", "", ""),
    ("accounts", "GRN\\G1991-00001.pdf", "", "", ""),
]

REFS = {
    "sheet_TENDER_DUMP": [{"VRNO": "TM99Y-00001", "VRDATE": "01-jan-2099", "UTILITY NAME": PARTY, "CUSTOMER NAME": PARTY,
                           "TENDER DESC": "SUPPLY OF 3.5 CORE X 150 SQ MM AL XLPE CABLE", "TENDER REFNO": "GEM/2099/B/1234567",
                           "TENDER TYPE NAME": "LT CABLE", "DUE DATE": "31-dec-2099", "BID SUBMITTED DATE": ""}],
    "sheet_QTN_DUMP": [{"QUOTATION_NO": "LQ99Y-00001", "SLNO": "1", "TENDER_VRNO": "TM99Y-00001", "ENQUIRY_NO": "", "CONTRACT_NO": "S499Y-00001",
                        "CLIENT": PARTY, "ACC_CODE": "DAC01", "ITEM_CODE": "FA0001", "ITEM_NAME": "3.5 CORE X 150 SQ. MM. AL/ARM (XLPE)"}],
    "sheet_CONT_DUMP": [{"CONTRACT_NO": "S499Y-00001", "SLNO": "1", "QUOTATION_NO": "LQ99Y-00001", "TENDER_VRNO": "TM99Y-00001",
                         "CUSTOMER_CODE": "DAC01", "PARTY_ORDER_NO": "9900001234 (ACME - LOT 1)", "ITEM_NAME": "3.5 CORE X 150 SQ. MM. AL/ARM (XLPE)",
                         "CONTRACT_DATE": "02-feb-2099", "CONT_VALUE": "100000"}],
    "sheet_GRN": [{"Purc Order No.": "PC99Y-00001", "Grn Number": "G1991-00001", "Supplier Name": "SYNTHETIC RODS LIMITED", "Supplier Code": "SSY01"}],
    "sfg_oracle_open_mc": [{"VRNO": "L199Y-00001", "CONTRACT_VRNO": "S499Y-00001", "ACC_NAME": PARTY, "ACC_CODE": "DAC01"}],
    "sfg_oracle_balance_insp_ag_offer": [{"OFFER_VRNO": "O199Y-101", "MC_VRNO": "L199Y-00001", "CONTRACT_VRNO": "S499Y-00001"}],
    "sfg_oracle_balance_inv_ag_di": [{"DI_NO": "D199Y-55", "MC_NO": "L199Y-00001", "CONTRACT_NO": "S499Y-00001"}],
    "dash_executive-tenders": [{"tenderNoNitNo": "GEM/2099/B/1234567", "docketNo": "-", "nameOfTheClient": PARTY, "emdAmountRs": "50000",
                                "lastDateOfSubmission": "2099-12-31T00:00:00Z", "nameOfWorkDescription": "AL XLPE cable"}],
    "dash_emd": [],
}


def make_fixture(root):
    srv = os.path.join(root, "server")
    os.makedirs(os.path.join(srv, "Content Scan"))
    with open(os.path.join(srv, "all_files.csv"), "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f, quoting=csv.QUOTE_ALL)
        w.writerow(["Share", "FullName", "Name", "Extension", "Length", "LastWriteTime"])
        for share, rel, *_ in FILES:
            name = rel.split("\\")[-1]
            w.writerow([share, FS + share + "\\" + rel, name, os.path.splitext(name)[1], "1000", "01-06-2099 10:00:00 AM"])
    with open(os.path.join(srv, "Content Scan", "content_results_v2.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["FullName", "Company (content)", "Company hits", "Personal", "Personal type", "PANs", "CINs", "names", "Read status", "Document type"])
        for share, rel, comp, pers, dtp in FILES:
            if comp or pers:
                w.writerow([FS + share + "\\" + rel, comp, "", pers, "", "", "", PARTY if "ACME" in rel else "", "Read OK", dtp])
    refs = os.path.join(root, "out", "refs")
    os.makedirs(refs)
    for k, v in REFS.items():
        with open(os.path.join(refs, k + ".json"), "w", encoding="utf-8") as f:
            json.dump(v, f)
    return srv, os.path.join(root, "out")


class T(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="lpimap_test_")
        cls.srv, cls.out = make_fixture(cls.tmp)
        cls.db = os.path.join(cls.out, "lpi_document_map.sqlite")
        cls.res = build(cls.srv, os.path.join(cls.out, "refs"), cls.db, work_dir=os.path.join(cls.out, "work"),
                        today=dt.date(2099, 6, 1))
        cls.con = sqlite3.connect(cls.db)
        cls.con.row_factory = sqlite3.Row

    @classmethod
    def tearDownClass(cls):
        cls.con.close()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def path(self, share, rel):
        return FS + share + "\\" + rel

    # ------------------------------------------------------------------ patterns
    def test_patterns(self):
        got = {k for _, k, _ in C.find_doc_numbers("S499Y-00001 L199Y-001 O199Y-0101 D199Y-55 LP99Y-7 GEM_2099_B_1234567 ENQ-12345-98-99".upper())}
        self.assertTrue({"S499Y-00001", "L199Y-00001", "O199Y-101", "D199Y-55", "GEM/2099/B/1234567", "ENQ-12345"} <= got)
        self.assertEqual(C.valid_upto("ISO VALID UPTO 31.03.2098"), "2098-03-31")
        self.assertEqual(C.product_attrs("3.5 CORE X 150 SQ MM AL XLPE")["size"], "150")

    # ------------------------------------------------------------------ build: inclusion / exclusion
    def test_exclusions(self):
        ex = self.res["excluded"]
        self.assertEqual(ex.get("personal document"), 1)
        self.assertEqual(ex.get("other company only (content)"), 1)
        self.assertEqual(ex.get("other-company share"), 1)
        self.assertEqual(ex.get("system / app data / browser cache"), 1)
        self.assertEqual(ex.get("other company (path / name hint, no readable content)"), 1)
        paths = {r[0] for r in self.con.execute("SELECT path FROM files")}
        self.assertNotIn(self.path("e", "HR\\someone payslip.pdf"), paths)
        self.assertNotIn(self.path("e", "OTHER\\random notes.txt"), paths)  # no company, no LPI number -> unmapped count only
        self.assertIn(self.path("railways", "LOT 1\\D199Y-55\\LP99Y-00007.pdf"), paths)  # not read, but LPI numbers
        shared = self.con.execute("SELECT sharedWith FROM files WHERE path = ?", (self.path("e", "Shared\\joint letter.pdf"),)).fetchone()[0]
        self.assertEqual(shared, "UIC")

    def test_links_and_chain(self):
        rows = self.con.execute("SELECT keyType, key, confidence FROM links WHERE path = ?",
                                (self.path("markating", "ACME\\S499Y-00001\\INSPECTION CALL O199Y-101.pdf"),)).fetchall()
        got = {(r[0], r[1], r[2]) for r in rows}
        self.assertIn(("offer", "O199Y-101", "high"), got)
        self.assertIn(("contract", "S499Y-00001", "high"), got)
        inv = self.con.execute("SELECT confidence FROM links WHERE keyType = 'invoice' AND key = 'LP99Y-00007'").fetchone()[0]
        self.assertEqual(inv, "medium")  # series pattern only, not in reference data
        po = self.con.execute("SELECT keyType FROM links WHERE path = ? AND keyType = 'party_po'",
                              (self.path("markating", "ACME\\PO 9900001234 ACME.pdf"),)).fetchone()
        self.assertIsNotNone(po)
        k = {(r[0], r[1], r[2], r[3]) for r in self.con.execute("SELECT keyType, key, parentKeyType, parentKey FROM keys")}
        self.assertIn(("contract", "S499Y-00001", "quotation", "LQ99Y-00001"), k)
        self.assertIn(("mc", "L199Y-00001", "contract", "S499Y-00001"), k)
        self.assertIn(("grn", "G1991-00001", "vendor_po", "PC99Y-00001"), k)

    def test_stage_party_order(self):
        r = self.con.execute("SELECT stage, party, orderKey FROM files WHERE path = ?",
                             (self.path("markating", "ACME\\S499Y-00001\\INSPECTION CALL O199Y-101.pdf"),)).fetchone()
        self.assertEqual(r[0], 8)
        self.assertEqual(r[1], PARTY)
        self.assertEqual(r[2], "S499Y-00001")
        st = self.con.execute("SELECT stage FROM files WHERE name = 'LP99Y-00007.pdf'").fetchone()[0]
        self.assertEqual(st, 15)
        st = self.con.execute("SELECT stage FROM files WHERE name = 'L199Y-00001 (MC).pdf'").fetchone()[0]
        self.assertEqual(st, 4)

    def test_kit_and_formats(self):
        cats = {r[0]: r[1] for r in self.con.execute("SELECT category, validUpto FROM kit")}
        self.assertEqual(cats.get("iso"), "2098-03-31")
        self.assertIn("type_test", cats)
        fm = {r[0] for r in self.con.execute("SELECT formatType FROM formats")}
        self.assertTrue({"bid_form", "price_bid"} <= fm)

    def test_summary(self):
        with open(os.path.join(self.out, "summary.csv"), encoding="utf-8") as f:
            text = f.read()
        self.assertIn("share with unknown stage (%)", text)
        self.assertIn("tender kit per category", text)

    # ------------------------------------------------------------------ autofill
    def test_autofill_docx(self):
        src = autofill.make_docx("x", [])
        z = zipfile.ZipFile(io.BytesIO(src))
        doc = ('<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
               '<w:p><w:r><w:t>Name of Bidder: </w:t></w:r><w:r><w:t>__________</w:t></w:r></w:p>'
               '<w:p><w:r><w:t>Tender No. ……………</w:t></w:r></w:p>'
               '<w:p><w:r><w:t>GSTIN: ________</w:t></w:r></w:p>'
               '<w:p><w:r><w:t>For Laser Power &amp; Infra Pvt. Ltd.</w:t></w:r></w:p>'
               '<w:p><w:r><w:t>Date: [ ]</w:t></w:r></w:p></w:body></w:document>')
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zo:
            for i in z.infolist():
                zo.writestr(i, doc if i.filename == "word/document.xml" else z.read(i.filename))
        rules = C.load_json("format_rules.json")
        profile = C.load_json("company_profile.json")
        out, ext, rep = autofill.fill_format(buf.getvalue(), ".docx", "bid_form", rules, profile,
                                             {"refNo": "GEM/2099/B/1234567", "org": PARTY}, "t", {"ai_enabled": False}, dt.date(2099, 1, 2))
        text = autofill.docx_text(out)
        self.assertIn("Laser Power & Infra Limited", text)
        self.assertNotIn("Pvt", text)
        self.assertIn("GEM/2099/B/1234567", text)
        self.assertIn("02-01-2099", text)
        todo = [r for r in rep if r["status"] == "to fill"]
        self.assertTrue(any(r["field"] == "GSTIN" for r in todo))  # empty in the profile -> stays blank, listed
        self.assertIn("________", text)
        self.assertEqual(zipfile.ZipFile(io.BytesIO(buf.getvalue())).read("word/document.xml").decode(), doc)  # original untouched

    def test_answer_sheet_and_ai_off(self):
        rules = C.load_json("format_rules.json")
        out, ext, rep = autofill.fill_format(b"", ".pdf", "declaration", rules, {}, {"refNo": "R1"}, "t", {"ai_enabled": False})
        self.assertEqual(ext, ".docx")
        self.assertIn("Laser Power & Infra Limited", autofill.docx_text(out))
        self.assertEqual(autofill.ai_suggest("x", {}, [{"context": "a"}], {"ai_enabled": False}), [])

    def test_commercial_never_zero(self):
        import types
        fake = types.ModuleType("cost_engine")
        fake.price_schedule = lambda tender, items: [
            {"item_code": "X1", "item_name": "a", "qty": 1, "unit": "KM", "price_per_unit": 100.0, "total": 100.0, "heads": [], "missing": []},
            {"item_code": "X2", "item_name": "b", "qty": 1, "unit": "KM", "price_per_unit": None, "total": None, "heads": [],
             "missing": ["MFG % (Touhid)"]}]
        old = sys.modules.get("cost_engine")
        sys.modules["cost_engine"] = fake
        try:
            com = bidpack.commercial({"items": [{"item_code": "X1"}, {"item_code": "X2"}], "org": PARTY}, [])
        finally:
            if old is None:
                del sys.modules["cost_engine"]
            else:
                sys.modules["cost_engine"] = old
        self.assertEqual(com["rows"][1]["price"], "Not priced – MFG % (Touhid)")
        self.assertTrue(all(r["status"] == "Prepared by engine – review by Touhid Alam" for r in com["rows"]))
        self.assertEqual(com["state"], "to fill")
        html_ = bidpack.price_schedule_html({"commercial": com})
        self.assertIn("Not priced – MFG % (Touhid)", html_)

    def test_status_store(self):
        d = os.path.join(self.tmp, "svc")
        bidpack.set_status(d, "TM99Y-00001", "Reviewed", "Reviewer A")
        s = bidpack.load_status(d)["TM99Y-00001"]
        self.assertEqual(s["state"], "Reviewed")
        with self.assertRaises(ValueError):
            bidpack.set_status(d, "TM99Y-00001", "Deleted", "x")

    # ------------------------------------------------------------------ LAN service
    def test_web(self):
        from http.server import ThreadingHTTPServer
        from lpimap import web
        cfg_dir = os.path.join(self.tmp, "cfg")
        shutil.copytree(os.path.join(ROOT, "config"), cfg_dir)
        cfg = json.load(open(os.path.join(cfg_dir, "service_config.json"), encoding="utf-8"))
        cfg.update({"db": self.db, "data_dir": os.path.join(self.tmp, "svcdata"), "tech_master_dir": "", "costing_dir": os.path.join(self.tmp, "nocost")})
        with open(os.path.join(cfg_dir, "service_config.json"), "w", encoding="utf-8") as f:
            json.dump(cfg, f)
        web.Handler.app = web.App(cfg_dir)
        httpd = ThreadingHTTPServer(("127.0.0.1", 0), web.Handler)
        port = httpd.server_address[1]
        th = threading.Thread(target=httpd.serve_forever, daemon=True)
        th.start()
        base = f"http://127.0.0.1:{port}"
        try:
            get = lambda p: urllib.request.urlopen(base + p, timeout=20)
            h = json.loads(get("/health").read())
            self.assertEqual(h["status"], "ok")
            body = get("/chain/S499Y-00001").read().decode()
            self.assertIn("INSPECTION CALL O199Y-101.pdf", body)
            self.assertLess(body.index("Quotation"), body.index("Inspection Offer"))  # stages in process order
            self.assertIn("Sales Contract", get("/stages").read().decode())
            self.assertIn("GEM/2099/B/1234567", get("/tender/TM99Y-00001").read().decode())
            pack = get("/tender/" + urllib.parse.quote("GEM/2099/B/1234567", safe="") + "/pack").read().decode()
            self.assertTrue("awaiting cost logic" in pack or "review by Touhid Alam" in pack)  # cost engine optional
            self.assertIn("missing", pack)
            with self.assertRaises(urllib.error.HTTPError) as cm:
                get("/chain/..%5c..%5cwindows")
            self.assertEqual(cm.exception.code, 400)
            req = urllib.request.Request(base + "/tender/TM99Y-00001/status", data=b"by=Reviewer+B&state=Reviewed", method="POST",
                                         headers={"Origin": base})
            urllib.request.urlopen(req, timeout=20)
            self.assertIn("Reviewer B", get("/tender/TM99Y-00001").read().decode())
            bad = urllib.request.Request(base + "/tender/TM99Y-00001/status", data=b"by=x&state=Reviewed", method="POST",
                                         headers={"Origin": "http://evil.example"})
            with self.assertRaises(urllib.error.HTTPError) as cm:
                urllib.request.urlopen(bad, timeout=20)
            self.assertEqual(cm.exception.code, 403)
            with self.assertRaises(urllib.error.HTTPError) as cm:
                urllib.request.urlopen(urllib.request.Request(base + "/chain/x", data=b"", method="PUT"), timeout=20)
            self.assertEqual(cm.exception.code, 405)
            esc = get("/search?q=" + urllib.parse.quote("<script>alert(1)</script>")).read().decode()
            self.assertNotIn("<script>alert", esc)
        finally:
            httpd.shutdown()
            httpd.server_close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
