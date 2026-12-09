"""Unit tests for the cost engine and the PV module – synthetic numbers only (no sheet, no network).

    cd tools/costing && python -m unittest discover -s tests -v
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import cost_engine as ce  # noqa: E402
import pv  # noqa: E402


def snapshot(**over):
    s = {
        "built_at": "2026-12-09T00:00:00Z",
        "daily_rm_rates": {"names": ["DATE", "Alumimium", "PVC Type ST-2", "Galvanised Steel Flat Strip"],
                           "rows": [["2026-10-01", [None, 300, 90, 100]], ["2026-10-05", [None, 347, 90, 91]], ["2026-12-09", [None, 315, 80, 97]]]},
        "daily_mkt_cp": {"names": ["RM ITEM NAME", "Aluminium Wire Rod", "PVC COMPOUND 1.48"],
                         "rows": [["2026-11-01", [None, 330, 95]], ["2026-11-30", [None, 338, None]]]},
        "pv_index": [{"month": f"2026-{m:02d}-01", "provisional": m == 12, "values": {"AL (LME Al ingot)": 300000 + 10000 * m, "PVC CW-22": 190000}} for m in range(8, 13)],
        "drum_master": [
            {"code": "D1", "type": "WOOD", "size": "48 X 20 X 28 X 2.25", "old_cost_per_drum": 4437, "bom_cost_per_drum": 2597, "bom_cost_blank": False, "making_charge": 150},
            {"code": "D0", "type": "STEEL", "size": "X", "old_cost_per_drum": 9000, "bom_cost_per_drum": 0, "bom_cost_blank": False},
            {"code": "D2", "type": "WOOD", "size": "28 X 14 X 23 X 2", "old_cost_per_drum": 2130, "bom_cost_per_drum": None, "bom_cost_blank": True},
        ],
        "drums_per_truck": [{"truck_type": "TRUCK-20MT", "drum_size": "DRUM - 48 X 20 X 28 X 2.25", "max_drums": 25},
                            {"truck_type": "TRUCK-10MT", "drum_size": "DRUM - 48 X 20 X 28 X 2.25", "max_drums": 10}],
        "freight_rates": [
            {"from": "DHULAGARH", "to_loc": "ADRA PURULIA", "to_pin": "723121", "vehicle": "TRUCK-20MT", "km": 179, "last_fo": "F1", "last_fo_date": "2026-11-01", "basis": "Within 6 months", "rate_per_truck": 25000, "rs_per_mt": 1250},
            {"from": "DHULAGARH", "to_loc": "ADRA PURULIA", "to_pin": "723121", "vehicle": "TRUCK-20MT", "km": 179, "last_fo": "F2", "last_fo_date": "2026-10-01", "basis": "Within 6 months", "rate_per_truck": 24000, "rs_per_mt": 1200},
            {"from": "DHULAGARH", "to_loc": "ADRA PURULIA", "to_pin": "723121", "vehicle": "TRUCK-10MT", "km": 179, "last_fo": "F3", "last_fo_date": "2026-10-01", "basis": "Within 6 months", "rate_per_truck": 15000, "rs_per_mt": 1500},
            {"from": "DHULAGARH", "to_loc": "ADRA PURULIA", "to_pin": "723121", "vehicle": "TRUCK-20MT", "km": 179, "last_fo": "BAD", "last_fo_date": "2026-11-05", "basis": "Within 6 months", "rate_per_truck": 5000, "rs_per_mt": 250},
            {"from": "DHULAGARH", "to_loc": "PURULIA TOWN", "to_pin": "723101", "vehicle": "TRUCK-20MT", "km": 185, "last_fo": "F4", "last_fo_date": "2026-11-01", "basis": "Within 6 months", "rate_per_truck": 26000, "rs_per_mt": 1300},
        ],
        "freight_abnormal": [{"fo": "BAD", "to_pin": "000000", "vehicle": "TRUCK-20MT"}],
        "non_chain_bom": [
            {"fg_item": "FA1", "bom_code": "B1", "total": 1000, "lines": [{"erp_rm": "Aluminium Wire Rod", "head": "AL/CU WT.", "kg_per_km": 600}, {"erp_rm": "PVC COMPOUND 1.48", "head": "Insu.", "kg_per_km": 400}]},
            {"fg_item": "FA2", "bom_code": "B2", "total": 1000, "lines": []}, {"fg_item": "FA2", "bom_code": "B3", "total": 1100, "lines": []},
        ],
        "erp_bom": {"B1": [{"erp_rm": "Aluminium Wire Rod", "qty": 600, "um": "KG"}, {"erp_rm": "PVC COMPOUND 1.48", "qty": 380, "um": "KG"}]},
        "mc_drums": [], "touhid_items": [{"docket": "ENQ-1", "item_code": "FA9", "mfg_pct": 0.18, "insp_pct": None, "intt_pct": 0.03}],
        "dockets": [{"docket": "ENQ-1", "party": "OLD PARTY"}],
    }
    s.update(over)
    return ce.Inputs(s)


LINES = [{"head": "Conductor", "rm": "Alumimium", "kg_per_km": 1000, "source": "spec cl. 4"}, {"head": "Outer Sheath", "rm": "PVC Type ST-2", "kg_per_km": 500, "source": "IS 7098-1"}]
BASE_ITEM = {"item_code": "FA9", "qty": 2, "unit": "KM", "consumption": LINES, "drum_code": "D1", "drum_length_m": 500, "mfg_pct": 0.15, "insp_pct": 0.01, "intt_pct": 0}
SENT = {"docket_no": "ENQ-9", "price_basis": "FIRM", "quotation_no": "LQ-1", "quote_date": "2026-10-05", "delivery": None, "use_precedents": False}


class ExcelRounding(unittest.TestCase):
    def test_round_half_away(self):
        self.assertEqual(ce.excel_round(989106.7, -1), 989110)
        self.assertEqual(ce.excel_round(25, -1), 30)
        self.assertEqual(ce.excel_round(2.5, 0), 3)
        self.assertEqual(ce.excel_round(-2.5, 0), -3)

    def test_roundup(self):
        self.assertEqual(ce.excel_roundup(100.01, 0), 101)
        self.assertEqual(ce.excel_roundup(100.0, 0), 100)


class Chain(unittest.TestCase):
    def test_touhid_auto_calculation_chain(self):
        inp = snapshot()
        r = ce.price_schedule(SENT, [BASE_ITEM], inputs=inp, today="2026-12-09")[0]
        # RM on 05-Oct: 347×1000 + 90×500 = 392000; drum 2597/0.5 = 5194 → CL 397194
        cl = 392000 + 5194
        cs = cl * 1.15
        e = ce.excel_round(cs * 1.01, -1)
        self.assertEqual(r["exworks_per_unit"], e)
        self.assertAlmostEqual(r["price_per_unit"], e * 1.18, places=2)
        self.assertAlmostEqual(r["total"], round(e * 1.18 * 2, 2), places=2)
        self.assertEqual(r["status"], "Prepared by engine – review by Touhid Alam")
        self.assertEqual(r["company"], "Laser Power & Infra Limited")
        cells = {h.get("sheet_cell"): h for h in r["heads"]}
        self.assertEqual(cells["CL"]["amount"], cl)
        self.assertEqual(cells["E"]["amount"], e)

    def test_rounding_variant(self):
        inp = snapshot()
        r = ce.price_schedule(SENT, [dict(BASE_ITEM, exworks_round_digits=0)], inputs=inp, today="2026-12-09")[0]
        self.assertEqual(r["exworks_per_unit"], ce.excel_round((392000 + 5194) * 1.15 * 1.01, 0))

    def test_unit_metres(self):
        inp = snapshot()
        km = ce.price_schedule(SENT, [BASE_ITEM], inputs=inp, today="2026-12-09")[0]
        m = ce.price_schedule(SENT, [dict(BASE_ITEM, unit="M", qty=2000)], inputs=inp, today="2026-12-09")[0]
        self.assertAlmostEqual(m["price_per_unit"] * 1000, km["price_per_unit"], delta=5)  # per metre rounded to 2 decimals
        self.assertAlmostEqual(m["total"], km["total"], delta=5)


class RateDate(unittest.TestCase):
    def test_variable_uses_base_date(self):
        d, basis, _ = ce.rate_date({"price_basis": "VARIABLE", "base_date": "2026-10-01"}, ce._day("2026-12-09"))
        self.assertEqual((str(d), basis), ("2026-10-01", "VARIABLE"))

    def test_firm_sent_uses_quote_date_unsent_uses_today(self):
        self.assertEqual(str(ce.rate_date(SENT, ce._day("2026-12-09"))[0]), "2026-10-05")
        self.assertEqual(str(ce.rate_date({"price_basis": ""}, ce._day("2026-12-09"))[0]), "2026-12-09")

    def test_missing_row_uses_earlier_row_with_note(self):
        inp = snapshot()
        r = ce.price_schedule(dict(SENT, quote_date="2026-10-03"), [BASE_ITEM], inputs=inp, today="2026-12-09")[0]
        self.assertTrue(any("row of 2026-10-01 used" in a for a in r["assumptions"]))

    def test_variable_without_base_date_is_not_priced(self):
        r = ce.price_schedule({"price_basis": "VARIABLE", "delivery": None}, [BASE_ITEM], inputs=snapshot(), today="2026-12-09")[0]
        self.assertIsNone(r["price_per_unit"])


class Consumption(unittest.TestCase):
    def test_nonchain_bom_mkt_cp_carry_forward_and_crosscheck(self):
        r = ce.price_schedule(dict(SENT, quotation_no=None), [dict(BASE_ITEM, consumption=None, item_code="FA1")], inputs=snapshot(), today="2026-12-09")[0]
        rm = [h for h in r["heads"] if h["head"].startswith("RM")]
        self.assertEqual(rm[0]["rate"], 338)            # last update 30-Nov carried to 09-Dec
        self.assertEqual(rm[1]["rate"], 95)             # PVC: last value 01-Nov
        self.assertTrue(any("BOM differs between NON CHAIN BOM and BOM Approval" in f for f in r["flags"]))

    def test_several_boms_not_guessed(self):
        r = ce.price_schedule(SENT, [dict(BASE_ITEM, consumption=None, item_code="FA2")], inputs=snapshot(), today="2026-12-09")[0]
        self.assertIsNone(r["price_per_unit"])
        self.assertTrue(any("non-chain BOMs" in m for m in r["missing"]))

    def test_target_within_one_percent(self):
        r = ce.price_schedule(SENT, [dict(BASE_ITEM, consumption=None, item_code="FA2", target_kg_per_km=1095)], inputs=snapshot(), today="2026-12-09")[0]
        self.assertIn("B3", r["consumption_basis"])

    def test_line_without_source_is_major(self):
        item = dict(BASE_ITEM, consumption=[{"rm": "Alumimium", "kg_per_km": 10}])
        r = ce.price_schedule(SENT, [item], inputs=snapshot(), today="2026-12-09")[0]
        self.assertTrue(any(f.startswith("MAJOR") for f in r["flags"]))


class Drum(unittest.TestCase):
    def test_bom_cost_returnable_and_old_rate(self):
        inp = snapshot()
        per_km, info, flags, _ = ce._drum(inp, {"drum_code": "D1", "drum_length_m": 250}, {})
        self.assertEqual(per_km, 2597 / 0.25)
        self.assertEqual(ce._drum(inp, {"drum_code": "D0", "drum_length_m": 500}, {})[0], 0)
        per_km, info, flags, _ = ce._drum(inp, {"drum_code": "D2", "drum_length_m": 500}, {})
        self.assertEqual(per_km, 4260)
        self.assertTrue(any(f[0] == "LIST" for f in flags))

    def test_no_drum_not_priced(self):
        item = {k: v for k, v in BASE_ITEM.items() if k != "drum_code"}
        r = ce.price_schedule(SENT, [item], inputs=snapshot(), today="2026-12-09")[0]
        self.assertIsNone(r["price_per_unit"])


class Freight(unittest.TestCase):
    def test_lowest_rate_full_truck_abnormal_excluded(self):
        inp = snapshot()
        tender = dict(SENT, delivery={"pin": "723121"}, dispatch_from="DHULAGARH")
        drum = {"drum_size": "48 X 20 X 28 X 2.25", "length_m": 500}
        fk, info, flags, notes = ce._freight(inp, tender, {}, drum, 1500)
        # 20MT: lowest 24000 (not the abnormal 5000) / (25 × 0.5) = 1920; 10MT: 15000 / (10 × 0.5) = 3000 → 20MT
        self.assertEqual(fk, 1920)
        self.assertEqual(info["vehicle"], "TRUCK-20MT")

    def test_pin_prefix_substitute(self):
        inp = snapshot(freight_rates=[r for r in snapshot().snap["freight_rates"] if r["to_pin"] != "723121"])
        fk, info, _, notes = ce._freight(inp, dict(SENT, delivery={"pin": "723155"}, dispatch_from="DHULAGARH"), {}, {"drum_size": "48 X 20 X 28 X 2.25", "length_m": 500}, 1000)
        self.assertEqual(info["match"], "same first 4 PIN digits")
        self.assertTrue(any("substitute" in n for n in notes))

    def test_no_location_is_ex_works(self):
        fk, info, _, _ = ce._freight(snapshot(), dict(SENT, delivery=None), {}, None, 1000)
        self.assertEqual(fk, 0)


class Interest(unittest.TestCase):
    def test_credit_days(self):
        v, why, rule = ce._interest(snapshot(), {}, {"credit_days": 60, "lc_usance_days": 30})
        self.assertAlmostEqual(v, 0.03)

    def test_party_last_costing(self):
        v, why, rule = ce._interest(snapshot(), {}, {"party": "Old Party"})
        self.assertEqual(v, 0.03)

    def test_no_terms_rule_by_value(self):
        inp = snapshot()
        item = {k: v for k, v in BASE_ITEM.items() if k != "intt_pct"}
        small = ce.price_schedule(dict(SENT, party="New"), [dict(item, qty=1)], inputs=inp, today="2026-12-09")[0]
        big = ce.price_schedule(dict(SENT, party="New"), [dict(item, qty=20)], inputs=inp, today="2026-12-09")[0]
        pct = lambda r: [h for h in r["heads"] if h.get("sheet_cell") == "CU"][0]["pct"]
        self.assertEqual(pct(small), 0.0)       # < Rs 50 lakh → advance
        self.assertAlmostEqual(pct(big), 0.02)  # ≥ Rs 50 lakh → 60 days LC


class Margins(unittest.TestCase):
    def test_missing_mfg_not_invented(self):
        item = {k: v for k, v in BASE_ITEM.items() if k != "mfg_pct"}
        r = ce.price_schedule(SENT, [dict(item, item_code="NEW")], inputs=snapshot(), today="2026-12-09")[0]
        self.assertIsNone(r["price_per_unit"])
        self.assertTrue(any("MFG" in m for m in r["missing"]))

    def test_precedent_is_flagged(self):
        item = {k: v for k, v in BASE_ITEM.items() if k != "mfg_pct"}
        r = ce.price_schedule(dict(SENT, use_precedents=True), [item], inputs=snapshot(), today="2026-12-09")[0]
        self.assertIsNotNone(r["price_per_unit"])
        self.assertTrue(any("precedent" in f for f in r["flags"]))


class PV(unittest.TestCase):
    def test_rules(self):
        self.assertEqual(pv.date_rule("PVD")[1], -30)
        self.assertIn("rule not known", pv.date_rule("PVE")[2])
        self.assertIn("rule not known", pv.date_rule("PVX")[2])

    def test_ceiling(self):
        self.assertEqual(pv.pv_per_unit({"AL": 2.0}, {"AL": 300000}, {"c": 400000}, {"AL": "c"}, base_price=100000), 20000)
        self.assertEqual(pv.pv_per_unit({"AL": 0.1}, {"AL": 300000}, {"c": 310000}, {"AL": "c"}, base_price=100000), 1000)

    def test_factor_only_from_circular(self):
        inp = snapshot()
        out = pv.variable_offer(inp.pv_index, "2026-10-05", None, LINES, 500000)
        self.assertTrue(all(f["status"] == pv.NOT_FOUND for f in out["factors"]))
        out = pv.variable_offer(inp.pv_index, "2026-10-05", [{"family": "AL", "factor_mt_per_km": 1.2, "circular": "IEEMA test"}], LINES, 500000)
        al = [f for f in out["factors"] if f["family"] == "AL"][0]
        self.assertEqual(al["base_price"], 400000)
        self.assertTrue(any("differs from the BOM consumption" in c for c in out["checks"]))  # 1.2 vs 1.0 MT/km

    def test_firm_risk(self):
        risk = pv.firm_risk(snapshot().pv_index, LINES)
        self.assertTrue(risk["rising"])
        self.assertTrue(risk["internal_only"])


if __name__ == "__main__":
    unittest.main()
