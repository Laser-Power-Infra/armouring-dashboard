# Armouring 5 Dashboard

Morning-meeting dashboard for Armouring No-5 (Kharagpur). The full spec is in [documentation.md](documentation.md).

## Setup 

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev                  # http://localhost:3000
npm test
```

Google OAuth: add `http://localhost:3000/api/auth/callback/google` as an authorised redirect URI. Any Google-verified account can sign in; a new account opens nothing until a developer gives it pages on /dev/access.

Database (Prisma + Neon) is not set up yet.

## Costing files (Enquiry desk)

Each enquiry docket shows a link to its costing Excel. The link comes from two places, both run by one nightly job:

1. **The Google Sheets.** The links people put in "LASER TENDER COSTING ATTACHMENT" and in the costing upload form's sheet ("Cost").
2. **The office file share** (`COSTING & INVOLVEMENT`), for a docket the sheets have no link for. The app runs on Vercel and cannot read the share, so the office server sends the file and the app puts it in Google Drive, in the folder the costing upload form already fills ("COST (File responses)" / "Upload Costing Sheet (File responses)"). The docket then gets that Drive link.

### How a run goes

The scheduler on the office server (ofelia, infrastructure repo: `ofelia/scripts/api/armouring-costing.sh`, job `armouring-costing`, 21:30 daily) calls the app:

| Step | Call | What happens |
| --- | --- | --- |
| 1 | `GET /api/jobs/costing-files` | Checks the secret, runs nothing |
| 2 | `POST /api/jobs/tender-costing` | The app reads the two sheets and saves each docket's link |
| 3 | `POST /api/jobs/costing-files`, body: the names of the costing Excel files on the share | The app answers which file belongs to which docket without a link |
| 4 | `POST /api/jobs/costing-files?upload=1`, once per file | The app puts the file in the Drive folder and saves its link on the docket |
| 5 | `POST /api/jobs/costing-parse` (body `{"dryRun": true}` only counts, `{"limit": 10}` sends 10) | Each docket with a link and no parsed costing yet goes to the RabbitMQ queue `automation-v2:parsing` (laser-tender's "Push All to Queue"); needs `AUTOMATION_V2_CLIENT_ID` |
| then | the worker calls `POST /api/costing/parsed` | CVA value, ERP item names, quantities, price basis and raw-material prices saved on the docket (laser-tender's same route; register its webhook on the armouring domain, same path) |

All calls carry `Authorization: Bearer <JOB_SECRET>`. A docket that has a link is not asked for again, so a second run uploads nothing. The share is mounted read-only: the job cannot change a costing file.

Which file belongs to a docket (`pickCostingFile` in `lib/tender/costing-files.ts`, laser-tender's rules): an `.xlsx` / `.xls` whose name has "cost" and the docket's number as a whole number; the docket's year folders first (a docket ending `25-26` looks in `2025-26`, then `2026-27`); a name like `costing_12345` wins over a looser one.

### One-time setup

1. **Workspace admin: let the app add files to Drive.** A service account has no Drive storage of its own, so the app uploads as a Workspace user.
   - Google Admin console → **Security → Access and data control → API controls → Manage domain-wide delegation** → the entry of the app's service account (the one made for the order mails, [docs/order-mail-setup.md](docs/order-mail-setup.md)) → **Edit**; if there is none, **Add new** with the account's numeric client ID as described there.
   - OAuth scopes, both, comma-separated (the list is replaced as a whole, so keep the first):
     `https://www.googleapis.com/auth/gmail.readonly,https://www.googleapis.com/auth/drive`
   - Google Cloud console, same project: **APIs & Services → Google Drive API → Enabled**.
2. **Vercel → Settings → Environment Variables**, then redeploy:

   | Name | Value |
   | --- | --- |
   | `COSTING_DRIVE_USER` | a Workspace address that can add files to the costing form's Drive folder; the folder's owner is the simplest |
   | `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_KEY`, `JOB_SECRET` | already set |

3. **Office server (192.168.1.190)**, in the infrastructure repo:

   ```bash
   git pull
   docker compose up -d ofelia     # recreates ofelia with the costing share mounted at /mnt/costing
   ```

   `ARMOURING_APP_SERVER` and `ARMOURING_JOB_SECRET` are already in that repo's `.env`.

### Run it by hand and check

```bash
docker exec ofelia sh /scripts/api/armouring-costing.sh
```

- First run, expected: about 1,670 files on the share, 25 files to upload, `25 uploaded`, `OK: armouring costing completed`. These 25 are the dockets that showed "On office file server".
- Run it again: `0 files to upload`.
- On the dashboard, such a docket (for example ENQ-18830-25-26) now shows a Drive link, and the link opens.
- The next morning: `docker logs ofelia` shows the 21:30 run. Each run also leaves a row in the app's `sync_log` (`costing:attachments` for the sheets, `costing:files` for the share).

### When it fails

| The script says | Cause |
| --- | --- |
| `credential probe failed` | `ARMOURING_JOB_SECRET` on the server is not the app's `JOB_SECRET`, or `ARMOURING_APP_SERVER` is wrong |
| `... is not there (the costing share must be mounted ...)` | ofelia was not recreated after the pull, or the share is down |
| `not uploaded: <file>` | The Vercel log has the reason. `unauthorized_client`: step 1 of the setup is missing. `COSTING_DRIVE_USER are not set`: step 2. `File not found` / `insufficient permissions`: that user cannot add files to the folder |
| `the costing links were not refreshed from the sheets` | A sheet is no longer shared with the app's Google account (`TENDER_GOOGLE_CLIENT_EMAIL`); the file search still ran |

### Not part of this flow

- **Parsed values** (CVA value, tender qty, price basis, material rates) are not read from the files here. They come from laser-tender's parsing: `npm run costing:copy` (office LAN, needs `TENDER_DATABASE_URL`) copies links and parsed values from the laser-tender database for dockets where ours are empty; `-- --dry` only counts.
- The Windows task of `tools/tender-sync-task` still refreshes the sheet links at 07:30 as well; the two do not conflict.

## Data sources

### Pending sheet access (checked 14-Dec-26, docs/khg-sheet-map.md)

The app reads Google Sheets with one service account (env `GOOGLE_SERVICE_ACCOUNT_EMAIL` / `GOOGLE_SERVICE_ACCOUNT_KEY`,
read-only scope). These sheets still answer 403 to it:

| Sheet | Id | Needed for |
|---|---|---|
| Land Filling and Landscaping Tracker | 1yH8hWjz0Ivtwo5aZDVc19tX5PWJOQvIhJQAjHAI76bk | Cable mfg unit new › Land filling (today: the rows of a one-off read) |
| Lintu shed civil comparison | 1KZPmSOR2HDpsBgg5g2ZKyTEQSJABdnWnjxpzj0v8eKg | Cable mfg unit new › Lintu shed |
| Lintu shed PEB BOQ | 1PgpgUk_c5VWr6d7yWUXXXQXqkssJAhz54mVAJAliDuo | Cable mfg unit new › Lintu shed |

To give access: the sheet's owner opens it › Share › adds the service account's email (the value of
`GOOGLE_SERVICE_ACCOUNT_EMAIL`) as **Viewer**, with "Notify people" off. Editor is needed only once the KHG apps
write back (branch khg-apps-live, not live). Then re-read the headers into docs/khg-sheet-map.md and run `npm run khg:sync`.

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
| Samrat_VINAY-DHIRAJ-RAW MATERIAL REQUIREMENT 1LYLR9h7LiWtqsFYS0eeBvrm-li-6XLUWm56R3KYMfSw – tab "RAW MATERIALS REQUIREMENT", columns A and AO:AU only, read with the service account on every drum purchase sync (`POST /api/jobs/drum-purchase`, `npm run sync:drum-stock`; `lib/drum-purchase/order-drums.ts`; never written; a read much shorter than what is held changes nothing) | Drum purchase: pack length, drum code and outer batten flag per contract + item (blank AU = not decided). FINANCIAL CLEARANCE (BL) is not read Also Drum purchase > Requirement > Outer leggings, with the ERP's open contract lines | 12-Dec-26; regular read 24-Dec-26 | Confirmed by Puja; MD approval pending |
| SFG Data API table oracle_894e5742 (ERP STOCK_REPORT), paged, read on the LAN by `npm run sync:drum-stock` | Drum purchase: ERP stock of flanges, battens, tie rods and plates at both plants (KGP sheds = Kharagpur, other sheds = Poly Park) | 12-Dec-26 | Confirmed by Puja; MD approval pending |
| SFG Data API table oracle_817039f9 (ERP STK_MOVEMENT_FY), TNATURE = PROD only, read by `npm run sync:drum-stock` and `POST /api/jobs/drum-purchase` | Drum purchase: production entry of every drum made – drum production receipts (MD01…) against wooden flanges issued to drum assembly, per plant, flange and day; Wrong entries tab and the weekly consolidated mail to the MD and Sambhu (`POST /api/jobs/drum-purchase?mail=weekly`, once a week; `GET …?mail=preview` shows it without sending). Drum indents are raised by the system from the plan and sent for approval, never by hand | 12-Dec-26 | Confirmed by Puja; MD approval pending |
| Drum Requirement sheet, tab "Drum Requisition for delivery" (A:Q), and DRUM INDENT sheet 1ouQeYujjZxM0yPDJwJcV-f7heyTrsBrthbPRRr58yM4, tab "VENDOR'S DETAILS", read with the service account by `npm run cutover:drum-purchase` (a dry run that writes nothing; `-- --apply` is the cutover, once; `-- --apply --vendors` also the vendor details). Never written; no two-way sync | Drum purchase cutover (docs/drum-purchase-cutover.md): the sheet's later requisitions and figures, an opening order per requisition already ordered (vendor and PO no. filled in on the order tracker), vendor names, supplier codes, mails and numbers. The tab's rates are listed, never imported | 24-Dec-26 | Asked by the user 24-Dec-26 (guide by Puja, 23-Dec-26); the cutover itself is not run yet |
| Typed in by the purchase person and stores: orders, PO numbers, arrivals with an invoice photo. The photo goes to the Google Drive folder "Drum purchase invoice photos" of the app's Drive login (GOOGLE_CREDENTIALS_JSON / GOOGLE_TOKEN_JSON; DRUM_DRIVE_FOLDER_ID if set), and is opened only through `/api/purchase/drum/invoice`, which checks Purchase access | Purchase > Packing material > Drum: Orders to place, Order tracker, Receipts (tables `dp_orders`, `dp_order_lines`, `dp_order_reqs`, `dp_receipts`) | 24-Dec-26 | Asked by the user 24-Dec-26: every uploaded file goes to Google Drive |
| Power BI Master Data, Google Sheet 1tvNGq3F4zridjgrZdk3YqIcC9WkBBk9k4MPo59rEql4 – CONT EX 2 tabs (contracts in hand / execution; HOME: TDR COST, WR COST, T VA %, W VA %) | Business Flow: planned RM cost and value addition per contract item for the Order P&L; cross-check of contract execution. All 27 CONT EX 2 tabs are copied as master tables (lib/master/tabs.ts) by POST /api/jobs/master-sheets on the outside scheduler | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| LASER - PARTY CONTACT MASTER, Google Sheet 1u_dWib42KT9XFBUpS4_J765pUjV1XgnaZXBQeILgwAQ – tabs LASER, GMD - Water, OTHER PARTIES, read-only by `npm run import:contacts` (`-- --dry` only counts), run by hand when the sheet changes, on a computer with the gmd-dashboard-website folder beside this one (its Google login is used) | Contacts page (/contacts), table `master_contact`: party, contact as saved in WhatsApp, number, relation (Laser / GMD / Others), match status. A number gone from the sheet is kept | 16-Dec-26 | Asked by the user 16-Dec-26; MD approval pending |
| CANDIDATE PROFILES, Google Sheet 1LCZ6uT5e4FInUnTkX4FUor05uwgnTlVASyUW1Bzbnh0 – tab MAIN SHEET, rows with CATEGORY-B = LASER, read once with the service account by `npm run import:hr-candidates` (`-- --dry` only counts); no sync: a row already copied is never overwritten | HR > Recruitment (/hr/recruitment), table `hr_candidate`: every column edited on the page; the CV link on the Name cell becomes the first attachment; files dropped on a candidate go to the HR folder in Drive (HR_DRIVE_FOLDER_ID = 1e9TW64HhUVFYBt3oubDVCurGnLIyMkMi, made by the app's Drive login GOOGLE_CREDENTIALS_JSON / GOOGLE_TOKEN_JSON; its scope drive.file writes only into folders it made, so a folder made by hand is refused). Conversations arrive by POST /api/webhook/hr (Bearer JOB_SECRET) into `hr_candidate_thread` | 21-Dec-26 | Asked by the user 21-Dec-26; MD approval pending |
| The MD's Legal app on claude.ai, moved once by `npm run import:legal` from a file kept outside this repository; no sync, a record already here is never overwritten | Legal (/legal), tables `legal_subject`, `legal_card`, `legal_info`, `legal_note` ([docs/legal.md](docs/legal.md)) | 21-Dec-26 | Asked by the MD 21-Dec-26 |
| The MD's Meeting Board on claude.ai: his Google Calendar read and booked as him through the service account (scope calendar.events), and the board's records kept in step by the MCP tool `meeting_sync` from his own Claude | Management > Meeting (/management/meeting), table `meeting_doc`; MD only ([lib/meeting/board.ts](lib/meeting/board.ts)) | 22-Dec-26 | Asked by the MD 22-Dec-26 |
| Tender Executive Dashboard (http://192.168.1.190:3126, LAN sync only; executive register and EMD register, read-only; Links and Password never read) | Business Flow Stage 0: AI relevance, APP / APS / APM, assigned person, participation, result (won / lost), EMD / BG / UTR, docket no. → Stage 1, contract / LOI-PO no. → Stage 3 | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| GeM's public bid pages (`bidplus.gem.gov.in`: the bid list with its status, and the result page of an awarded bid; no sign-in), one request a second: `GET /api/jobs/gem-results` (Vercel Cron, every hour, 25 tenders a run, each tender at most once in 20 hours; On / Off on the Connectors page; `?preview=1` shows what it would change and writes nothing) | Tender desk > Submitted and Results (`lib/tender-desk/gem-results.ts`): current status, L1, L2, our rank and value of the GeM tenders we participated in that still wait for a result, and a later closing date. Status only moves forward; a cell a person filled is never overwritten; every change is in Settings > Activity under "GeM results". What GeM said last is in the column Result automation status | 26-Dec-26 | Asked by the MD 26-Dec-26 (automatic update of the GeM results) |
| Tender desk's own tenders (`tender_merged`: brief, item category, quantity as the portal gives it, the AI relevance) and its master item list (`Items`, by schedule), read by Claude (`CLAUDE_API_KEY`, model `AUTO_APP_MODEL`, default claude-opus-5-5) one tender at a time: `GET /api/jobs/tender-auto-app` (Vercel Cron, twice an hour; starts switched off on the Connectors page; `?preview=1` shows the verdicts and writes nothing) | Tender desk > Decide: automatic APP (`lib/tender-desk/auto-app.ts`). Claude states facts (our product or not, supply or works, other goods, km with the words read); a fixed rule decides: our product, supply only, 10 km or more = Yes; small quantity, not our product, mixed items = No; no quantity, works / EPC and large orders of what we do not make are left to a person. The reason shows under "Auto APP"; a person's APP is never overwritten. Measured against 2,102 tenders people decided and, with Claude reading, on 500 of them: 79% decided, 98% the same as the person (`node scripts/tender-auto-app-backtest.ts` repeats it) | 24-Dec-26 | Asked by the user 24-Dec-26 ("our product and minimum 10 km", both Yes and No, Claude as the LLM) |
| Tender desk's tenders with APP yes and APS not given (`tender_merged`), as a CSV put in Google Drive by the app's Drive login (folder "Tender desk APS lists"; the file is readable by whoever holds its link, the WhatsApp service fetches it) | Tender desk: the list of tenders waiting for APS on WhatsApp (`lib/tender-desk/aps-list.ts`). When a run of the automatic APP has set a Yes, each person ticked on Tender desk > Settings > APS list (app users with a mobile number) gets one document message through the `notifications` queue: tender ID, organisation, deadline, item, quantity, nearest deadline first | 24-Dec-26 | Asked by the user 24-Dec-26 ("on complete ... a WhatsApp message to the MQ with a CSV on Google Drive, APP yes and waiting APS") |
| LASERPOWER ENQUIRY (laser-tender) database, 192.168.1.190:5432 `quotation-backup` – copied whole into this app's database by `npm run tender:copy` (office LAN; docs/order-chain-merge-base.md); Stage 1 reads it through `lib/flow/sources/enquiries.ts` | Enquiry desk and Quotation desk pages (/enquiry, /quotation); Business Flow Stage 1: enquiries with docket, allocation, quotation / contract no., Lost / Still Scope | 11-Dec-26 | Merge asked by the user 11-Dec-26; database named in laser-tender's .env |
| Office app database on office server – future source for enquiries / item lists (replaces Smartsheet); switching is a change to `lib/flow/sources/enquiries.ts` only | Business Flow Stage 1 enquiries and the item lists, once IT gives read-only access | 10-Dec-26 | Confirmed by Puja 10-Dec-26; MD approval pending; access to be given by IT |
| Enquiry mails – an @laserpowerinfra.com mailbox (FLOW_ENQUIRY_MAILBOX), read-only; cable / conductor enquiries only, doubtful mails wait for a person | Business Flow Stage 1: enquiries made from mails (MAIL-… until a docket is given) | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| Mail Documents – Mapping Guideline, Google Sheet 1589ghckqGydZe-yiPstvdaPGWGr-cCu9xIyusa0Y8N8 (MAPPING tab), and SFG Data API bal_mc_docs / sample_docs | Business Flow: mail trail per order document (contract, quotation, MC, production order, offer, DI, LOI/PO, docket), newest first on the item chain; sender kept only for @laserpowerinfra.com | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| SFG Data API – oracle_open_contract and the sales chain tables already synced by lib/sales/sync.ts (sales_contract_lines, sales_mc_lines, sales_prod_orders) | Business Flow Stage 3 live source for open contract lines (qty, MC, offer, inspection, DI, billed); differences from CONT DUMP listed as "Two sources differ" | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| SFG Data API – date_wise_rm_rate (RM rate by date) and oracle_f0e2d745 (EMP_MASTER: code, name, department, designation only) | Business Flow: Order P&L "RM cost at bill-date rates" (MC-stage BOM × rate on the bill date); quotation staff code → name for "held by" | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| LASER MFG SALE BILL, Google Sheet 1tXiJC9AZNiAAoL8mM_KxKuzrFqzuk-n3n16abJbaam0 (all invoice lines of the year), and CLAUDE COSTINGS 108aUfQhqlXK1c7Lb9Gea7d4UqW2INuACfZv2186Onus (ITEM COSTING) | Business Flow Order P&L for the financial year: revenue and freight per invoice line; quoted RM cost per km for the quoted margin | 10-Dec-26 | Confirmed by Puja; MD approval pending |
| MD brief "Cable Manufacturing unit New" (`docs/Cable-Manufacturing-unit-New.md`, 14-Dec-26) and the MD's KHG website database script `tools/khg-db/khg-website-db.sh` (developer handover mail of 14-Dec-26) – applied as migration `20261214140000_khg_schema` (schema `khg` in this app's database) | Cable mfg unit new tab: the brief's text and the KHG website tables | 14-Dec-26 | Confirmed by Puja; MD approval pending |
| Capital Goods Vendor Master, Google Sheet 1LWcP7_0QCSUl6i8ufg_iBpVX_yiNU7BBi9D0jWKYQ2Q – every vendor tab, Mail Log, App – RFQ Vendors / Quotations / Vendor Contacts / Pending Items / MD Checklist / Requirement Site / Call Log / Alerts, Extruder Service Engineers (read only through the service account; `npm run khg:sync` replaces the loaded rows, nothing is written back or sent). The Vendor Call List and the subject trackers are in the next row; headers of every tab: docs/khg-sheet-map.md | Cable mfg unit new: purchase module (pending, MD checklist, requirements, items, offers, compare, quotations, mails, vendors), call list, vendors and mails per subject | 14-Dec-26 | Confirmed by Puja; MD approval pending |
| KHG subject trackers (Developer Guide 3.3): Kharagpur Expansion – Capacity Enhancement (14Z7OlHB8lFNSLZ7G2kxRwZWnU4UVGUuzPI5Jq7aNQNc), CCV Line Building (1Sceal6xrvf5iAxWeMABHtQE-148lOqaXclgKABVIYnQ), Land Filling and Landscaping (1yH8hWjz0Ivtwo5aZDVc19tX5PWJOQvIhJQAjHAI76bk), KHG – Boundary Wall Assessment (144DJTyNPOiCu9c0owxf8amMTQAgtkSdFybHtj_ByMec), Drum Storage Cage (1jYCjXSt4IK0Fl7y_MZLNZVOTp1kvZFQx18VZNzizRHo), Extruder Assembly (1e6Ujd9VEtYZe2bL2g5vk6uVlg3N98HppHhPc9_7fBE0) – gates, activities, items, meeting updates, Q&A, land filling daily entries, wall quotations and survey, cage work into schema khg (lib/khg/trackers.ts, as the MD's sheet_map), read only. Shared with the service account on 14-Dec-26 (Expansion, Building, Extruder, Boundary Wall, Drum Cage, and the Vendor Call List); Land Filling not yet – it keeps the rows of a read made through Puja's Google account that day (`npm run khg:sync -- --from <dir>`; the sync log says so). Shared as Viewer with the service account, `npm run khg:sync` refreshes them | Cable mfg unit new: Shed A/B/C layout, Cranes, Lintu shed, Land filling, Drum storage cages, Extruder assembly | 14-Dec-26 | Confirmed by Puja; MD approval pending |
| Lintu shed civil comparison (1KZPmSOR2HDpsBgg5g2ZKyTEQSJABdnWnjxpzj0v8eKg) and Lintu shed PEB BOQ (1PgpgUk_c5VWr6d7yWUXXXQXqkssJAhz54mVAJAliDuo), Google Sheets – named in Puja's KHG apps brief (Task 2) of 14-Dec-26; not shared with the service account yet (see "Pending sheet access" below) | Cable mfg unit new: Lintu shed | 14-Dec-26 | Confirmed by Puja; MD approval pending |
| Shed A, B, C full layout Rev C2 (13-Dec-2026), the MD's working drawing – its block, gate, open-point and revision data copied as is into `lib/khg-unit/shed-layout.ts` | Cable mfg unit new → Shed A/B/C layout: the drawing, points to decide, all blocks, revisions | 14-Dec-26 | Confirmed by Puja; MD approval pending |

**Poly Park cards (12-Dec-26, Puja):** every Kharagpur card type and the Club & Run pages are shown for Poly Park at `/dhulagori/cards` and `/dhulagori/club-run`, on the same templates. `lib/dhulagori/cards.ts` writes the HT plan as a card issue in the dhulagori schema; its machines, sections and rates are in `prisma/data/polypark_cards_v5_rules.json` (Kharagpur card rule format). The sheet's lots are copied into the Poly Park Club & Run tables. A new version comes from the cards' "New version" button, `npm run cards:polypark`, or each `npm run sync:polypark`. Labour and drum cards say what is missing until the Poly Park roster and drum requirement exist.
