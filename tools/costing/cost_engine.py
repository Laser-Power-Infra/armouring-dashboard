"""Laser cable cost engine – reproduces the company's existing costing (Touhid Alam's "Costing_<docket>" workbooks,
sheet "AUTO CALCULATION SHEET (2)") with the rules of the LASER costing project instructions (11-Nov-2026, section 4).
Python 3 standard library only, so it runs on the office server next to the bid-pack service.

    from cost_engine import price_schedule
    rows = price_schedule(tender, items)            # inputs from tools/costing/inputs/snapshot.json

Nothing here invents a rate, a consumption figure or a margin. Every number comes from the tender / item input, the inputs
snapshot (built read-only by refresh_inputs.ts from the company's sheets and the SFG Data API) or a precedent costing, and
every head carries its working, its source and its data date. When a required input is missing the item is NOT priced:
`price_per_unit` is None and `missing` says what is needed. The engine never approves anything: every row carries
STATUS = "Prepared by engine – review by Touhid Alam".

The cost build-up (AUTO CALCULATION SHEET, columns CK..CY, E..M; see docs/costing-logic.md §3):
    total RM      CL = Σ(rate × kg/km) + drum/km
    extra cons.   CN = CL × FIRM/extra-consumption %
    MFG           CP = CL × MFG %
    profit        CR = CL × PROF %
    1st ex-works  CS = CL + CN + CP + CR
    interest      CU = CS × Intt %      inspection CW = CS × insp %      TTR CY = CS × TTR %
    ex-works/km   E  = ROUND(CS + CU + CW + CY, -1)             (the ERP quotation RATE)
    + freight     G  = ROUNDUP(E + F, 0)
    GST           I  = G × GST %;   J = G + I;   total M = J × qty
"""
from __future__ import annotations

import bisect
import datetime as _dt
import json
import math
import os
import re
from collections import Counter, defaultdict
from decimal import ROUND_HALF_UP, Decimal

STATUS = "Prepared by engine – review by Touhid Alam"
ENGINE_VERSION = "2026-12-10"
SNAPSHOT = os.environ.get("COSTING_INPUTS") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "inputs", "snapshot.json")

# Interest: 1 % per 30 days of credit, LC usance included (project instructions §4).
INTEREST_PCT_PER_30_DAYS = 0.01
# No terms in enquiry and no last quote for the party: advance below Rs 50 lakh, 60 days LC above (project instructions §4).
NO_TERMS_THRESHOLD_RS = 50_00_000
NO_TERMS_LC_DAYS = 60
COMPANY = "Laser Power & Infra Limited"  # never "Pvt. Ltd." in any header, footer or signature

try:  # PV lives in its own module (tools/costing/pv.py) so it can move into the single app
    from . import pv as _pv  # type: ignore
except ImportError:  # run as a script / from this folder
    import sys as _sys
    _sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import pv as _pv  # type: ignore


# ---------------------------------------------------------------------------------------------------------- helpers
def excel_round(x: float, digits: int = 0) -> float:
    """Excel ROUND: half away from zero (Python's round() is half-to-even)."""
    q = Decimal(1).scaleb(-digits)
    d = Decimal(repr(x)).quantize(q, rounding=ROUND_HALF_UP)
    return float(d)


def excel_roundup(x: float, digits: int = 0) -> float:
    """Excel ROUNDUP: away from zero."""
    f = 10 ** digits
    v = abs(x) * f
    r = math.ceil(v - 1e-9) / f
    return math.copysign(r, x)


def _day(v) -> _dt.date | None:
    if v is None or v == "":
        return None
    if isinstance(v, _dt.datetime):
        return v.date()
    if isinstance(v, _dt.date):
        return v
    s = str(v).strip()[:10]
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%d-%b-%Y", "%d.%m.%Y"):
        try:
            return _dt.datetime.strptime(s, fmt).date()
        except ValueError:
            pass
    raise ValueError(f"date not understood: {v!r}")


def _key(name) -> str:
    return re.sub(r"\s+", " ", str(name or "").replace("\r", "")).strip().lower()


def _num(v):
    if v is None or v == "":
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _r2(x):
    return None if x is None else round(x, 2)


# ---------------------------------------------------------------------------------------------------------- inputs
class DatedRates:
    """A dated rate table (DAILY RM RATES / DAILY MKT CP): names + rows sorted by date."""

    def __init__(self, table: dict, label: str):
        self.label = label
        self.names = table["names"]
        self.col = {}
        for i, n in enumerate(self.names):
            if i and n and _key(n) not in self.col:
                self.col[_key(n)] = i
        self.rows = table["rows"]
        self.dates = [_day(r[0]) for r in self.rows]

    def has(self, name) -> bool:
        return _key(name) in self.col

    def on(self, name, date: _dt.date, carry_forward: bool):
        """(rate, row date) for `name` on `date`. carry_forward=False: the row of that date, else the latest earlier row
        that has the rate (noted by the caller). carry_forward=True (DAILY MKT CP): the last value on or before the date."""
        j = self.col.get(_key(name))
        if j is None:
            return None, None
        i = bisect.bisect_right(self.dates, date) - 1
        while i >= 0:
            v = self.rows[i][1][j] if j < len(self.rows[i][1]) else None
            if v is not None:
                return float(v), self.dates[i]
            i -= 1
        return None, None


class Inputs:
    """The local inputs snapshot (refresh_inputs.ts) with lookups."""

    def __init__(self, snap: dict):
        self.snap = snap
        self.built_at = snap.get("built_at")
        self.sources = snap.get("sources", {})
        self.rm = DatedRates(snap["daily_rm_rates"], "DAILY RM RATES")
        self.mkt = DatedRates(snap["daily_mkt_cp"], "DAILY MKT CP")
        self.drum = {d["code"].upper(): d for d in snap.get("drum_master", [])}
        self.dpt = snap.get("drums_per_truck", [])
        self.freight = snap.get("freight_rates", [])
        ab = snap.get("freight_abnormal", [])
        self.abnormal_fo = {a["fo"] for a in ab}
        self.abnormal_route = {(str(a["to_pin"]), a["vehicle"]) for a in ab}
        self.ncb_by_item = defaultdict(list)
        self.ncb_by_bom = {}
        for b in snap.get("non_chain_bom", []):
            self.ncb_by_item[b["fg_item"].upper()].append(b)
            self.ncb_by_bom[b["bom_code"]] = b
        self.erp_bom = snap.get("erp_bom", {})
        self.mc_drums = defaultdict(list)
        for m in snap.get("mc_drums", []):
            self.mc_drums[m["item_code"].upper()].append(m)
        self.touhid = defaultdict(list)
        for t in snap.get("touhid_items", []):
            self.touhid[t["item_code"].upper()].append(t)
        self.party_of = {d["docket"]: d.get("party") for d in snap.get("dockets", [])}
        self.pv_index = {m["month"]: m for m in snap.get("pv_index", [])}

    @classmethod
    def load(cls, path: str | None = None) -> "Inputs":
        with open(path or SNAPSHOT, encoding="utf-8") as f:
            return cls(json.load(f))


_CACHE: dict = {}


def load_inputs(path: str | None = None) -> Inputs:
    p = path or SNAPSHOT
    if p not in _CACHE:
        _CACHE[p] = Inputs.load(p)
    return _CACHE[p]


# ---------------------------------------------------------------------------------------------------------- rules
def rate_date(tender: dict, today: _dt.date):
    """Which day's RM rates apply (project instructions §4 RM RATES). Returns (date, basis, reason)."""
    basis = str(tender.get("price_basis") or "").strip().upper()
    if basis in ("VARIABLE", "PV", "VARIABLE (PV)"):
        bd = _day(tender.get("base_date"))
        if not bd:
            return None, "VARIABLE", "variable price but no PV base date given – base date required"
        return bd, "VARIABLE", f"VARIABLE (PV clause): RM rates on the PV base date {bd}"
    stated = "FIRM" if basis == "FIRM" else "FIRM (basis not stated → firm)"
    if tender.get("quotation_no"):
        qd = _day(tender.get("quote_date"))
        if not qd:
            return None, stated, "quotation already sent but quote date missing – quote date required (firm: quote date = base date)"
        return qd, stated, f"{stated}; quotation {tender['quotation_no']} already sent → quote date {qd} = base date"
    return today, stated, f"{stated}; offer not yet sent → today's rates ({today})"


def _rate_for_line(inp: Inputs, line: dict, d: _dt.date):
    """Rate of one consumption line. Lines named as in DAILY RM RATES (Touhid's heads) use that tab's row of the date;
    non-chain BOM lines (ERP RM item names) use DAILY MKT CP carried forward from the RM's last update."""
    override = _num(line.get("rate"))
    if override is not None:
        return override, None, line.get("rate_source") or "rate given with the item", []
    notes = []
    src = (line.get("rate_source") or "").upper()
    name = line.get("rm") or line.get("erp_rm")
    if src != "DAILY MKT CP" and line.get("rm") and inp.rm.has(line["rm"]):
        v, rd = inp.rm.on(line["rm"], d, carry_forward=False)
        if v is not None and rd != d:
            notes.append(f"{line['rm']}: no DAILY RM RATES row for {d}; row of {rd} used")
        return v, rd, "DAILY RM RATES", notes
    erp = line.get("erp_rm") or line.get("rm")
    if erp and inp.mkt.has(erp):
        v, rd = inp.mkt.on(erp, d, carry_forward=True)
        if v is not None:
            notes.append(f"{erp}: DAILY MKT CP rate last updated {rd}, carried forward to {d}")
        return v, rd, "DAILY MKT CP", notes
    return None, None, None, [f"{name}: not in DAILY RM RATES or DAILY MKT CP – proposed RM, rate to be given (not in RM cost sheet)"]


def _consumption(inp: Inputs, item: dict):
    """Consumption lines with source. Order: lines given with the item (each with its source) → the non-chain BOM named
    (bom_id) → the item code's only non-chain BOM → the one within ±1 % of a target total (GTP). Never guessed."""
    flags, notes = [], []
    if item.get("consumption") is not None:  # given (an empty list = no RM lines, e.g. a drum-only item)
        lines = []
        for c in item["consumption"]:
            ln = dict(c)
            if not (ln.get("source") or ln.get("formula")):
                flags.append(("MAJOR", f"consumption of {ln.get('rm') or ln.get('erp_rm')} has no source – not allowed (spec → same utility → GTP → IS)"))
            lines.append(ln)
        return lines, "given with the item", None, flags, notes
    bom = None
    if item.get("bom_id"):
        bom = inp.ncb_by_bom.get(item["bom_id"])
        if not bom:
            return None, None, None, [("MISSING", f"non-chain BOM {item['bom_id']} not in MASTER BOM ACTUAL / NON CHAIN BOM")], notes
    else:
        cands = inp.ncb_by_item.get(str(item.get("item_code") or "").upper(), [])
        target = _num(item.get("target_kg_per_km"))
        if target and cands:
            near = [b for b in cands if b.get("total") and abs(b["total"] / target - 1) <= 0.01]
            if len(near) == 1:
                bom = near[0]
                notes.append(f"non-chain BOM {bom['bom_code']} total {bom['total']} kg/km within ±1 % of the GTP/spec total {target}")
            elif not near:
                return None, None, None, [("MISSING", f"no non-chain BOM within ±1 % of {target} kg/km for {item.get('item_code')} – MRP/IS BOM or IS calculation needed")], notes
            else:
                return None, None, None, [("MISSING", "several non-chain BOMs within ±1 %: " + ", ".join(b["bom_code"] for b in near) + " – choose one")], notes
        elif len(cands) == 1:
            bom = cands[0]
        elif cands:
            return None, None, None, [("MISSING", f"{len(cands)} non-chain BOMs for {item.get('item_code')} (" + ", ".join(b["bom_code"] for b in cands[:8]) + ") – give bom_id or the spec/GTP total")], notes
        else:
            return None, None, None, [("MISSING", f"no consumption: {item.get('item_code')} has no non-chain BOM; cost from spec → same utility → GTP → IS (with source)")], notes
    lines = [{"head": l.get("head"), "erp_rm": l["erp_rm"], "kg_per_km": l["kg_per_km"], "rate_source": "DAILY MKT CP",
              "source": f"MASTER BOM ACTUAL / NON CHAIN BOM {bom['bom_code']} (FG {bom['fg_item']})"} for l in bom["lines"]]
    flags += _bom_crosscheck(inp, bom)
    return lines, f"non-chain BOM {bom['bom_code']}", bom, flags, notes


def _bom_crosscheck(inp: Inputs, bom: dict):
    """NON CHAIN BOM vs the ERP BOM of the same BOM ID (SFG oracle_bom_rm_master). Power BI "BOM Approval (P)" is the
    reference named by Puja but is not readable here; the ERP BOM is used in its place – flagged, never corrected."""
    erp = inp.erp_bom.get(bom["bom_code"])
    if not erp:
        return [("CHECK", f"BOM {bom['bom_code']}: not found in ERP BOM (oracle_bom_rm_master); BOM Approval (P) cross-check pending")]
    a = Counter()
    for l in bom["lines"]:
        a[_key(l["erp_rm"])] += l["kg_per_km"]
    b = Counter()
    for l in erp:
        if l.get("qty") is not None and (l.get("um") or "KG").upper() == "KG":
            b[_key(l["erp_rm"])] += l["qty"]
    diff = [k for k in set(a) | set(b) if abs(a.get(k, 0) - b.get(k, 0)) > max(0.5, 0.005 * max(a.get(k, 0), b.get(k, 0)))]
    if diff:
        return [("CHECK", f"BOM differs between NON CHAIN BOM and BOM Approval (ERP BOM {bom['bom_code']}) – check: " + ", ".join(sorted(diff)[:6]))]
    return []


def _drum(inp: Inputs, item: dict, tender: dict):
    """Drum cost per km: DRUM MASTER column N (BOM drum cost w.e.f. 04-Nov-2026); 0 = returnable (cost 0); blank → column D
    (old costing rate) and the drum is listed for Puja. drum/km = drum cost ÷ km per drum (party / standard length)."""
    flags, notes = [], []
    if _num(item.get("drum_cost_per_km")) is not None:
        return _num(item["drum_cost_per_km"]), {"source": item.get("drum_source") or "drum cost per km given with the item"}, flags, notes
    code = str(item.get("drum_code") or "").upper()
    length = _num(item.get("drum_length_m") or item.get("party_length_m"))
    if not code:
        prec = Counter((m["drum_code"], m["packing_m"]) for m in inp.mc_drums.get(str(item.get("item_code") or "").upper(), []) if m.get("drum_code"))
        same = [(c, l) for (c, l), _ in prec.most_common() if length and l and abs(l - length) < 0.5]
        if same:
            code = same[0][0].upper()
            notes.append(f"drum {code} from ERP MC precedent for {item.get('item_code')} at {length:g} m (same length) – confirm drum type matches the spec")
        else:
            return None, None, [("MISSING", "drum code and length per drum required (spec / party length)" + (f"; ERP MC precedent: {prec.most_common(1)[0][0]}" if prec else ""))], notes
    if not length:
        return None, None, [("MISSING", f"length per drum (m) required for drum {code}")], notes
    d = inp.drum.get(code)
    if not d:
        return None, None, [("MISSING", f"drum {code} not in DRUM MASTER")], notes
    if not d.get("bom_cost_blank") and d.get("bom_cost_per_drum") is not None:
        cost = d["bom_cost_per_drum"]
        basis = "DRUM MASTER col N – BOM drum cost w.e.f. 04-Nov-2026 (drum BOM × last purchase + making)"
        if cost == 0:
            basis = "DRUM MASTER col N = 0 → returnable drum, cost 0"
    else:
        cost = d.get("old_cost_per_drum")
        basis = "DRUM MASTER col D – old costing rate (col N blank)"
        flags.append(("LIST", f"drum {code} has no BOM drum cost (col N blank): old rate used – listed for Puja; old costing rates may carry the former Rs 350 making charge (now Rs 150 ≤ 54\" flange / Rs 200 above)"))
        if cost is None:
            return None, None, [("MISSING", f"drum {code}: neither BOM cost (N) nor old rate (D) in DRUM MASTER")], notes
    km = length / 1000.0
    per_km = cost / km
    info = {"drum_code": code, "drum_type": d.get("type"), "drum_size": d.get("size"), "cost_per_drum": cost, "length_m": length,
            "basis": basis, "working": f"{cost:g} ÷ {km:g} km = {per_km:.2f}/km"}
    return per_km, info, flags, notes


def _norm_drum_size(s) -> str:
    return re.sub(r"\s+", " ", re.sub(r"^DRUM\s*-\s*", "", str(s or "").upper())).strip()


def _freight(inp: Inputs, tender: dict, item: dict, drum_info: dict | None, kg_per_km: float | None):
    """Freight per km (project instructions §4 FREIGHT). Full truck, actual freight history only."""
    flags, notes = [], []
    if _num(item.get("freight_per_km")) is not None:
        return _num(item["freight_per_km"]), {"source": item.get("freight_source") or "freight per km given with the item"}, flags, notes
    dl = tender.get("delivery") or {}
    if not dl:
        return 0.0, {"basis": "no delivery location → ex-works, no freight"}, flags, ["ex-works: no delivery location in the enquiry"]
    if not drum_info:
        return None, None, [("MISSING", "freight needs the drum (drums per truck × km per drum)")], notes
    plants = [tender["dispatch_from"].upper()] if tender.get("dispatch_from") else ["DHULAGARH", "KHARAGPUR"]
    pin = str(dl.get("pin") or "").strip()
    town = _key(dl.get("town") or dl.get("district") or "")
    km_hint = _num(dl.get("km_from_plant"))

    def usable(r):
        return r["from"] in plants and r.get("rate_per_truck") and r["last_fo"] not in inp.abnormal_fo and (str(r["to_pin"]), r["vehicle"]) not in inp.abnormal_route

    rows = [r for r in inp.freight if usable(r)]
    levels = []
    if pin:
        levels += [("same PIN", lambda r: str(r["to_pin"]) == pin), ("same first 4 PIN digits", lambda r: str(r["to_pin"])[:4] == pin[:4]),
                   ("same first 3 PIN digits", lambda r: str(r["to_pin"])[:3] == pin[:3])]
    if town:
        levels.append(("same town/district", lambda r: town in _key(r["to_loc"])))
    if pin and km_hint:
        levels.append(("same state (PIN circle) at closest km ±15 %", lambda r: str(r["to_pin"])[:2] == pin[:2] and r.get("km") and abs(r["km"] / km_hint - 1) <= 0.15))
    match, level = [], None
    for name, f in levels:
        match = [r for r in rows if f(r)]
        if match:
            level = name
            break
    if not match:
        return None, None, [("MISSING", f"freight to be confirmed: no non-abnormal route in FREIGHT RATES for {dl}")], notes
    size = _norm_drum_size(drum_info.get("drum_size"))
    km_per_drum = drum_info["length_m"] / 1000.0
    options = []
    for veh in sorted({r["vehicle"] for r in match}):
        vr = [r for r in match if r["vehicle"] == veh]
        best = min(vr, key=lambda r: r["rate_per_truck"])  # several rates for the same vehicle → lowest
        dpt = [x for x in inp.dpt if x["truck_type"] == veh and _norm_drum_size(x["drum_size"]) == size and x.get("max_drums")]
        if not dpt:
            continue
        drums = max(x["max_drums"] for x in dpt)  # full truck
        per_km = best["rate_per_truck"] / (drums * km_per_drum)
        cross = best["rs_per_mt"] * kg_per_km / 1000 if best.get("rs_per_mt") and kg_per_km else None
        options.append({"vehicle": veh, "rate_per_truck": best["rate_per_truck"], "basis": best["basis"], "route": f"{best['from']} → {best['to_loc']} ({best['to_pin']}, {best['km']} km)",
                        "last_fo": best["last_fo"], "last_fo_date": best["last_fo_date"], "drums_per_truck": drums, "freight_per_km": per_km,
                        "working": f"{best['rate_per_truck']:g} ÷ ({drums:g} drums × {km_per_drum:g} km) = {per_km:.2f}/km",
                        "cross_check_rs_per_mt": f"{best['rs_per_mt']} Rs/MT × {kg_per_km/1000:.3f} MT/km (cable only) = {cross:.2f}/km" if cross else None})
    if not options:
        return None, None, [("MISSING", f"freight to be confirmed: no DRUMS PER TRUCK MASTER entry for drum {drum_info.get('drum_size')} on the vehicles of route ({level})")], notes
    pick = min(options, key=lambda o: o["freight_per_km"])
    if level != "same PIN":
        notes.append(f"freight: no rate to PIN {pin or '-'}; substitute by {level}: {pick['route']}")
    if len(options) > 1:
        notes.append("freight: vehicle with the lowest freight per km chosen of " + ", ".join(f"{o['vehicle']} {o['freight_per_km']:.0f}" for o in options) + " – vehicle choice to confirm")
    return pick["freight_per_km"], {"match": level, **pick, "alternatives": [o for o in options if o is not pick]}, flags, notes


def _pct(name, item, tender, default=None):
    for src, d in (("item", item), ("tender", tender)):
        v = _num(d.get(name))
        if v is not None:
            return v, f"{name} from the {src}"
    return default, None


def _precedent_pct(inp: Inputs, item: dict, field: str):
    """Latest precedent (TOUHID ITEMS) for the same item code – used only when nothing is given, and always flagged."""
    rows = [t for t in inp.touhid.get(str(item.get("item_code") or "").upper(), []) if t.get(field) is not None]
    if not rows:
        return None, None
    rows.sort(key=lambda t: t["docket"])
    t = rows[-1]
    return t[field], t["docket"]


def _interest(inp: Inputs, item: dict, tender: dict):
    v, why = _pct("intt_pct", item, tender)
    if v is not None:
        return v, why, None
    days = _num(tender.get("credit_days"))
    usance = _num(tender.get("lc_usance_days")) or 0
    if days is not None or usance:
        d = (days or 0) + usance
        return d / 30 * INTEREST_PCT_PER_30_DAYS, f"{d:g} days credit (incl. LC usance) × 1 %/30 days", None
    party = tender.get("party")
    if party:
        prior = [t for t in inp.snap.get("touhid_items", []) if t.get("intt_pct") is not None and _key(inp.party_of.get(t["docket"])) == _key(party)]
        if prior:
            prior.sort(key=lambda t: t["docket"])
            t = prior[-1]
            return t["intt_pct"], f"no terms in enquiry → party's last costing {t['docket']} interest", None
    return None, None, "rule"  # decided on the docket value (advance < Rs 50 lakh, 60 days LC above)


def _pv_block(inp: Inputs, tender: dict, item: dict, lines: list[dict], basis: str, base_price: float | None):
    """VARIABLE: base date (from the docket), base prices, circular factors per family and the formula (pv.variable_offer).
    FIRM: an internal PV-risk line (pv.firm_risk)."""
    if basis == "VARIABLE":
        return _pv.variable_offer(inp.pv_index, _day(tender.get("base_date")), item.get("pv_factors") or tender.get("pv_factors"), lines, base_price,
                                  ceiling=_num(tender.get("pv_ceiling_pct")), index_source=tender.get("pv_index_source"), pv_code=tender.get("pv_code"))
    return {"basis": "FIRM", "pv_risk": _pv.firm_risk(inp.pv_index, lines)}


# ---------------------------------------------------------------------------------------------------------- main
def _cost_item(inp: Inputs, tender: dict, item: dict, today: _dt.date, intt_override=None):
    assumptions, flags, missing = [], [], []
    heads = []
    d, basis, reason = rate_date(tender, today)
    assumptions.append(reason)
    if d is None:
        missing.append(reason)
    lines, cons_src, bom, f2, n2 = _consumption(inp, item)
    assumptions += n2
    for sev, msg in f2:
        (missing if sev == "MISSING" else flags).append(msg if sev == "MISSING" else f"{sev}: {msg}")
    rm_total, kg_total, data_dates = 0.0, 0.0, {}
    if lines is not None and d:
        for ln in lines:
            rate, rd, rsrc, notes = _rate_for_line(inp, ln, d)
            assumptions += notes
            kg = float(ln["kg_per_km"])
            kg_total += kg
            name = ln.get("rm") or ln.get("erp_rm")
            if rate is None:
                missing.append(f"rate for {name}")
                amt = None
            else:
                amt = rate * kg
                rm_total += amt
                if rsrc:
                    data_dates[rsrc] = str(rd) if rd else "given"
            heads.append({"head": f"RM – {ln.get('head') or ''} – {name}".replace("–  –", "–"), "kg_per_km": kg, "rate": rate, "rate_date": str(rd) if rd else None,
                          "rate_source": rsrc, "amount": _r2(amt), "working": f"{rate:g} × {kg:g} = {amt:.2f}" if amt is not None else None,
                          "consumption_source": ln.get("source"), "consumption_formula": ln.get("formula")})
    drum_km, drum_info, f3, n3 = _drum(inp, item, tender)
    assumptions += n3
    for sev, msg in f3:
        (missing if sev == "MISSING" else flags).append(msg if sev == "MISSING" else f"{sev}: {msg}")
    heads.append({"head": "Drum cost per km", "amount": _r2(drum_km), "working": (drum_info or {}).get("working"), "source": drum_info})
    if drum_info and drum_info.get("basis"):
        data_dates["drum"] = drum_info["basis"]

    pcts = {}
    for name, default, note in (("extra_cons_pct", 0.0, "extra consumption (FIRM %) 0 – none stated (as in Touhid's costings)"),
                                ("ttr_pct", 0.0, "TTR charges 0 % – no type-test charge stated in the enquiry; confirm")):
        v, why = _pct(name, item, tender)
        if v is None:
            v = default
            assumptions.append(note)
        pcts[name] = (v, why or "default")
    for name, field in (("mfg_pct", "mfg_pct"), ("prof_pct", "prof_pct"), ("insp_pct", "insp_pct")):
        v, why = _pct(name, item, tender)
        if v is None and name == "prof_pct":
            v, why = 0.0, "PROF % 0 – Touhid's costings carry the value addition in MFG % (VA = MFG % + profit %)"
            assumptions.append(why)
        if v is None and tender.get("use_precedents", True):
            pv, dk = _precedent_pct(inp, item, field)
            if pv is not None:
                v, why = pv, f"{name} from Touhid's costing of {item.get('item_code')} in {dk} (precedent) – Touhid to confirm"
                flags.append(f"CHECK: {why}")
        if v is None:
            missing.append(f"{name.replace('_pct', ' %').upper()} (Touhid)")
        pcts[name] = (v, why)
    if intt_override is not None:
        pcts["intt_pct"] = intt_override
    else:
        v, why, rule = _interest(inp, item, tender)
        pcts["intt_pct"] = (v, why) if rule is None else (None, "rule")
    gst, why = _pct("gst_pct", item, tender)
    if gst is None:
        gst, why = 0.18, "GST 18 % as in every Touhid costing – confirm (export / SEZ / deemed export differ)"
        assumptions.append(why)
    pcts["gst_pct"] = (gst, why)

    fr_km, fr_info, f4, n4 = _freight(inp, tender, item, drum_info, kg_total or None)
    assumptions += n4
    for sev, msg in f4:
        (missing if sev == "MISSING" else flags).append(msg if sev == "MISSING" else f"{sev}: {msg}")
    if fr_info and fr_info.get("last_fo_date"):
        data_dates["freight"] = f"last FO {fr_info['last_fo']} {fr_info['last_fo_date']} ({fr_info.get('basis')})"

    out = {"rm_cost": _r2(rm_total) if lines is not None and d else None, "kg_per_km": round(kg_total, 3) if lines is not None else None, "pcts": pcts,
           "heads": heads, "assumptions": assumptions, "flags": flags, "missing": missing, "data_dates": data_dates,
           "rate_date": str(d) if d else None, "basis": basis, "consumption_basis": cons_src, "lines": lines or [], "freight": fr_info}
    ready = lines is not None and d is not None and drum_km is not None and fr_km is not None and not missing
    out["drum_km"] = drum_km
    out["freight_km"] = fr_km
    rd, why_rd = _pct("exworks_round_digits", item, tender)
    out["round_digits"] = int(rd) if rd is not None else -1  # ROUND(…,-1) in the cable template; some conductor sheets use ROUND(…,0)
    if not ready or pcts["intt_pct"][0] is None:
        out["ready"] = ready
        return out
    out["ready"] = True
    _chain(out)
    return out


def _chain(out: dict):
    """The AUTO CALCULATION SHEET chain (CL … M)."""
    p = {k: v[0] for k, v in out["pcts"].items()}
    CL = out["rm_cost"] + out["drum_km"]
    CN, CP, CR = CL * p["extra_cons_pct"], CL * p["mfg_pct"], CL * p["prof_pct"]
    CS = CL + CN + CP + CR
    CU, CW, CY = CS * p["intt_pct"], CS * p["insp_pct"], CS * p["ttr_pct"]
    E = excel_round(CS + CU + CW + CY, out.get("round_digits", -1))
    F = out["freight_km"] if out["freight_km"] is not None else None
    G = excel_roundup(E + F, 0) if F is not None else None
    I = G * p["gst_pct"] if G is not None else None
    J = G + I if G is not None else None
    why = {k: v[1] for k, v in out["pcts"].items()}
    out["heads"] += [
        {"head": "Total RM cost (incl. drum)", "amount": _r2(CL), "working": f"Σ RM {out['rm_cost']:.2f} + drum {out['drum_km']:.2f}", "sheet_cell": "CL"},
        {"head": "Extra consumption (FIRM %)", "pct": p["extra_cons_pct"], "amount": _r2(CN), "working": f"{CL:.2f} × {p['extra_cons_pct']:.4g}", "basis": why["extra_cons_pct"], "sheet_cell": "CN"},
        {"head": "MFG", "pct": p["mfg_pct"], "amount": _r2(CP), "working": f"{CL:.2f} × {p['mfg_pct']:.4g}", "basis": why["mfg_pct"], "sheet_cell": "CP"},
        {"head": "Profit", "pct": p["prof_pct"], "amount": _r2(CR), "working": f"{CL:.2f} × {p['prof_pct']:.4g}", "basis": why["prof_pct"], "sheet_cell": "CR"},
        {"head": "1st ex-works", "amount": _r2(CS), "working": "CL + CN + CP + CR", "sheet_cell": "CS"},
        {"head": "Interest", "pct": p["intt_pct"], "amount": _r2(CU), "working": f"{CS:.2f} × {p['intt_pct']:.4g}", "basis": why["intt_pct"], "sheet_cell": "CU"},
        {"head": "Inspection", "pct": p["insp_pct"], "amount": _r2(CW), "working": f"{CS:.2f} × {p['insp_pct']:.4g}", "basis": why["insp_pct"], "sheet_cell": "CW"},
        {"head": "TTR charges", "pct": p["ttr_pct"], "amount": _r2(CY), "working": f"{CS:.2f} × {p['ttr_pct']:.4g}", "basis": why["ttr_pct"], "sheet_cell": "CY"},
        {"head": "Ex-works per km", "amount": E, "working": f"ROUND({CS + CU + CW + CY:.2f}, {out.get('round_digits', -1)})", "sheet_cell": "E"},
        {"head": "Freight per km", "amount": _r2(F), "working": (out["freight"] or {}).get("working") or (out["freight"] or {}).get("basis") or (out["freight"] or {}).get("source"), "sheet_cell": "F"},
        {"head": "Price incl. freight per km", "amount": G, "working": f"ROUNDUP({E:g} + {F:.2f}, 0)" if G is not None else None, "sheet_cell": "G"},
        {"head": "GST", "pct": p["gst_pct"], "amount": _r2(I), "working": f"{G:g} × {p['gst_pct']:.4g}" if G is not None else None, "basis": why["gst_pct"], "sheet_cell": "I"},
        {"head": "Price incl. GST & freight per km", "amount": _r2(J), "working": "G + I", "sheet_cell": "J"},
    ]
    out.update(CL=CL, CS=CS, E=E, G=G, J=J, docket_value=None)


def price_schedule(tender: dict, items: list[dict], inputs: Inputs | str | None = None, today=None) -> list[dict]:
    """Cost every item of a tender / enquiry with the company's costing logic.

    tender: docket_no, party, utility, quotation_no (blank until sent), quote_date, price_basis ("FIRM" | "VARIABLE"),
            base_date (PV base date), pv_code, pv_ceiling_pct, pv_index_source, delivery {pin, town, district, state,
            km_from_plant} or None (ex-works), dispatch_from ("DHULAGARH" | "KHARAGPUR"), credit_days, lc_usance_days,
            mfg_pct / prof_pct / insp_pct / ttr_pct / intt_pct / extra_cons_pct / gst_pct (docket defaults), use_precedents.
    items:  item_code, item_name, party_item, qty, unit ("KM" or "M"); consumption [{head, rm | erp_rm, kg_per_km, source,
            formula, rate?, rate_source?}] or bom_id / target_kg_per_km; drum_code + drum_length_m (or drum_cost_per_km);
            freight_per_km (optional, with freight_source); the same percentage fields as the tender (item wins).
    Returns one dict per item: heads with workings, cost/price per unit, total, assumptions, flags, missing, data dates.
    """
    inp = inputs if isinstance(inputs, Inputs) else load_inputs(inputs)
    today = _day(today) or _dt.date.today()
    costed = [_cost_item(inp, tender, it, today) for it in items]

    # Interest by rule when neither terms nor the party's last quote are known: docket value decides (advance / 60 days LC).
    if any(c["pcts"]["intt_pct"] == (None, "rule") for c in costed):
        value = 0.0
        for c, it in zip(costed, items):
            if c["ready"]:
                trial = dict(c, heads=[h for h in c["heads"] if "sheet_cell" not in h])
                if trial["pcts"]["intt_pct"][0] is None:
                    trial["pcts"] = dict(trial["pcts"], intt_pct=(0.0, "trial"))
                _chain(trial)
                if trial["J"] is not None:
                    value += trial["J"] * _qty_km(it)
        days = 0 if value < NO_TERMS_THRESHOLD_RS else NO_TERMS_LC_DAYS
        rule = (0.0 if days == 0 else days / 30 * INTEREST_PCT_PER_30_DAYS,
                f"no terms and no last quote for the party: docket value Rs {value:,.0f} (incl. GST, at 0 % interest) "
                + ("< Rs 50 lakh → advance, 0 %" if days == 0 else f"≥ Rs 50 lakh → {days} days LC × 1 %/30 days"))
        costed = [(_cost_item(inp, tender, it, today, intt_override=rule) if c["pcts"]["intt_pct"] == (None, "rule") else c) for c, it in zip(costed, items)]
        for c in costed:
            if c["pcts"]["intt_pct"][1] == rule[1]:
                c["flags"].append("CHECK: interest by the no-terms rule – confirm credit terms")

    rows = []
    for c, it in zip(costed, items):
        q_km = _qty_km(it)
        unit = str(it.get("unit") or "KM").upper()
        per = 1000.0 if unit in ("M", "MTR", "MTRS", "METER", "METRE") else 1.0
        pv = _pv_block(inp, tender, it, c["lines"], c["basis"], c.get("E")) if c["lines"] else None
        if pv and pv.get("pv_risk") and pv["pv_risk"]["rising"]:
            c["flags"].append(f"CHECK (internal): firm offer while the index rose over 3 months – PV risk ≈ Rs {pv['pv_risk']['impact_per_km']:,.0f}/km; note a risk margin")
        if pv and pv.get("basis") == "VARIABLE":
            c["flags"] += [f"CHECK: {u}" for u in pv.get("checks", [])]
            c["flags"] += [f"CHECK: {f['family']}: {_pv.NOT_FOUND}" for f in pv.get("factors", []) if f.get("factor_mt_per_km") is None]
        if pv and pv.get("date_rule") and "not known" in pv["date_rule"]:
            c["flags"].append(f"CHECK: PV {pv['date_rule']} – never guessed")
        ready = c["ready"] and c.get("J") is not None
        rows.append({
            "status": STATUS, "company": COMPANY, "engine_version": ENGINE_VERSION, "docket_no": tender.get("docket_no"),
            "item_code": it.get("item_code"), "item_name": it.get("item_name"), "party_item": it.get("party_item"),
            "qty": it.get("qty"), "unit": unit,
            "rate_basis": c["basis"], "rate_date": c["rate_date"], "consumption_basis": c["consumption_basis"], "kg_per_km": c["kg_per_km"],
            "heads": c["heads"],
            "rm_cost_per_km": c["rm_cost"], "drum_cost_per_km": _r2(c["drum_km"]),
            "material_cost_per_unit": _r2(((c["rm_cost"] or 0) + (c["drum_km"] or 0)) / per) if c["rm_cost"] is not None and c["drum_km"] is not None else None,
            "cost_per_unit": _r2(c["CS"] / per) if ready else None,
            "exworks_per_unit": _r2(c["E"] / per) if ready else None,
            "freight_per_unit": _r2(c["freight_km"] / per) if c.get("freight_km") is not None else None,
            "price_per_unit": _r2(c["J"] / per) if ready else None,
            "price_basis_note": "price per unit incl. freight and GST; ex-works per km = the ERP quotation RATE",
            "total": _r2(c["J"] * q_km) if ready and q_km is not None else None,
            "pv": pv, "assumptions": list(dict.fromkeys(c["assumptions"])), "flags": list(dict.fromkeys(c["flags"])),
            "missing": list(dict.fromkeys(c["missing"])) + ([] if c["pcts"]["intt_pct"][0] is not None else ["interest % / credit terms"]),
            "data_dates": {**c["data_dates"], "inputs_snapshot": inp.built_at},
        })
    return rows


def _qty_km(it: dict):
    q = _num(it.get("qty"))
    if q is None:
        return None
    unit = str(it.get("unit") or "KM").upper()
    return q / 1000.0 if unit in ("M", "MTR", "MTRS", "METER", "METRE") else q


def schedule_rows(rows: list[dict]) -> list[dict]:
    """Flat rows for a bid-pack table (one per item; heads as columns)."""
    flat = []
    for r in rows:
        f = {k: r[k] for k in ("status", "company", "docket_no", "item_code", "item_name", "qty", "unit", "rate_basis", "rate_date", "material_cost_per_unit",
                               "cost_per_unit", "exworks_per_unit", "freight_per_unit", "price_per_unit", "total")}
        for h in r["heads"]:
            if not h["head"].startswith("RM – "):
                f[h["head"]] = h.get("amount")
        f["missing"] = "; ".join(r["missing"])
        f["flags"] = "; ".join(r["flags"])
        flat.append(f)
    return flat


if __name__ == "__main__":  # python cost_engine.py request.json  → prints the schedule as JSON
    import sys
    req = json.load(open(sys.argv[1], encoding="utf-8"))
    print(json.dumps(price_schedule(req["tender"], req["items"], today=req.get("today")), indent=1, ensure_ascii=False, default=str))
