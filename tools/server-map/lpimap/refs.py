"""Reference keys (read-only copies saved by fetch_refs.ts): ERP dumps, SFG views, tender dashboard registers.
Builds the number chain (keys table), the party of each number, phrase lists for matching, and the tender list."""
import json
import os
import re
from collections import defaultdict

from .common import RX_OTHER_NAME as GROUP_RX
from .common import (acronyms, doc_numbers_in, norm_doc_no, parse_any_date, party_display, party_phrase_ok,
                     party_tokens, ref_confidence, ref_key, ref_tokens, SELF, tokens)


def _load(refs_dir, name):
    p = os.path.join(refs_dir, name + ".json")
    if not os.path.exists(p):
        return []
    with open(p, encoding="utf-8") as f:
        rows = json.load(f)
    return rows if isinstance(rows, list) else []


def _s(v):
    return "" if v is None else str(v).strip()


class Refs:
    def __init__(self):
        self.keys = defaultdict(set)          # keyType -> canonical keys known in reference data
        self.edges = set()                    # (keyType, key, parentType, parentKey, rel)  rel: parent | alias
        self.party_of = {}                    # (keyType, key) -> party display name
        self.info = {}                        # (keyType, key) -> {date, item, value, ...}
        self.phrases = []                     # (tokenTuple, keyType, key, confidence)
        self.parties = {}                     # party display name -> role (customer / utility / supplier)
        self.code_name = {}                   # ERP account code -> party name
        self.tenders = {}                     # tkey -> tender dict
        self.tender_items = defaultdict(list)  # TM -> [item names]
        self.counts = {}

    # -------------------------------------------------------------------------------------------------------
    def add_key(self, kt, k):
        if k:
            self.keys[kt].add(k)

    def edge(self, kt, k, pt, pk, rel="parent"):
        if k and pk and (kt, k) != (pt, pk):
            self.add_key(kt, k)
            self.add_key(pt, pk)
            self.edges.add((kt, k, pt, pk, rel))

    def set_party(self, kt, k, name, role="customer"):
        name = party_display(name)
        if k and name and not SELF.search(name):
            self.party_of.setdefault((kt, k), name)
            self.parties.setdefault(name, role)

    def add_phrase(self, kt, k, ref):
        tok = ref_tokens(ref)
        conf = ref_confidence(tok)
        if conf:
            self.phrases.append((tok, kt, k, conf))
        return tok

    def party_po(self, raw, contract, party=None):
        tok = ref_tokens(raw)
        if not tok or not ref_confidence(tok):
            return
        k = "/".join(tok)
        self.edge("party_po", k, "contract", contract, "alias")
        self.add_phrase("party_po", k, raw)
        if party:
            self.set_party("party_po", k, party)


def load_refs(refs_dir):
    R = Refs()
    sfg_tabs = ["sfg_oracle_open_contract", "sfg_oracle_bal_mc_ag_contract", "sfg_oracle_open_mc", "sfg_oracle_prod_ord_ag_open_mc",
                "sfg_oracle_balance_insp_ag_offer", "sfg_oracle_balance_di_ag_ic", "sfg_oracle_balance_inv_ag_di"]
    sfg = {t: _load(refs_dir, t) for t in sfg_tabs}
    tdump = _load(refs_dir, "sheet_TENDER_DUMP")
    qdump = _load(refs_dir, "sheet_QTN_DUMP")
    cdump = _load(refs_dir, "sheet_CONT_DUMP")
    grn = _load(refs_dir, "sheet_GRN")
    execs = _load(refs_dir, "dash_executive-tenders")
    # ERP item list (SALES ENQUIRY ITEM LIST ERP 11): sheet export or a CSV dropped into refs\item_list.csv
    R.item_names = {}
    items = _load(refs_dir, "sheet_ITEM_LIST")
    ip = os.path.join(refs_dir, "item_list.csv")
    if not items and os.path.exists(ip):
        import csv
        with open(ip, newline="", encoding="utf-8-sig", errors="ignore") as f:
            items = list(csv.DictReader(f))
    for r in items:
        low = {str(k).upper().strip(): v for k, v in r.items() if k}
        code = next((_s(v) for k, v in low.items() if "CODE" in k), "")
        name = next((_s(v) for k, v in low.items() if "NAME" in k or "DESC" in k), "")
        if code and name:
            R.item_names[code] = name
    emd = _load(refs_dir, "dash_emd")
    R.counts = {"TENDER DUMP": len(tdump), "QTN DUMP": len(qdump), "CONT DUMP": len(cdump), "GRN": len(grn),
                "executive tenders": len(execs), "EMD register": len(emd), "ERP item list": len(items), **{t: len(v) for t, v in sfg.items()}}

    # account code -> name (SFG views carry ACC_NAME; QTN DUMP carries CLIENT; TENDER DUMP the utility / customer)
    for rows in sfg.values():
        for r in rows:
            if r.get("ACC_CODE") and r.get("ACC_NAME"):
                R.code_name.setdefault(_s(r["ACC_CODE"]), party_display(r["ACC_NAME"]))
    for r in tdump:
        for c, n in (("UTILITY CODE", "UTILITY NAME"), ("CUSTOMER CODE", "CUSTOMER NAME")):
            if r.get(c) and r.get(n):
                R.code_name.setdefault(_s(r[c]), party_display(r[n]))
    for r in qdump:
        if r.get("ACC_CODE") and r.get("CLIENT"):
            R.code_name.setdefault(_s(r["ACC_CODE"]), party_display(r["CLIENT"]))

    # ---- tenders (TENDER DUMP)
    for r in tdump:
        tm = norm_doc_no(r.get("VRNO"))
        if not tm:
            continue
        R.add_key("tender", tm)
        org = party_display(r.get("UTILITY NAME") or r.get("CUSTOMER NAME"))
        R.set_party("tender", tm, org, "utility")
        if r.get("CUSTOMER NAME"):
            R.set_party("tender", tm, r.get("CUSTOMER NAME"), "utility")
        ref = _s(r.get("TENDER REFNO"))
        rk = ref_key(ref)
        if rk:
            R.edge("tender_ref", rk, "tender", tm, "alias")
            R.add_phrase("tender_ref", rk, ref)
        R.tenders[tm] = {"tkey": tm, "tm": tm, "refNo": ref, "refKey": rk, "org": org,
                         "desc": _s(r.get("TENDER DESC")), "type": _s(r.get("TENDER TYPE NAME")),
                         "dueDate": parse_any_date(r.get("DUE DATE")), "submitted": parse_any_date(r.get("BID SUBMITTED DATE")),
                         "vrDate": parse_any_date(r.get("VRDATE")), "emd": "", "bg": "", "docket": "", "source": "ERP TENDER DUMP",
                         "minQtnLakh": _s(r.get("MIN QTN AMT (LAKHS)")), "maxQtnLakh": _s(r.get("MAX QTN AMT (LAKHS)"))}
        R.info[("tender", tm)] = {"date": R.tenders[tm]["vrDate"], "item": R.tenders[tm]["desc"]}

    # ---- quotations
    for r in qdump:
        q = norm_doc_no(r.get("QUOTATION_NO"))
        if not q:
            continue
        R.add_key("quotation", q)
        tm = norm_doc_no(r.get("TENDER_VRNO"))
        if tm:
            R.edge("quotation", q, "tender", tm)
            nm = R.item_names.get(_s(r.get("ITEM_CODE"))) or _s(r.get("ITEM_NAME"))
            if nm:
                R.tender_items[tm].append({"item_code": _s(r.get("ITEM_CODE")), "item_name": nm, "qty": _s(r.get("QUOTATION_QTY")),
                                           "unit": _s(r.get("UM")) or "KM", "quotation_no": q})
        e = norm_doc_no(r.get("ENQUIRY_NO"))
        if e:
            R.edge("quotation", q, "enquiry", e)
        c = norm_doc_no(r.get("CONTRACT_NO"))
        if c:
            R.edge("contract", c, "quotation", q)
        R.set_party("quotation", q, r.get("CLIENT") or R.code_name.get(_s(r.get("ACC_CODE"))))
        R.info.setdefault(("quotation", q), {"date": parse_any_date(r.get("QUOTATION_DATE")), "item": _s(r.get("ITEM_NAME"))})

    # ---- contracts (CONT DUMP, all years)
    for r in cdump:
        c = norm_doc_no(r.get("CONTRACT_NO"))
        if not c:
            continue
        R.add_key("contract", c)
        q = norm_doc_no(r.get("QUOTATION_NO"))
        if q:
            R.edge("contract", c, "quotation", q)
        tm = norm_doc_no(r.get("TENDER_VRNO"))
        if tm:
            R.edge("contract", c, "tender", tm)
        party = R.code_name.get(_s(r.get("CUSTOMER_CODE")))
        if party:
            R.set_party("contract", c, party)
        if r.get("PARTY_ORDER_NO"):
            R.party_po(r["PARTY_ORDER_NO"], c, party)
        inf = R.info.setdefault(("contract", c), {"date": parse_any_date(r.get("CONTRACT_DATE")), "items": [], "value": 0.0,
                                                  "partyOrder": _s(r.get("PARTY_ORDER_NO"))})
        inf["items"].append(_s(r.get("ITEM_NAME")))
        try:
            inf["value"] += float(r.get("CONT_VALUE") or 0)
        except ValueError:
            pass

    # ---- SFG live views (open lines)
    for t in ("sfg_oracle_open_contract", "sfg_oracle_bal_mc_ag_contract"):
        for r in sfg[t]:
            c = norm_doc_no(r.get("VRNO"))
            if not c:
                continue
            R.add_key("contract", c)
            for col, kt in (("ENQUIRY_VRNO", "enquiry"), ("QUOTATION_VRNO", "quotation"), ("TENDER_VRNO", "tender")):
                k = norm_doc_no(r.get(col))
                if k:
                    R.edge("contract", c, kt, k)
            for mc in doc_numbers_in(r.get("VRNO_SO")):
                R.edge("mc", mc, "contract", c)
            R.set_party("contract", c, r.get("ACC_NAME"))
            if r.get("PARTYREFNO"):
                R.party_po(r["PARTYREFNO"], c, r.get("ACC_NAME"))
    for r in sfg["sfg_oracle_open_mc"]:
        mc, c = norm_doc_no(r.get("VRNO")), norm_doc_no(r.get("CONTRACT_VRNO"))
        if mc and c:
            R.edge("mc", mc, "contract", c)
            R.set_party("mc", mc, r.get("ACC_NAME"))
            if r.get("PARTYREFNO"):
                R.party_po(r["PARTYREFNO"], c, r.get("ACC_NAME"))
    for r in sfg["sfg_oracle_prod_ord_ag_open_mc"]:
        p, mc, c = norm_doc_no(r.get("PORD_NO")), norm_doc_no(r.get("MC_NO")), norm_doc_no(r.get("CONTRACT_VRNO"))
        if p and mc:
            R.edge("prod_order", p, "mc", mc)
        if mc and c:
            R.edge("mc", mc, "contract", c)
    for r in sfg["sfg_oracle_balance_insp_ag_offer"]:
        o, mc, c = norm_doc_no(r.get("OFFER_VRNO")), norm_doc_no(r.get("MC_VRNO")), norm_doc_no(r.get("CONTRACT_VRNO"))
        if o and mc:
            R.edge("offer", o, "mc", mc)
        if mc and c:
            R.edge("mc", mc, "contract", c)
    for r in sfg["sfg_oracle_balance_di_ag_ic"]:
        i, o, mc = norm_doc_no(r.get("INSPECTION_VRNO")), norm_doc_no(r.get("ORDER_VRNO")), norm_doc_no(r.get("MC_VRNO"))
        d = norm_doc_no(r.get("LAST_DI_VRNO"))
        if i and o:
            R.edge("inspection", i, "offer", o)
        if o and mc:
            R.edge("offer", o, "mc", mc)
        if d and i:
            R.edge("di", d, "inspection", i)
        R.set_party("inspection", i, r.get("ACC_NAME"))
    for r in sfg["sfg_oracle_balance_inv_ag_di"]:
        d, mc, c = norm_doc_no(r.get("DI_NO")), norm_doc_no(r.get("MC_NO")), norm_doc_no(r.get("CONTRACT_NO"))
        if d and mc:
            R.edge("di", d, "mc", mc)
        if mc and c:
            R.edge("mc", mc, "contract", c)

    # ---- supplies: vendor PO -> GRN -> freight order, supplier
    for r in grn:
        po, g, fo = norm_doc_no(r.get("Purc Order No.")), norm_doc_no(r.get("Grn Number")), norm_doc_no(r.get("Freight Order"))
        sup = r.get("Supplier Name")
        if po:
            R.add_key("vendor_po", po)
            R.set_party("vendor_po", po, sup, "supplier")
        if g and po:
            R.edge("grn", g, "vendor_po", po)
        if g:
            R.set_party("grn", g, sup, "supplier")
            R.info.setdefault(("grn", g), {"date": parse_any_date(r.get("Grn Date")), "item": _s(r.get("Item Name"))})
        if fo and g:
            R.edge("freight_order", fo, "grn", g)
        if sup and r.get("Supplier Code"):
            R.code_name.setdefault(_s(r["Supplier Code"]), party_display(sup))

    # ---- tender dashboard registers (executive tenders, EMD / BG)
    by_ref = {t["refKey"]: t for t in R.tenders.values() if t["refKey"]}
    for r in execs:
        ref = _s(r.get("tenderNoNitNo")).strip("-").strip()
        rk = ref_key(ref)
        if not rk:
            continue
        R.add_key("tender_ref", rk)
        R.add_phrase("tender_ref", rk, ref)
        R.set_party("tender_ref", rk, r.get("nameOfTheClient"), "utility")
        dk = _s(r.get("docketNo"))
        if dk.isdigit():
            R.edge("docket", f"ENQ-{int(dk)}", "tender_ref", rk)
        q = norm_doc_no(r.get("quotationNo"))
        if q:
            R.edge("quotation", q, "tender_ref", rk)
        t = by_ref.get(rk)
        if t is None:
            t = {"tkey": "REF:" + rk, "tm": "", "refNo": ref, "refKey": rk, "org": party_display(r.get("nameOfTheClient")),
                 "desc": "", "type": "", "dueDate": "", "submitted": "", "vrDate": "", "emd": "", "bg": "", "docket": "",
                 "source": "Tender dashboard", "minQtnLakh": "", "maxQtnLakh": ""}
            R.tenders[t["tkey"]] = t
            by_ref[rk] = t
        t["desc"] = t["desc"] or _s(r.get("nameOfWorkDescription"))
        t["type"] = t["type"] or _s(r.get("typeOfTender"))
        t["dueDate"] = t["dueDate"] or parse_any_date(r.get("lastDateOfSubmission"))
        t["submitted"] = t["submitted"] or parse_any_date(r.get("tenderSubmittedDate"))
        t["emd"] = t["emd"] or _s(r.get("emdAmountRs"))
        t["docket"] = t["docket"] or (dk if dk.isdigit() else "")
        t["decision"] = _s(r.get("managementDecision"))
        t["participated"] = _s(r.get("participated"))
        t["loiPo"] = _s(r.get("loiPoNoAndDate"))
        t["execDesc"] = _s(r.get("nameOfWorkDescription"))
    for r in emd:
        bg = _s(r.get("bgNo"))
        rk = ref_key(r.get("tenderNo"))
        tm = norm_doc_no(r.get("tmNo"))
        if not bg or len(bg) < 6:
            continue
        bgk = "/".join(tokens(bg))
        if rk:
            R.edge("bg", bgk, "tender_ref", rk)
        if tm:
            R.edge("bg", bgk, "tender", tm)
        if not rk and not tm:
            R.add_key("bg", bgk)
        R.add_phrase("bg", bgk, bg)
        R.set_party("bg", bgk, r.get("customerName"), "utility")
        t = (R.tenders.get(tm) if tm else None) or by_ref.get(rk)
        if t is not None:
            t["bg"] = t["bg"] or bg
            t["emd"] = t["emd"] or _s(r.get("bgAmtLocal"))
            t["bgExpiry"] = parse_any_date(r.get("expiryDate"))
    canonicalise_parties(R)
    for t in R.tenders.values():
        t["org"] = R.party_alias.get(t["org"], t["org"])
    return R


RX_PAREN = re.compile(r"\(.*?\)")


def canonicalise_parties(R):
    """One display name per party: 'X LIMITED', 'X (XL)' and 'XL' become the same party (longest full name wins)."""
    groups = defaultdict(list)
    for name in R.parties:
        groups[party_tokens(RX_PAREN.sub(" ", name))].append(name)
    canon = {}
    for names in groups.values():
        best = max(names, key=lambda n: (len(RX_PAREN.sub("", n)), n))
        best = party_display(RX_PAREN.sub(" ", best)) or best
        for n in names:
            canon[n] = best
    acr = defaultdict(set)  # single-word names that are the unique acronym of one full name
    for n in set(canon.values()):
        if len(party_tokens(n)) >= 3:
            for a in acronyms(n):
                acr[a].add(n)
    for n in list(canon):
        tok = party_tokens(n)
        if len(tok) == 1 and len(acr.get(tok[0], ())) == 1:
            canon[n] = next(iter(acr[tok[0]]))
    R.party_alias = canon
    R.party_of = {k: canon.get(v, v) for k, v in R.party_of.items()}
    parties = {}
    for n, role in R.parties.items():
        c = canon.get(n, n)
        if parties.get(c) != "customer":
            parties[c] = role
    R.parties = parties
    R.party_variants = defaultdict(set)
    for n, c in canon.items():
        R.party_variants[c].add(n)


ACRONYM_STOP = {"COPY", "FILE", "DATA", "BEST", "SALE", "SALES", "BILL", "PAGE", "SCAN", "LIST", "NOTE", "FORM", "WORK", "MAIL",
                "PLAN", "CASH", "BANK", "TEST", "DRAW", "CARD", "ROAD", "CALL", "MAKE", "DONE", "FINAL", "SHEET", "BOOK", "LOAD",
                "TAPE", "WIRE", "ROLL", "PIPE", "TOOL", "PART", "UNIT", "ITEM", "RATE", "COST", "TIME", "DATE", "YEAR", "MONTH",
                "INDIA", "STEEL", "POWER", "CABLE", "SOLAR", "AGRO", "TECH", "INFO", "HOME", "SITE", "LINE", "MAIN", "BASE"}


def party_phrases(R):
    """(tokens, keyType, partyName, confidence) for party / supplier names and unique acronyms."""
    out, acr = [], defaultdict(set)
    variants = getattr(R, "party_variants", {})
    for name, role in R.parties.items():
        if GROUP_RX.search(name):
            continue  # group companies (UIC, GMD, Ceebuild, Dailmer) are not matched as parties by name
        kt = "supplier" if role == "supplier" else "party"
        for v in variants.get(name, {name}) | {name}:
            tok = party_tokens(re.sub(r"\(.*?\)", " ", v))
            if party_phrase_ok(tok):
                out.append((tok, kt, name, "medium"))
            for a in acronyms(v):
                acr[a].add((kt, name))
            if len(party_tokens(v)) == 1 and len(v) >= 4:
                acr[party_tokens(v)[0]].add((kt, name))
    for a, owners in acr.items():
        if len(owners) == 1 and a not in ACRONYM_STOP:
            kt, name = next(iter(owners))
            out.append(((a,), kt, name, "low"))
    return out
