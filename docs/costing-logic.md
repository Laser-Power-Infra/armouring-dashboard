# Laser Power & Infra Limited – cable costing logic (source of truth for the cost engine)

Status of everything produced from this logic: **"Prepared by engine – review by Touhid Alam"**. Nothing is approved by the
engine. This file lists formulas and source names only; it holds no customer prices.

**Source of truth:** *LASER costing project instructions, 11-Nov-2026, section 4* (Puja Agarwal), with Puja's standing
rules of 23-Nov-2026 (they override older notes), reconciled with what the company's costings actually do:

* Touhid Alam's costing workbooks `Costing_<docket> - Touhid Sk.xlsx` (98 read, Sheet1 + "AUTO CALCULATION SHEET (2)"),
  linked from the CLAUDE COSTINGS sheet (tabs TOUHID ITEMS, CLAUDE COSTING SHEETS col I);
* the CLAUDE COSTINGS Google Sheet `108aUfQhqlXK1c7Lb9Gea7d4UqW2INuACfZv2186Onus` (earlier costings, reviewed by Touhid);
* the Circulars Google Sheet `1qATwj8rCRpyzpto_-ErKEbjKrEVEfAp0DLGJE7K47Go` (RM rates and PV).

Differences between the instructions and the sheets are listed in §12; open points in §13 ("to confirm with Puja /
Touhid"). Code: `tools/costing/` (`cost_engine.py`, `pv.py`, `refresh_inputs.ts`; tests in `tools/costing/tests/`).

---

## 1. Cost build-up (Touhid / "Costing_21" format)

RM rate × consumption, then MFG %, profit %, interest %, inspection % and TTR %, then freight, then GST.
"VA" (value addition) = MFG % + profit % combined. Per km of cable. Exactly the AUTO CALCULATION SHEET (2) formulas:

| Cell | Head | Formula (sheet) | Engine |
|---|---|---|---|
| N3:CF3 | RM rate per RM | `=IFERROR(VLOOKUP(<RM>,Sheet1!<head cols>,2,0),0)` – the rate column of Sheet1, or typed | DAILY RM RATES on the rate date (§3) |
| N4:CF4 | consumption kg/km per RM | `=IFERROR(VLOOKUP(<RM>,Sheet1!<head cols>,3,0),0)` | consumption lines (§4) |
| CK | Drum cost per km | `=Sheet1!BZ` | §5 |
| CL | Total RM cost | `=SUMPRODUCT($N$3:$CF$3,N4:CF4)+CK4` (a second block may use rate row 7) | Σ rate × kg + drum/km |
| CN | Extra consumption value | `=CL*CM` (CM = Sheet1 "FIRM %") | `extra_cons_pct`, 0 unless given |
| CP | MFG value | `=CL*CO` | `mfg_pct` |
| CR | Profit value | `=CL*CQ` | `prof_pct` (0: VA is carried in MFG %) |
| CS | 1st ex-works | `=CL+CN+CP+CR` | |
| CU | Interest value | `=CS*CT` | §7 |
| CW | Inspection value | `=CS*CV` | `insp_pct` |
| CY | TTR charges value | `=CX*CS` | `ttr_pct`, 0 when no type-test charge is stated |
| E | **Ex-works per km** | `=ROUND((CS+CU+CW+CY),-1)` – nearest Rs 10 (7 conductor rows use `ROUND(…,0)`) | `exworks_round_digits`, default −1 |
| F | Freight per km | `=Sheet1!CP` or typed | §6 |
| G | Price incl. freight | `=ROUNDUP((E+F),0)` | |
| H, I | GST %, GST value | `=Sheet1!CR`, `=G*H` | 18 % in every costing read |
| J | Price incl. GST & freight per km | `=G+I` | `price_per_unit` |
| M | Total | `=J*K` (K = qty, km) | `total` |

The ERP quotation **RATE** (QTN DUMP) = column **E** (checked: e.g. ENQ-21330, all 20 lines). Excel ROUND is half away
from zero; the engine uses the same (`excel_round`, `excel_roundup`).

**Sheet1** (input layout, 104 columns): DOCKET NO., Base Date, ITEM CODE, PROPOSE ERP ITEM NAME, Propose Drum Type; then
per head four columns *RM name / RM Rate / Weight / Cost* for: Insulation Screening (Metallic), Conductor, AL ALLOY,
Insulation Screening (Non-Metallic), Insulation, Poly Tape, Inner Sheath, Armouring, Outer Sheath, Filler, Grease, Water
Swellable Tape, Semi Conducting Water Swellable Tape, Semicon Tape, Glass Fiber Tape, Copper Wire 0.8 MM, Rubberized
Cotton Tape, Water Tight Compound; then Drum Cost Per KM, Total RM Cost, FIRM %, Firm Value, MFG%, MFG Value, PROF%,
Profit Value, 1st EX-Works, Intt %, Intt Value, insp%, Insp Value, TTR CHARGES%, TTR Value, EX-Works Per KM, Freight Per
KM, Price Including Freight Per KM, GST %, GST Value, Price Including GST & Freight Per KM, QTY, Unit, Total Price,
PARTY LENGTH, DRUM CODE, DRUM SIZE. Sheet1 values are exported numbers (no formulas); the AUTO CALCULATION SHEET is the
calculation that was quoted (it may override a rate, e.g. FRLSH PVC, and adds inspection).

The bid-pack output mirrors this layout (heads in this order, `sheet_cell` on each head). The per-docket template
`ENQ-<docket>_Costing_Claude.xlsx` (Drive folder 1eqSHDVQlL3KHRx67uGoAHwDEspJrdeHn) could not be read by the service
account or the Drive connector; Touhid's workbooks have the same Sheet1 + AUTO CALCULATION SHEET structure.

## 2. Inputs and their sources

All read-only. `tools/costing/refresh_inputs.ts` builds `tools/costing/inputs/snapshot.json` (not committed). Every
source below is **pending MD approval** (standing rule: a data source is used only once recorded here as approved by MD).

| Input | Source | Used for |
|---|---|---|
| RM rates (firm / PV base date) | Circulars › **DAILY RM RATES** (row per date; header "Alumimium Alloy" spelled so). Recent rows are typed values; 2021 rows derive Alumimium from `'BALCO DECLARED'!L/1000+2` and Alumimium Alloy `=Alumimium+9` | §3 |
| Non-chain BOM RM rates | Circulars › **DAILY MKT CP** (row 2 = ERP RM item names, row 3 SOURCE, row 4 UOM, rows 5+ by date; pre-filled ahead of today – rows after the read date are dropped) | §3 |
| Consumption (actual production) | MASTER BOM ACTUAL `1pdw9cLlIS2JsS-5zQxnW2sEtM5THrIF6hPra6mmOGb8` › **NON CHAIN BOM** (row 2 head, row 3 ERP RM item, row 4+ BOM: FG Item, ITEM SCHEDULE, Item Name, BOM Code, IS BOM TOTAL `=XLOOKUP(A,'MRP/IS'!C:C,'MRP/IS'!K:K)`, % DIF FROM IS, TOTAL `=SUM(H:GX)`) and **MRP/IS** (IS BOMs of new items, with "Claude Observations – IS deviation check") | §4 |
| BOM cross-check | SFG Data API `oracle_bom_rm_master` (ERP BOM lines per BOM_ID) – in place of Power BI "BOM Approval (P)", which is not readable here | §4 |
| Drum cost | CLAUDE COSTINGS › **DRUM MASTER** col N "BOM Drum Cost (Rs) w.e.f. 04-Nov-2026", col D old rate; detail in **DRUM BOM COST** | §5 |
| Drum precedent | SFG Data API `load_bom_data` (drum code + packing length fixed at MC) | §5 (only when the length matches) |
| Freight | CLAUDE COSTINGS › **FREIGHT RATES** (from Power BI "FREIGHT HISTORY RECORD": route × vehicle, LAST_RATE, MEDIAN, BASIS, RATE_FOR_COSTING_PER_TRUCK, RS_PER_MT_FOR_COSTING), **FREIGHT ABNORMAL**, **DRUMS PER TRUCK MASTER** | §6 |
| Precedents | CLAUDE COSTINGS › **TOUHID ITEMS** (Touhid's MFG % / interest per docket and item), CLAUDE COSTING SHEETS / SUMMARY (docket → party, quotation) | §7, §8 |
| ERP quotations | TENDER DUMP (Copy - auto sync) `1N0JX5fOqta71lKGA99iOz9OZ66MtQOn7dlGxhqtzR4w` › **QTN DUMP** (RATE = ex-works/km) | comparatives, party's last quote |
| PV | Circulars › **PV INDEX MONTHLY** (IEEMA monthly, circular and provisional), PV DATE RULE MAP; factors only from the MD Work circulars (§9) | §9 |

**Dockets and items** enter through one small function pair, `readDockets()` / `readItems()` in `refresh_inputs.ts`
(today: CLAUDE COSTINGS SUMMARY / CLAUDE COSTING SHEETS / ITEM COSTING / RM DETAIL). Smartsheet ("Sales Enquiry 3",
"SALES ENQUIRY ITEM LIST ERP 10/11") is being replaced by the office-app database on the office server (Puja,
10-Dec-26); switching is a change to those two functions only. The engine itself never reads Smartsheet or any
docket source: the bid-pack service passes `tender` and `items`. The current item list is ERP 11; ERP 10 and 9 are full
but are still checked for duplicates by whoever builds the item list.

## 3. RM rates and the rate date

* **FIRM** (no PV clause, or not stated): today's DAILY RM RATES row. Quotation already sent (Quotation No. filled):
  the quote date = base date. Offer not yet sent: the current date's rates.
* **VARIABLE** (PV clause): the rates on the enquiry's / tender's **PV base date** (from the docket, not the quote date).
* No row for the date: the latest earlier row with that RM, and the note "no DAILY RM RATES row for <d>; row of <d'> used".
* Non-chain BOM lines (ERP RM item names) take **DAILY MKT CP**, each RM carried forward from its last-updated date
  (Power BI "BOM Approval (P)" is the update record) through the rate date.
* An RM in neither tab (HTLS, quad, other proposed RM) needs a rate with the item and is noted "proposed RM – not in RM
  cost sheet". Quad cables per RDSO.

Check on 98 Touhid workbooks: 1,087 of 1,148 RM rate entries (item × RM) equal DAILY RM RATES on the costing's base date;
the rest are typed overrides (mostly Al / Al alloy, FRLSH PVC, PVC MB compounds).

## 4. Consumption (kg/km)

Practical production tolerances, never minimum spec values; each RM line carries a source and a formula. Never guessed.
Source order: (1) this docket's spec; (2) spec of another docket of the same utility; (3) an approved GTP; (4) a GTP sent
to the same utility; (5) the relevant IS, calculated practically, citing the clause – so every item gets a figure.
Consumption from a GTP = what production actually uses = the matching **non-chain BOM** (NON CHAIN BOM tab, total within
±1 %); MRP/IS tab for new-item BOMs + OD. MC-stage BOM = non-chain BOM (never the chain BOM).

Engine order: consumption lines given with the item (a line without source/formula is a MAJOR flag) → `bom_id` → the
item code's only non-chain BOM → the one within ±1 % of `target_kg_per_km` (GTP/spec total). Several candidates or none:
not priced, `missing` lists the candidates.

**BOM cross-check** (BOM study, 12-Nov-26): a costing that uses a non-chain BOM is compared with the same BOM ID in the
ERP BOM; any material whose kg differs (> 0.5 kg or 0.5 %) is flagged "BOM differs between NON CHAIN BOM and BOM
Approval – check". BOMs are never corrected by the engine.

## 5. Drum

DRUM MASTER col N "BOM Drum Cost (Rs) w.e.f. 04-Nov-2026" = drum BOM × last purchase rate + making charge Rs 150/drum up to
54" flange, Rs 200 above (formerly Rs 350 – old costings at 350 are to be flagged). Drum BOM rates: leggings latest Rs/CFT,
flanges that flange's last rate, bolts / tie rods / bush plates at kg rates (DRUM BOM COST tab; legging CFT corrected to
1.16× net where the BOM CFT is outside 1.10–1.30×, pending Puja). **N = 0 → returnable drum, cost 0.** N blank → col D
(old costing rate) and the drum is listed for Puja. Reuse a drum cost only when drum type and length match the spec.
`drum/km = drum cost ÷ km per drum` (party length, else standard length). Master data is never changed.

## 6. Freight

FREIGHT RATES tab: dispatch from Dhulagarh or Kharagpur, by route × vehicle. Rates within 6 months as they are, older +5 %
(already in RATE_FOR_COSTING_PER_TRUCK / RS_PER_MT_FOR_COSTING). Several rates for the same vehicle → the lowest. Full
truck, never part-load; actual history, never assumptions; never a route in FREIGHT ABNORMAL (excluded by FO and by
PIN × vehicle).

`freight/km = truck rate ÷ (drums per truck × km per drum)` with drums per truck = MAX_DRUMS_PER_TRUCK of DRUMS PER TRUCK
MASTER for that truck type and drum size; cross-check `RS_PER_MT × cable MT/km` shown. No exact destination → nearest:
same PIN → same first 4 digits → first 3 → same town/district → same state at the closest km (±15 %) from the same plant
(PIN circle used for state; km from the tender), the substitute noted. Nothing → "to be confirmed" (item not priced).
No delivery location → ex-works, freight 0.

Engine choice where the tender does not fix it: of the vehicles with drums-per-truck data on the matched route, the one
with the lowest freight per km (alternatives listed) – to confirm (§13).

## 7. Interest

1 % per 30 days of credit, LC usance included: `Intt % = (credit days + usance days) / 30 × 1 %`. No terms in the enquiry →
the party's last quote (engine: the party's latest costing in TOUHID ITEMS with an interest %); no last quote → advance
for dockets below Rs 50 lakh, 60 days LC (2 %) above. The engine decides the docket value at 0 % interest, incl. GST.

## 8. MFG %, profit %, inspection %, TTR %, extra consumption, GST

No rule fixes these; they are Touhid's commercial inputs. The engine never invents them: given per item or per docket,
else (if `use_precedents`) Touhid's latest costing of the same item code (flagged CHECK), else the item is not priced
and `missing` says "MFG % (Touhid)". Seen in the 98 workbooks: MFG 2–40 %, profit 0 (VA carried in MFG %), interest 0–5 %,
inspection 0.25–2 % (1 % in 193 rows, 0.5 % in 80), TTR 0 except 2 rows, extra consumption 0 except 6 rows (1 %),
GST 18 %. Defaults used and noted: extra consumption 0, TTR 0 (no type-test charge stated), profit 0, GST 18 %.

## 9. Price variation (PV) – `tools/costing/pv.py`

Mirrors `lib/sales/pv.ts`, `lib/sales/pv-timing.ts` and `lib/sales/pv-sheet.ts`; an importable module so it can move into
the single app (enquiry → quotation, tenders, GTP, performance certificates, PV).

* Basis: FIRM = today's DAILY RM RATES; VARIABLE = RM rates on the PV base date, and the offer states the base prices.
* Indices: Circulars › PV INDEX MONTHLY (IEEMA monthly; `=LET(…)` over IEEMA CABLES, 1st-of-month circular rows plus a
  PROVISIONAL next month for the main metals), IEEMA CABLES, PV ITEM FACTORS, PV FACTOR MASTER, PV PROV open contracts
  (the half-built PV system), PV DATE RULE MAP. Cables use IEEMA; conductors the IEEMA / CACMAI conductor index named in
  the tender. Families: AL, COPPER, STEEL, POLYMER, PVC, XLPE, ZINC, LABOUR.
* **Factors come only from the circulars** in `S:\MD Work\ALU price history\ieema circular` and `…\cacmai circular`
  (PDFs). A family without a circular factor is reported **"PV factor – circular not found"** – never derived from the BOM
  or from PV PROV open contracts. A circular factor is checked against the costing's consumption (±3 %).
* Formula: `PV per unit = Σ factor × (index at the applicable date − index at the base date)`, held within ±20 % of the
  base price (ceiling 20 % unless the tender says otherwise).
* Date rules (ERP PV codes): PVD = offer −30 days, PVG = offer −15, PV4 = dispatch −30; PVE, PVF, PV7–PVC: "rule not known",
  never guessed. PV Days codes (PMA-IE, PMA-CA, PMD-*, 1WDPM-*, LWDPM-CA, 15DP-CA, 30DP-CA) are separate from the ERP codes.
* Engine output: VARIABLE → base date, base prices per family, factor per family with its circular, the formula and
  checks. FIRM → an internal PV-risk line (latest index month vs 3 months earlier, weighted by the consumption).

## 10. CLAUDE COSTINGS sheet – formulas found

* **SUMMARY**: G `=COUNTIF('ITEM COSTING'!B:B,A)`, I `=SUMIFS('ITEM COSTING'!AP:AP,…)` (Claude total), J the same on AQ
  (Touhid total at enquiry qty), K/L difference and %.
* **ITEM COSTING** (per item): M RM cost `=SUMIFS('RM DETAIL'!L:L,'RM DETAIL'!A:A,A)`, O kg `=SUMIFS('RM DETAIL'!H:H,…)`;
  Touhid columns by `INDEX('TOUHID ITEMS'!…,MATCH(docket|code,…))`; X 1st EXW `=(M+Q)*(1+S+T+V)`;
  AF EXW `=ROUND(X*(1+Z+AB+AD),-1)`; AL `=ROUNDUP(AF+AJ,0)`; AN `=AL*(1+AM)`; AP `=AN*I`; AQ `=AO*I`.
  Same chain as §1 (MFG on RM + drum; interest / inspection / TTR on 1st ex-works).
* **RM DETAIL**: K rate `=INDEX('RM RATES'!B,MATCH(RM,'RM RATES'!A,0))` (RM RATES tab = DAILY RM RATES of 28-Oct-2026),
  L `=H*K`; E (item schedule) by IMPORTRANGE of LASER BOM MASTER `1du18RLUMghlObm7cb3kogX7n5s4OWTYXSMAxjx695wg`
  › BOM MASTER MD SIR (currently #REF!); Touhid weights / rates from TOUHID RM.
* **PENDING COSTINGS**: L EXW `=ROUND((H+I)*(1+J)*(1+K),-1)` (MFG then inspection, multiplicative), O
  `=ROUNDUP(L+M,0)*(1+N)`, P per metre `=ROUND(O/1000,2)`, S `=O*Q`.
* **DRUM BOM COST**, **DRUM MASTER**, **DRUMS PER TRUCK MASTER**, **FREIGHT RATES**, **FREIGHT ABNORMAL**, **REQ MULTIPLE
  FO**, **DRUM LINES (old costings)**, **TOUHID ITEMS / TOUHID RM**: values (no formulas).
* Other sheets referenced by formulas: MASTER BOM ACTUAL (MRP/IS, NON CHAIN BOM by IMPORTRANGE in PV ITEM FACTORS),
  LASER BOM MASTER (BOM MASTER MD SIR), BALCO DECLARED (Circulars, old DAILY RM RATES rows).

## 11. Engine interface (bid-pack service, `tools/server-map/`)

```python
import sys; sys.path.insert(0, "tools/costing")
from cost_engine import price_schedule, schedule_rows
rows = price_schedule(tender, items)          # inputs: tools/costing/inputs/snapshot.json (or COSTING_INPUTS env)
```
`tender`: docket_no, party, utility, quotation_no (blank until sent), quote_date, price_basis (FIRM / VARIABLE), base_date
(PV base date from the docket), pv_code, pv_ceiling_pct, pv_index_source, pv_factors, delivery {pin, town, district,
km_from_plant} or None, dispatch_from, credit_days, lc_usance_days, and docket-level mfg_pct / prof_pct / insp_pct /
ttr_pct / intt_pct / extra_cons_pct / gst_pct, use_precedents.
`items`: item_code, item_name, party_item, qty, unit (KM or M), consumption [{head, rm | erp_rm, kg_per_km, source,
formula}] or bom_id / target_kg_per_km, drum_code + drum_length_m, the same percentages, pv_factors.
Each row: status, company ("Laser Power & Infra Limited"), heads (amount, working, basis, source, sheet_cell),
material/cost/ex-works/freight/price per unit, total, rate basis and date, pv, assumptions, flags (MAJOR / CHECK / LIST),
missing (item not priced while non-empty), data_dates. `schedule_rows()` flattens it for a table. CLI:
`python tools/costing/cost_engine.py request.json`.

## 12. Validation and differences found

* Touhid workbooks (`analysis/validate.py`): with the sheet's own rates the engine reproduces ex-works exactly on 252 of
  261 comparable items (the rest: unrounded `=CS+CU+CW+CY` variants and drum-only items); looking the rates up itself in
  DAILY RM RATES, 218 of 261 items are within 0.5 % of the sheet's price incl. GST & freight, and 74 dockets are within
  0.5 % on every item (e.g. ENQ-21330 20/20, ENQ-21422 11/11, ENQ-21561 16/16, ENQ-21737 8/8, ENQ-21688 7/7, ENQ-21662 5/5).
  The others differ by typed rate overrides in the workbook.
* CLAUDE COSTINGS ITEM COSTING: 1,059 of 1,060 rows within 0.5 % of the sheet's price (IT972 +1.7 %: RM DETAIL vs RM cost).
* Differences between instructions and practice: inspection is added in the AUTO CALC sheet (typed) while Sheet1 often
  shows 0; ex-works rounding to Rs 10 (cables) vs Rs 1 (some conductors); several workbooks compute freight as a % of
  ex-works (`=E*0.0x`); the earlier CLAUDE COSTINGS rows carry drum/km = 0 on most lines and use 28-Oct-2026 rates for
  every quote date; MFG % varies per item without a written rule.

## 13. Open questions – to confirm with Puja / Touhid

1. MFG %, inspection % and TTR %: is there a rule (by utility / category / order size), or are they always Touhid's input?
2. Ex-works rounding: Rs 10 for all items, or Rs 1 for conductors (7 rows use `ROUND(…,0)`)?
3. Firm vs variable is not recorded in the costing workbooks: where is it for each docket (enquiry / tender field)?
4. Non-chain BOM lines: DAILY MKT CP (ERP item names) or the DAILY RM RATES head rate? Touhid's costings use DAILY RM RATES.
5. Freight vehicle choice when the enquiry does not fix it: lowest freight per km of the vehicles on the route?
6. Drum precedent: may the ERP MC drum (load_bom_data) be used when the spec gives the length but not the drum?
7. "Party's last quote" for interest: credit terms are not in QTN DUMP – which record holds them?
8. Break-even: which cost is the break-even for the "quote below break-even" test (RM + drum, or 1st ex-works without profit)?
9. Docket value for the Rs 50 lakh no-terms rule: incl. or excl. GST and freight?
10. Power BI "BOM Approval (P)" and "FREIGHT HISTORY RECORD": a read-only export so the engine can use them directly.
11. PV DATE RULE MAP in the sheet gives offsets for PV1–PVC that `lib/sales/pv.ts` treats as unknown (PV7–PVC): which is right?
12. PV factors: the circulars on S: are PDFs; who keys the factors (with circular reference) for each tender?
13. Every source in §2 needs the MD's approval recorded here before the engine output is used.
