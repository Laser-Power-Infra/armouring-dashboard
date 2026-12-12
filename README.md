# Armouring 5 Dashboard

Morning-meeting dashboard for Armouring No-5 (Kharagpur). The full spec is in [documentation.md](documentation.md).

## Setup

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev                  # http://localhost:3000
npm test
```

Google OAuth: add `http://localhost:3000/api/auth/callback/google` as an authorised redirect URI. Only verified `ALLOWED_GOOGLE_DOMAIN` accounts can sign in.

Database (Prisma + Neon) is not set up yet.

## Data sources

Every source a card or page plans from, with the date it was taken in and its approval (MD rule: no data source
without MD approval written here).

| Source | Used for | Since | Approval |
|---|---|---|---|
| Club & Run sheet (KGP Production Lots – Club & Run Together), Lots and Orders tabs | Lots, decimal run order (Lots column A), approved lots | 09-Dec-26 (decimal run order) | Confirmed by Puja; MD approval pending |
| SFG Data API (order lines, BOM, drums from the RAW MATERIALS REQUIREMENT data) | Balances = net − done per order, stage and size; BOM kg per km; FG drum size and metres | 09-Dec-26 (Card No. 3 planner) | Confirmed by Puja; MD approval pending |
| `prisma/data/kgp_card3_routes.json` – seeded from KGP_Card_No3_Reference_Logic.zip (data.py, routes.csv, plan.py), `docs/` | Machine of each order at each stage, Sioplas 4 sequence, ACSR first orders, MD priorities, holds | 09-Dec-26 | Confirmed by Puja; MD approval pending |
| `conductor_rule_sets` (version 1 from `prisma/data/polypark_conductor_rules_v1.json`) | Poly Park (Dhulagarh) conductor machine rules: allowed machines and codes per conductor job; each change is a new version with date and "approved by MD" | 09-Dec-26 | MD instruction, 09-Dec-26 (version 1) |
| SFG feed – Poly Park conductor lines (item name, FG level, SFG level "N STRAND") | Item type, strands and size of each Poly Park conductor job, as ERP gives them | 09-Dec-26 | Confirmed by Puja; MD approval pending |
| KGP GTP Embossing Register (Google Sheet 10B7ynQJ-4mRpC2cn4VXmnFLIXbIoE1NEKhVnJGIvQyo, tab "Embossing Register": A order, K required embossing, L sequential length marking, M other marking, N status) | Embossing to check on every cable on the Sheath inspection cards (outer sheath jobs) | 09-Dec-26 | MD instruction, 09-Dec-26 (E); card layout awaiting MD OK |
| TENDER DUMP (Copy - auto sync), Google Sheet 1N0JX5fOqta71lKGA99iOz9OZ66MtQOn7dlGxhqtzR4w – tabs TENDER DUMP, QTN DUMP, CONT DUMP (read-only; `npm run flow:sync` on the office LAN machine) | Business Flow Phase A: Stage 0 ERP tenders, Stage 2 quotation lines, Stage 3 contract lines (history and closed lines; open lines' live progress comes from the SFG Data API) – the golden thread and the Stage 3 leak check | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| ERP STOCK TRANSFER tab of the TENDER DUMP sheet (1N0JX5fOqta71lKGA99iOz9OZ66MtQOn7dlGxhqtzR4w), rows From Place KHA → To Place DHU with an HT core item ("… CORE INSULATED …"), read-only by `npm run sync:polypark` | Poly Park HT plan: Kharagpur core already at Poly Park by transfer challan, per core item (the challan has no order number), feeding taping of Kharagpur-core orders (E2) | 12-Dec-26 | Confirmed by Puja; MD approval pending |
| Poly Park Production Lots – Club & Run Together (Draft, KGP rules), Google Sheet 1Du_d_E0g6Pp0CJTzBaiqSjXaT2nj6PC2h54Almv4Qls – tabs "Lots (Armour-wise)" (approval column K) and "Lot Orders (Armour-wise)", read-only by `npm run sync:polypark` | Poly Park HT plan: lots, lot order and MD approval; with its "Strip-Wire Count (MD to fill)" tab, the wire / strip counts (B5). Imported into the database once by `npm run import:polypark-sheet` (12-Dec-26, Puja: avoid reading the sheet often) | 12-Dec-26 | Named in the MD's rules of 12-Dec-26 (A5); the app's service account has no access yet, so `sync:polypark` keeps the imported lots |
| Drum Requirement sheet 1cg5hKJqPFeo7Shqwl7CyVOtxhxNroLiY0bSKFV1KUGs – tabs "Drum Requisition for delivery" and "wooden  drum requirement", imported once by `npm run import:drum-purchase` (read through Puja's Google connector; never written) | Drum purchase: requisitions (numbers continue in the app), drum BOM per drum code, vendor matrix | 12-Dec-26 | Confirmed by Puja; MD approval pending. The app is the system of record (guide 1A); BOM quantities to be confirmed by Sambhu |
| Samrat_VINAY-DHIRAJ-RAW MATERIAL REQUIREMENT 1LYLR9h7LiWtqsFYS0eeBvrm-li-6XLUWm56R3KYMfSw – tab "RAW MATERIALS REQUIREMENT", columns A, AO, AQ, AR, AS, AU only, imported once | Drum purchase: pack length, drum code and outer batten flag per contract + item (blank AU = not decided). FINANCIAL CLEARANCE (BL) is not read | 12-Dec-26 | Confirmed by Puja; MD approval pending |
| SFG Data API table oracle_894e5742 (ERP STOCK_REPORT), paged, read on the LAN by `npm run sync:drum-stock` | Drum purchase: ERP stock of flanges, battens, tie rods and plates at both plants (KGP sheds = Kharagpur, other sheds = Poly Park) | 12-Dec-26 | Confirmed by Puja; MD approval pending |
| Power BI Master Data, Google Sheet 1tvNGq3F4zridjgrZdk3YqIcC9WkBBk9k4MPo59rEql4 – CONT EX 2 tabs (contracts in hand / execution; HOME: TDR COST, WR COST, T VA %, W VA %) | Business Flow: planned RM cost and value addition per contract item for the Order P&L; cross-check of contract execution. All 27 CONT EX 2 tabs are copied as master tables (lib/master/tabs.ts) by POST /api/jobs/master-sheets on the outside scheduler | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| Tender Executive Dashboard (http://192.168.1.190:3126, LAN sync only; executive register and EMD register, read-only; Links and Password never read) | Business Flow Stage 0: AI relevance, APP / APS / APM, assigned person, participation, result (won / lost), EMD / BG / UTR, docket no. → Stage 1, contract / LOI-PO no. → Stage 3 | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| LASERPOWER ENQUIRY (laser-tender) database, 192.168.1.190:5432 `quotation-backup` – copied whole into this app's database by `npm run tender:copy` (office LAN; docs/order-chain-merge-base.md); Stage 1 reads it through `lib/flow/sources/enquiries.ts` | Enquiry desk and Quotation desk pages (/enquiry, /quotation); Business Flow Stage 1: enquiries with docket, allocation, quotation / contract no., Lost / Still Scope | 11-Dec-26 | Merge asked by the user 11-Dec-26; database named in laser-tender's .env |
| Office app database on office server – future source for enquiries / item lists (replaces Smartsheet); switching is a change to `lib/flow/sources/enquiries.ts` only | Business Flow Stage 1 enquiries and the item lists, once IT gives read-only access | 10-Dec-26 | Confirmed by Puja 10-Dec-26; MD approval pending; access to be given by IT |
| Enquiry mails – an @laserpowerinfra.com mailbox (FLOW_ENQUIRY_MAILBOX), read-only; cable / conductor enquiries only, doubtful mails wait for a person | Business Flow Stage 1: enquiries made from mails (MAIL-… until a docket is given) | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| Mail Documents – Mapping Guideline, Google Sheet 1589ghckqGydZe-yiPstvdaPGWGr-cCu9xIyusa0Y8N8 (MAPPING tab), and SFG Data API bal_mc_docs / sample_docs | Business Flow: mail trail per order document (contract, quotation, MC, production order, offer, DI, LOI/PO, docket), newest first on the item chain; sender kept only for @laserpowerinfra.com | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| SFG Data API – oracle_open_contract and the sales chain tables already synced by lib/sales/sync.ts (sales_contract_lines, sales_mc_lines, sales_prod_orders) | Business Flow Stage 3 live source for open contract lines (qty, MC, offer, inspection, DI, billed); differences from CONT DUMP listed as "Two sources differ" | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| SFG Data API – date_wise_rm_rate (RM rate by date) and oracle_f0e2d745 (EMP_MASTER: code, name, department, designation only) | Business Flow: Order P&L "RM cost at bill-date rates" (MC-stage BOM × rate on the bill date); quotation staff code → name for "held by" | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| LASER MFG SALE BILL, Google Sheet 1tXiJC9AZNiAAoL8mM_KxKuzrFqzuk-n3n16abJbaam0 (all invoice lines of the year), and CLAUDE COSTINGS 108aUfQhqlXK1c7Lb9Gea7d4UqW2INuACfZv2186Onus (ITEM COSTING) | Business Flow Order P&L for the financial year: revenue and freight per invoice line; quoted RM cost per km for the quoted margin | 10-Dec-26 | Confirmed by Puja; MD approval pending |

**Poly Park cards (12-Dec-26, Puja):** every Kharagpur card type and the Club & Run pages are shown for Poly Park at `/dhulagori/cards` and `/dhulagori/club-run`, on the same templates. `lib/dhulagori/cards.ts` writes the HT plan as a card issue in the dhulagori schema; its machines, sections and rates are in `prisma/data/polypark_cards_v5_rules.json` (Kharagpur card rule format). The sheet's lots are copied into the Poly Park Club & Run tables. A new version comes from the cards' "New version" button, `npm run cards:polypark`, or each `npm run sync:polypark`. Labour and drum cards say what is missing until the Poly Park roster and drum requirement exist.
