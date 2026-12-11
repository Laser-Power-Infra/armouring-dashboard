# Order chain merge – base case (draft, 11-Dec-26)

The rule the team follows while laser-tender is merged into this app. Change this file first if the plan changes.

## 1. What we are building

One app and one database for the whole order: **enquiry → quotation → contract → MC → production → offer / inspection → DI → sale bill (dispatch)**.
Every table belongs to that chain. It is connected by foreign keys (rows we own) or by business keys (document numbers from the ERP).

Order of work:

1. **Now:** laser-tender (`Laser-Power-Infra/laser-tender`, LASERPOWER ENQUIRY at 192.168.1.190:4173), the Power BI "ENQUIRY TO QUOTATION" part.
2. **Next, after step 1 is done:** the tender executive dashboard (Stage 0, Tender).

## 2. The chain and its keys

```mermaid
flowchart LR
  T["0 Tender<br/>flow_tenders<br/>(tender dashboard – step 2)"]
  E["1 Enquiry<br/>enquiry, enquiry_item, enquiry_mail,<br/>attachment<br/>(laser-tender – incoming)"]
  C["Costing<br/>costing_run, item_costing, rm_detail,<br/>costing_review + masters<br/>(laser-tender – incoming)"]
  Q["2 Quotation<br/>flow_quotation_lines (ERP QTN)<br/>price_quote, price_quote_event (incoming)"]
  S["3 Sales contract<br/>sales_contract_lines (live)<br/>flow_contract_lines (ERP CONT)"]
  M["4 MC<br/>sales_mc_lines, mc_bom"]
  P["5 Production order<br/>sales_prod_orders, lots, cards"]
  O["Offer / inspection<br/>sales_offers, sales_inspections"]
  D["DI → sale bill (dispatch)<br/>sale_bill_lines"]

  T -- "tender_vrno / tender_ref_no" --> E
  E -- "docket_no (FK inside the enquiry block)" --> C
  E -- "quotation_no" --> Q
  Q -- "quotation_no + slno / item_code" --> S
  S -- "contract_no + slno" --> M
  M -- "mc_no" --> P
  M -- "mc_no" --> O
  S -- "contract_no + item_code" --> D
```

| Link | Key | Kind | Notes |
|---|---|---|---|
| Tender → enquiry | `tender_ref_no` / `tender_vrno` | business key | step 2 |
| Enquiry → items, costing, attachments, mails | `docket_no`, `enquiry_item.id` | **foreign key** (we own both sides) | keep laser-tender's FKs as they are |
| Enquiry → quotation | `enquiry.quotation_no` = ERP `QUOTATION_NO` | business key | ERP rows come and go with the sync: no hard FK |
| Quotation → contract | `quotation_no` (+ `slno`, else `item_code`) | business key | already in `lib/flow/chain.ts` |
| Contract → MC → production order → offer → bill | `contract_no`, `mc_no`, `prod_order`, `offer_no` | business key | already in the app |

**Docket format:** one docket is written several ways ("ENQ-20799-25-26", "ENQ 20799", "20799").
Always join through `docketKey()` / `docketOf()` (`lib/flow/sources/terminal.ts`, `lib/flow/chain.ts`). Never compare the raw strings.
`enquiry.docket_no` stores the full form, e.g. "ENQ-22432-25-26" (checked 11-Dec-26).

## 3. Rules

1. **No data loss on the armouring side.** Before every migration, take a backup: a Neon branch snapshot, or a local `pg_dump` (11-Dec-26: `D:\backup\order-chain-merge-20261211\`). Migrations only add things: no `DROP`, no `ALTER` on existing armouring tables, and never `prisma db push`.
2. **One schema.** Incoming tables go into the same database next to ours, so the chain can be joined. Their names stay as laser-tender has them (no table name clashes today).
3a. **Users: only ours prevail.**
   - `users` (our accounts, roles, Google sign-in) is the one user table. Laser-tender's `"User"` table, its roles (ADMIN / USER / ASSET) and its password hashes are not brought.
   - Their `created_by`, `updated_by`, `uploaded_by` and `decided_by` columns stay text, as copied.
   - A laser-tender person who needs access gets an account in `users`. Their page access becomes our roles / rights.
3. **Bring the whole schema.** That includes the parts that exist only in laser-tender's migration SQL:
   - the views `v_pending_dockets`, `v_pending_item_proposals`, `v_duplicate_item_candidates`, `v_dashboard_counters`
   - the sequences `docket_counter` and `pending_docket_counter`, with `next_docket_no()` and `next_pending_docket_no()`
   - the partial unique indexes and the CHECK constraints
4. **Data copy is exact and repeatable** (`npm run tender:copy`, `scripts/tender-copy.ts`, office LAN).
   - Until the cutover laser-tender is the master of these tables and this app never writes them. So each run replaces them as a whole, in ONE transaction: truncate, COPY and the sequence values. Either all of it lands or nothing changes. Their `"User"` table is never copied.
   - Sequence values (`docket_counter`, the bigserial ids) come with the copy.
   - Every run ends with a check of row count and checksum per table against the source (`--check` runs only the check).
   - **Never run it after the cutover.**
5. **Plant schemas.** `PLANT_SCHEMA=dhulagori migrate deploy` replays every migration. The merge migration names no schema, so a replay makes empty copies in that plant's schema. The pages always read the company copy in `public` (machine `FLOW` → Kharagpur's client).
6. **UI: same columns, our table.**
   - No laser-tender components (`FilterTable`, `ColumnFilter`, `TabNav` …).
   - Each page is a def in `lib/tables/defs*.ts`, served by `/api/tables/<name>` and rendered by `components/table/`.
   - Column names and order follow laser-tender's page.
7. **Where data overlaps, nothing is replaced in the first pass.** Their tables come in as they are. A later decision picks the single source per fact (list in §5).

## 4. Phases

| # | Phase | Output | Done when |
|---|---|---|---|
| 0 | Safety | Neon branch snapshot, read access to the 190 database | snapshot exists, row counts of all 34 source tables listed |
| 1 | Schema | one migration with the laser-tender tables, views, sequences, functions, indexes and checks; Prisma models | `prisma migrate deploy` on a Neon branch; armouring tables unchanged (schema diff is only additions) |
| 2 | Data | copy script 190 → Neon (upsert, sequences, checks) | counts and checksums match on every table |
| 3 | Links | Business Flow Stage 1 reads `enquiry`, which closes `lib/flow/sources/terminal.ts`; enquiry ↔ quotation ↔ contract joins | chain page shows enquiry rows linked to their quotations and contracts |
| 4 | UI | Enquiry desk `/enquiry/<page>` and Quotation desk `/quotation/<page>` (`lib/tender/pages.ts`, `lib/tables/defs-tender.ts`) | every page matches the laser-tender columns |
| 5 | Cutover | laser-tender stops writing; this app is the master | to be decided (see §6) |

## 5. Overlaps to decide later (one source per fact)

| Laser-tender | Armouring today |
|---|---|
| `enquiry` | `flow_enquiries` |
| `SalesContract`, `SmartsheetTender` | `sales_contract_lines`, `flow_contract_lines`, `flow_quotation_lines` |
| `rm_rate` | `flow_rm_rates` |
| `non_chain_bom` | `non_chain_bom_lines` |
| `item_costing` (costing runs) | `flow_quoted_costs` (CLAUDE COSTINGS copy) |
| `sheet_snapshot` (Google Sheets copies) | `master_sheet_rows` |

## 6. Open questions (answer before the phase that needs them)

1. Read login for the laser-tender Postgres on 192.168.1.190. Needed for phase 0.
2. Which laser-tender areas are in step 1: the Enquiry and Quotation and Cost pages only, or also Masters, Attachments, Supply and Performance, Contract Execution, Logistics, PV and Asset/Cars? Their tables still come across, because the chain is one schema.
3. Attachment files: `attachment.storage_path` points at the 190 server's disk. Where do the files go?
4. Laser-tender's background jobs (Smartsheet, Google Sheets, mail, RabbitMQ costing queue, n8n price-move mails): when do they move here?
5. Cutover date, and who signs it off.
