# Developer Guide: Drum Purchase module inside Club & Run

Prepared for: Bidyut
Requested by: Puja (for Nilanjana's drum purchase process)
Date: 1 Dec 2026
Scope of phase 1: Kharagpur (KGP) only. Poly Park (Dhulagarh) is not on the Club & Run cards yet and is added later in the same way.

Everything marked **[verified]** was read from the live systems on 1 Dec 2026. Everything marked **[proposal]** is a design suggestion. Everything marked **[open]** needs an answer from someone before it is built.

---

## 1. Goal

Today the purchase of drum material (flanges, inner and outer leggings, packing gutka) is run by hand: requisition rows in a Google Sheet, WhatsApp calls and groups, a personal Excel file and a PO raised by another person.

The target is one module inside Club & Run where:

1. The purchase requirement comes out of the Drum requirement card (the production timeline), not from separate requests.
2. Requisition approval is based on that timeline: plan-backed requisitions need one click, extra ones need a reason.
3. Stock at the other plant is used (transfer) before anything is bought.
4. Vendor choice, order text, PO number, receipts and balance are tracked in the app.
5. PO number, ETA and received quantity show back on the drum card, so planning can see what is already ordered.

---

## 2. What exists today

### 2.1 Club & Run app **[verified]**
- URL: `http://192.168.1.123:3000` (office LAN only). Next.js with Turbopack, currently running in dev mode.
- Pages: Club & Run (lot plan), Production cards, Labour card, **Drum requirement** (`/cards/drum-requirement`), Drum assembly, **Connectors** (`/connectors`).
- The source code is not on Nilanjana's PC. **[open]** Bidyut to share the repo or a zip.

### 2.2 Connectors page (the data sources Club & Run already reads) **[verified]**

| Sheet / source | Used for |
|---|---|
| KGP Production Lots – Club & Run Together | Club & Run lots and orders |
| KHG Machines to Run Daily | Machines and men per shift |
| KGP-ROS-01 Rev 6 / KGP Machine Roster (14–30 Nov 2026) | Machine roster |
| Skill sheet | Skills |
| KGP Finished Goods Drum Stock & Alternative | Drum stock and flanges, by drum code |
| **SFG Data API (sfg tables) + SFG clone (ED production, split lines)** | Order lines, done qty, BOM, FG drums, ERP RM stock |
| KGP Punch Blocked List | Punch blocked list |

The sync runs on a schedule. An admin can also press "sync now". The page shows a "last refreshed" time for each sheet (30 Nov 17:38 at the time of reading).

### 2.3 Drum requirement card, version 01-Dec-26 Rev 1 **[verified]**
Owner / reader: Srikant Rao. Card period: drums to be ready from 1 Dec to 15 Dec 2026. Rule on the card: cable drums are ready 4 days before the outer sheath date, and ACSR Raccoon drums are on the machine the day before it runs.

Totals on this version: 252 drums needed, 56 in stock, 196 to be made (needs 392 flanges). Already late (needed before 1 Dec): 95 drums, 50 of them still to be made.

Size by size:

| Drum size | Needed | In stock | To make | Flanges needed | Flanges at KGP |
|---|---|---|---|---|---|
| 43×15×23×2.25 | 59 | 0 | 59 | 118 | 0 |
| 84×35×38×3"+ extra segment | 90 | 5 | 85 | 170 | 0 |
| 43×15×28×2.25 | 85 | 37 | 48 | 96 | 230 |
| 48×20×28×2.25 RDSO | 14 | 14 | 0 | 0 | 711 |
| 62×25×32×3 | 1 | 0 | 1 | 2 | 0 |
| 48×20×32×2.25 | 3 | 0 | 3 | 6 | 0 |

Actions the card already writes today:
- 84×35×38×3"+seg: "Kharagpur has 0, Poly Park 2. **Shift 2 flanges from Poly Park, then BUY 168 flanges**". This is the line that must become a transfer plus a purchase line.
- 43×15×23×2.25: "flanges at Kharagpur to confirm".
- 62×25×32×3 (MD0100076) and 48×20×32×2.25 (SP0400062) are not in the Drum Stock sheet, so "plant to give stock and flanges".
- Order P726Y-00297 (Free stock): drum size not in the RAW MATERIALS REQUIREMENT sheet, "Samrat to fill".

Limits of today's card **[verified]**: it reads the Drum Stock sheet and the RAW MATERIALS REQUIREMENT sheet only. It does not subtract open PO balance or material in transit, so its BUY figure can overstate the shortfall. It also does not cover leggings.

### 2.4 Drum Requirement Google Sheet (the purchase requisitions) **[verified]**
- Sheet "Drum Requirement", owner samrat.dey@laserpowerinfra.com, ID `1cg5hKJqPFeo7Shqwl7CyVOtxhxNroLiY0bSKFV1KUGs`.
- Working tab: "Drum Requisition for delivery". Columns: A For lock, B Date, C Req. No, D Requested By Name, E MC No, F Flange Size/Batten Size, G Actual delivery Req. Qty (next 15 days), H Balance Stock, I Location, J Balance stock ending date, K Date, L Delivery Qty, M Balance qty, N Zero date, O STATUS (blank / PENDING / CLOSED), P Remarks by requester, Q APPROVAL BY SANJAY SIR / SAMBHU SIR (APPROVED / CANCELLED).
- Other tabs: wooden drum requirement, FLANGES SHEET, INNER LEGGING SHEET, Outer legging requirement, PACKING GUTKHA, drum/leggings po, Rate chrt, BUFFER STOCK.
- Snapshot of 25 Nov: 420 requisitions, 408 closed, 10 pending, 2 with blank status. #418 had balance −188 (more received than requested). Cell R3 holds stray text that can be cleared.

### 2.5 Personal Excel "drums" sheet **[open]**
Vendor, qty, PO no., received qty, balance against PO. Layout not shared yet. The module replaces it.

---

## 3. SFG Data API: `http://192.168.1.190:8090` **[verified]**

This is the "SFG Data API (sfg tables)" on the Connectors page.

### 3.1 How it behaves
- LAN only. A plain `GET` from the office PC Chrome worked with no login. Response headers show only content-length, content-type, date and server.
- `GET /` returns an index: `{"schema":"sfg","count":79,"tables":[{"table_name","friendly_name","rows","loaded_at","url"}]}`.
- `GET /<table_name>` returns a **JSON array of row objects** with the column names as keys.
- Each table has a `loaded_at` timestamp. On 1 Dec all tables loaded at about 06:33 UTC (12:03 IST), within about 15 seconds, so this is a batch refresh from ERP. Two tables are older (`notifications`, loaded 27 Nov; `json_cache`, no rows).
- Table naming: `oracle_*` tables are straight ERP (Oracle) extracts, upper-case columns. Other tables are app tables written by dashboards (lower-case columns, with `updated_at` and `updated_by`).

### 3.2 Row cap (important) **[verified], needs confirming**
Large tables return **exactly 1000 rows** on a plain GET although the index reports more:

| Table | Rows in index | Rows returned |
|---|---|---|
| oracle_894e5742 (STOCK_REPORT) | 24,619 | 1000 |
| oracle_86dca7b4 (PPT_ITEM_MAST) | 28,205 | 1000 |
| load_bom_data | 7,836 | 1000 |
| oracle_bom_rm_master | 23,844 | 1000 |

Tables under the cap return all rows (for example oracle_open_mc 635, del_sched_req_for_mc 362, bal_mc_drum_planning 65, oracle_rm_stock 125).
**[open]** Ask the owner of the API (Asmita maintains the dashboards) how to page or filter (offset, limit, search). I did not test query parameters. Do not build on the large tables until this is answered, because a silent cut at 1000 rows gives wrong stock and BOM numbers.

### 3.3 Tables relevant to the drum purchase module

Columns below were read from the live responses.

| Table (friendly name) | Rows | Columns | Use in this module |
|---|---|---|---|
| `load_bom_data` (BOM Data) | 7,836 | bom_id, contract_no, drum_code, drum_name, item_code, packing_leanth (spelled this way in the API) | Drum per item and contract; source for the drum master. 77 distinct drum codes in the first 1000 rows. Names look like `DRUM - 43 X 15 X 28 X 2.25`, `DRUM - 48 X 20 X 28 X 2.25 - RDSO`, `STEEL DRUM - 48" X 24 X 38`. |
| `oracle_open_mc` (OPEN_MC) | 635 | VRNO, CONTRACT_VRNO, VRDATE, SLNO, ITEM_CODE, ITEM_NAME, BOM_ID, LEVEL_3_NAME, LEVEL_4_NAME, UM, QTYORDER, QTYCANCELLED, RATE, DRAMT, AFIELD1, PARTYREFNO, APPROVAL_STATUS, NET_MC, ACC_CODE, ACC_NAME, TNATURE, BILLED, BAL_BILL, INSPO_SO_QTY, INSPE_SO_QTY, DIDM_SO_QTY, BAL_BILL_VALUE, MC_STOCK, LATEST_PRODUCTION_DATE | Open order lines that create drum demand. |
| `bal_mc_drum_planning` (MC Drum Planning) | 65 | item_code, row_key (`VRNO\|SLNO\|ITEM_CODE`), slno, status, updated_at, updated_by, vrno | Manual drum-planning status per MC line. Only `DONE` was seen. |
| `del_sched_req_for_mc` (Delivery Schedule Req) | 362 | end_date, item_code, lot_reviewed, req_for_mc, row_key, slno, start_date, updated_at, updated_by, vrno | Delivery window per MC line. |
| `oracle_rm_stock` (RM_STOCK) | 125 | ITEM_CODE, ITEM_NAME, BALANCE_STOCK, BAL_VAL_CR, STOCK_RATE | ERP raw material stock. |
| `oracle_894e5742` (STOCK_REPORT) | 24,619 | ENTITY_CODE, ITEM_NATURE, REF_SLNO, DIV_CODE, ITEM_CODE, ITEM_NAME, GODOWN_CODE, BATCHNO, STOCK_TYPE, UM, AUM, YRCLQTY_ENGINE, GODOWN_NAME, LEVEL_1_NAME to LEVEL_4_NAME, PLANT_NAME, USER_CODE, USER_NAME, PROD_DATE | Candidate for stock by godown and plant (a transfer needs this), if the flange item codes exist in ERP. Subject to the 1000-row cap. |
| `feed_sfg_level_master`, `feed_eqpt_master`, `oracle_bal_mc_ag_contract`, `feed`, `oracle_prod_ord_ag_open_mc` | 245 / 172 / 243 / 4,797 / 4,797 | feed_sfg_level_master: FG_LEVEL_4_NAME, SFG_LEVEL_3_NAME, SFG_LEVEL_4_NAME, NEW SCHEDULE, STAGE NO, STATUS. feed_eqpt_master: EQPT_ID_NAME, DAY_SHIFT, NIGHT_SHIFT, MAN_POWER_REQ, STATUS. The other three were not inspected. | Production plan side, already used by the cards. |

**Important finding [verified]:** a name search for DRUM, FLANGE, LEGGING and BATTEN found **no items** in `oracle_rm_stock` (all 125 rows) and none in the first 1000 rows of the item master and BOM RM master. So flange and legging stock is probably **not** coming through this API today. The card gets flange stock from the "KGP Finished Goods Drum Stock & Alternative" sheet. Because of the row cap this is not conclusive for the full ERP item master. **[open]** Confirm with Samrat or the ERP team whether flanges and leggings have ERP item codes and stock, and in which godown.

### 3.4 Full table list (79) **[verified]**
att_cost_master (53), bal_di_ag_ic_inputs (400), bal_ins_ag_offer_inputs (835), bal_inv_ag_di_inputs (686), bal_mc_closure_inputs (300), bal_mc_docs (471), bal_mc_drum_planning (65), bal_mc_sample_entry (514), bal_offer_closure (201), bal_prod_closure (153), date_wise_rm_rate (22,886), dead_stock_api (541), del_sched_req_for_mc (362), feed (4,797), feed_eqpt_master (172), feed_mc_status_inputs (8), feed_sfg_level_master (245), hedging_notifications (13), hedging_requests (518), input_api (6,017), json_cache, khg_devices (25), load_bom_data (7,836), load_mrp_prod_bom (1,131), mc_exp_close (286), mc_stuck_list (67), mss_category_capacity (25), notifications (4), oracle_16a98243 CONTRACT_CLOSED_3M (29), oracle_323e6239 PPT_SALE_MONTHLY (120), oracle_4c57f3c6 PPT_CHAIN_LINES (33,777), oracle_727e3126 PPT_FG_PROD (93), oracle_817039f9 STK_MOVEMENT_FY (124,925), oracle_86dca7b4 PPT_ITEM_MAST (28,205), oracle_894e5742 STOCK_REPORT (24,619), oracle_b7535c84 STK_OPENING_FY (27,524), oracle_bal_mc_ag_contract (243), oracle_balance_di_ag_ic (65), oracle_balance_insp_ag_offer (234), oracle_balance_inv_ag_di (61), oracle_bom_rm_master (23,844), oracle_date_wise_rm_rate (22,886), oracle_de7ac74a PPT_MC_RATE (20,450), oracle_dead_stock (1,631), oracle_hr_attend_char (13), oracle_hr_cost_mast (1,579), oracle_hr_dept_mast (349), oracle_hr_grade_machine (8), oracle_hr_holiday (245), oracle_hr_shift_mast (35), oracle_itx_fy_monthly (46,280), oracle_itx_history_monthly (53,288), oracle_itx_lines (0), oracle_itx_recent (10,165), oracle_itx_tnature_mast (284), oracle_last_3_month_sale (1,808), oracle_open_contract (610), oracle_open_mc (635), oracle_prod_ord_ag_open_mc (4,797), oracle_rm_stock (125), oracle_tmp_probe (1), ppt_anoms (27), ppt_cons (3,032), ppt_items (1,289), ppt_metal (75), ppt_prod (5,836), ppt_sale (6,742), ppt_wip (773), ppt_wipc (847), prod_done_month (13), req_mc_erp_date (353), request_for_offer (453), rm_rank_master (258), sample_docs (153), sample_lab_info (154), stk_item_resp (100), stk_resp_person (12), stock_recon_counts (3), workongrid_data (18,892).

---

## 4. Business rules to encode

These come from Nilanjana's process walk-through (25 Nov) and are treated as configuration, not hard-coded logic.

### 4.1 Process today (as-is)
1. Factory requester adds a requisition row (Rony Pachal, Abhijit Sarkar, Dilip Kumar Singh). Locations: Poly Park, Kharagpur.
2. Nilanjana watches STATUS (col O). Blank means not ordered yet.
3. For blank or unapproved rows she follows up with Shambhu Chakraborty and the named requester. Approval (Sanjay sir / Sambhu sir) shows in col Q.
4. After approval she calls vendors for availability and delivery date.
5. She confirms the order with the vendor on WhatsApp.
6. She shares the order details in the PO packing group with Shruti di, who raises the PO. Nilanjana forwards the PO to the vendor.
7. She copies the requirement into the Excel "drums" sheet, and adds vendor, qty and PO no. after the PO.
8. Material arrives. Invoice images come in on "Drum Receive (Flange, Outer & Inner)".
9. Next day she enters the received qty in Excel (reducing PO balance) and in the Google Sheet (cols K/L).

### 4.2 Vendor matrix

| Item | Poly Park vendors | Kharagpur rules |
|---|---|---|
| Leggings (inner / outer) | Biswas Trading, Jitendra, Riyajul, Nath | Biswas only, combined minimum order 800–900 CFT |
| Flanges | Karmakar, Jay Maa Kali, Nath Saw, Riyajul | Laxmi Saw (slow), Jay Maa Kali (fast), Karmakar |
| Packing gutka | Jitendra, Karmakar | none stated |

**[open]** Is "Nath" (leggings) the same vendor as "Nath Saw" (flanges)? Is Laxmi Saw different from Nath Saw?

### 4.3 Matching drum to flange
- The card works in drum sizes (84×35×38×3"+seg). Requisitions work in flange names (WOODEN FLANGE-84*3+(1 SEG) C32).
- Rule seen in the data: flange = diameter × thickness, and C is roughly (second number − 2). Example: drum 43×15×28×2.25 gives flange 43×2.25 C13.
- Drums with different barrel width share one flange. 43×15×23 and 43×15×28 both use flange 43×2.25 C13. Stock must be matched **by flange, not by drum**. On the 1 Dec card the two sizes need 118 + 96 = 214 flanges in total, against 230 at KGP shown on the 43×15×28 row. If the flange is the same, this is covered and "to confirm" can be closed. **[open]** confirm they are the same flange.
- A proper Drum ↔ Flange item-code master is needed. The DRUM MASTER has drum codes only. The "wooden drum requirement" tab has some drum-to-flange code pairs. The 48×20×32×2.25 flange may be the same as the 48×20×28 RDSO flange (C18); to check.

---

## 5. Calculation logic **[proposal]**

Run once a day (and on every new card revision), per plant and per flange item:

```
gross need      = sum of flanges needed on the latest card (all drum sizes sharing the flange)
available       = stock at this plant + open PO balance + in-transit + approved transfers coming in
shortfall       = gross need - available
transfer qty    = min(shortfall, surplus at the other plant above its own need)
purchase qty    = shortfall - transfer qty
need-by date    = earliest "ready by" date on the card - vendor lead time
```

Worked example from the 1 Dec card, 84×35×38×3"+seg: gross need 170, KGP stock 0, Poly Park 2. Today's card says "Shift 2, then BUY 168". Requisition #422 (10 nos, Kharagpur, 25 Nov snapshot: 6 received, 4 balance, not approved) is open. The module subtracts that open balance first, so the real purchase figure is lower and requisition #399 (120) and #417 (20) are already received.

Requisition check:
- Within card need and need-by date: **Plan-backed**, one-click approval by Shambhu / Sanjay sir.
- More than card need, or no card line: **Extra**, needs a reason plus approval.
- Card need with no requisition: auto-draft a requisition for the requester.

Leggings (Kharagpur): derive from drums to be made, using the inner legging CFT per drum in the "wooden drum requirement" tab, and keep a running CFT total toward the 800–900 CFT minimum for Biswas.

---

## 6. Target design **[proposal]**

### 6.1 Data model
Use a real database owned by the app (Postgres or SQLite) rather than more Google Sheet columns. Tables:

- `item_master` (flange / legging / gutka item, ERP code if any, unit)
- `drum_flange_map` (drum code, flange item, flanges per drum)
- `vendor`, `vendor_rule` (item group, plant, vendor, priority, lead time days, minimum order)
- `requisition` (req no, date, requester, plant, flange item, qty, MC no, status, approval status, approved by, approval time, plan-backed flag, reason)
- `purchase_line` (generated from the card, links to requisition)
- `transfer` (from plant, to plant, item, qty, status: proposed, approved, dispatched, received)
- `po` and `po_line` (PO no, vendor, requisition link, qty, rate, ETA)
- `receipt` (PO line, invoice image path, qty, received date, entered by, checked by)
- `audit_log` (who changed what and when)

Phase-1 compatibility: keep writing K/L (date and delivery qty) back to the existing Drum Requirement sheet until Nilanjana's team has moved fully, then stop.

### 6.2 Screens (new section "Drum purchase")
1. **Requirement board**: per flange item, need, stock, PO balance, transfer, shortfall, need-by date, and status. Late items first.
2. **Approvals**: queue for Shambhu / Sanjay sir. Plan-backed rows have a single approve button.
3. **Order**: vendor suggestion by rule, ready-to-copy WhatsApp text for the vendor, and ready-to-copy text for the PO packing group.
4. **PO tracker**: replaces the Excel "drums" sheet. Vendor, PO no., qty, received, balance, ETA.
5. **Receipt**: upload invoice image, AI reads the quantity, user confirms, then PO balance, requisition balance and sheet cols K/L update in one action. Flag over-receipt (like #418 at −188).
6. **Transfers**: propose, approve, dispatch and receive between Poly Park and Kharagpur, with both stocks updated.
7. **Daily digest**: new blank-status rows, approved-but-not-ordered rows, overdue POs, pending transfers. Reminders to Shambhu and the requester.

### 6.3 Back into the Drum requirement card
Add to each drum size row: ordered qty, PO no., ETA, received, transfer in progress. Change the action text from "BUY n" to the remaining shortfall after PO and transfer. This is what lets planning see what is on order.

### 6.4 Where it plugs into the existing code
- Fetch SFG data **server-side** (Next.js route handlers or the existing Connectors sync), cache it, and never call `192.168.1.190:8090` from the browser of other users.
- Add the Drum Requirement sheet as a new entry on the Connectors page (read for migration, write only K/L during transition).
- Reuse the Drum Stock sheet reader that the card already has for stock until ERP flange stock is confirmed.
- Keep the module read-only against the SFG API. Do not write to it.

---

## 7. Build order

| Phase | What | Done when |
|---|---|---|
| 0 | Get repo access, answer the open questions in section 9, confirm the API row-cap method | Bidyut can run the app locally |
| 1 | Item and drum-flange master, vendor rules, requisition table with import of the 420 existing rows | Requisitions visible in the app and matching the sheet |
| 2 | Requirement board from the card (net need, transfer, shortfall) and plan-backed approval | 1 Dec card numbers reproduced and approvals recorded |
| 3 | Order texts, PO tracker, receipt entry with invoice reading, over-receipt flag | Excel "drums" sheet no longer needed |
| 4 | Card integration (PO no., ETA) and daily digest | Planning sees ordered qty and ETA on the card |
| 5 | Poly Park, once its cards exist in Club & Run | Same logic runs for both plants |

---

## 8. Cautions
- Move the app from dev mode to a proper build and a stable service before real purchase data goes in. Dev mode is not safe for records people rely on.
- Messages to vendors and groups stay a human action (copy and send). Do not auto-send WhatsApp orders in phase 1.
- Every approval, transfer and receipt needs the user name and time in the audit log.
- The card says "FOR REVIEW PURPOSE ONLY". Do not treat it as final plan numbers until Srikant Rao confirms.

---

## 9. Open questions (owner in brackets)

1. Repo or zip of Club & Run, and how Connectors reads Google Sheets (Bidyut).
2. How to page or filter the SFG API beyond 1000 rows (Asmita / API owner).
3. Do flanges, leggings and gutka have ERP item codes and stock, and in which godown (Samrat / ERP team)?
4. Is "Drum Receive (Flange, Outer & Inner)" a WhatsApp group, and can invoice images be exported from it (Nilanjana)?
5. Layout of the Excel "drums" sheet (Nilanjana).
6. Same-vendor questions: Nath vs Nath Saw, Laxmi Saw vs Nath Saw (Nilanjana).
7. Are 43×15×23 and 43×15×28 on the same flange, and is the 48×20×32 flange the same as 48×20×28 RDSO (Samrat / plant)?
8. Drum sizes missing in the RAW MATERIALS REQUIREMENT sheet (order P726Y-00297) and missing stock for MD0100076 and SP0400062 (Samrat / plant).
9. Who approves in the app: Shambhu, Sanjay sir, or both, and who can override (Puja).
10. Transfer approval: who approves moving flanges between Poly Park and Kharagpur, and how it is physically dispatched (Puja / Nilanjana).

Sources: the Club & Run Connectors page and Drum requirement card (read 1 Dec 2026), the SFG Data API at 192.168.1.190:8090 (read 1 Dec 2026), and the Drum Requirement sheet and process notes recorded by Nilanjana (25 Nov 2026).
