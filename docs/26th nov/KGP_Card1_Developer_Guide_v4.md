# KGP Machine Production Cards (Card 1) – Developer Guide v4

**Date:** 26-Nov-2026 · **Owner:** Deepak Goel (MD) · **Replaces:** Card 1 Developer Guide v3 (21-Nov-26) and the 23-Nov "card rules – update"

**Reference card:** `KGP_Machine_Production_Cards_No2_27Nov-17Dec.html`, Production Card No. 2 (draft, 27 Nov – 17 Dec). It is built from the SFG dashboard pulled live at 26-Nov-26 14:37 IST.
- **Use it as the template:** keep its HTML and CSS as they are and fill the data into the `data-section` blocks (section 5).
- **Rule values:** come only from `card1_rules_v4.json` (sent with this guide) and from the sheets in section 1. Nothing is typed into code.
- **Missing values:** a value missing in a source shows on the card as "to confirm"; the code never fills it in.

**Build order:** sync sources (section 1) → fill tables (sections 2–3) → plan (section 4) → build the HTML (section 5).

---

## 1. Sources – where every value comes from

| Ref | Source | Where exactly | Refresh | Used for |
|---|---|---|---|---|
| **SFG-1** | SFG dashboard (laser-sfg.duckdns.org), page **"SFG Dashboard"** (main page, title "SFG BOM Requirements Dashboard") | Order-line data behind the page, JS global `LINES_ALL` (one row per production order × SFG item) | Live; pull just before every card | Balances, done qty, stage, item, FG type, BOM key, contract |
| **SFG-2** | SFG dashboard, Oracle **BOM master** (same page, loaded by `loadOracleMasterData_()`) | JS global `ORACLE_MASTER_ROWS` | Daily | kg of each raw material per km of each SFG item |
| **S1** | Google Sheet **"KGP Production Lots – Club & Run Together"** `1fOY-x0tEh20S8jC2cHg2LkaF8N1bGAcHYGaKJNlF_30` | Tab **Lots** (header row 1), tab **Orders** (header row 1) | Any time (MD) | Which orders are planned, lot, run order, party, MC, cable text, Supply from |
| **S4** | Google Sheet **"KHG Machines to Run Daily"** `1EiRA3GUfM0aI7Mp1IpPDqnK41L3PBWN-nvje7AK3dWg` | Tab **Machines** (header row 6) | Rarely (MD) | Men per shift on each machine page |
| **S9** | Google Sheet **Samrat_VINAY-DHIRAJ – "RAW MATERIALS REQUIREMENT"** `1LYLR9h7LiWtqsFYS0eeBvrm-li-6XLUWm56R3KYMfSw` | Tab **RAW MATERIALS REQUIREMENT** (header row 2) | When contracts change (Samrat) | Drum code, drum name and metres per drum for ACSR lines on Skip 8 / Skip 10 |
| **R1** | Rules file **`card1_rules_v4.json`** (MD decisions, sent with this guide) | Arrays listed in 2.2 | New file version each time the MD changes a rule | Machines, routes, rates, limits, sequences, order decisions, party short names, card wording |

**Not a source for Card 1.** These are never read for this card:
- Grid (WorkOnGrid).
- "KGP Finished Goods Drum Stock & Alternative". It is used for drum stock on Cards 3 and 4 only, never for drum size.
- The roster and the skill sheet. They are used by Card 2.
- The Club & Run balance columns K–P.

**Copies the backend may read instead of the original:**
- **Card data sheet:** "Armouring 5 – SFG Dashboard Data" `1V5YkE3ukRRib_1hlUU3xDTZuskJaYCXMPPcbqIeKPPI` has these tabs:
  - **Order lines:** copy of SFG-1.
  - **Material per item:** copy of SFG-2.
  - **C&R Lots / C&R Orders:** copy of S1.
  - **Men per shift:** copy of S4.
  - **README:** cells B2 and D2 give the time of the SFG pull.
- **Your database:** the tables `sfg_order_lines`, `bom_lines`, `club_lots`, `club_orders` and `machine_men` already hold the same data.
- **Freshness check:** use a copy only if its pull time is less than 18 hours old (`sync_runs.s8PulledAt` or README B2). If it is older, do not build the card. Show "Balances are older than 18 hours – card not made".

### 1.1 SFG-1 fields (`LINES_ALL`, SFG Dashboard page)

| Field in `LINES_ALL` | Meaning | Goes to |
|---|---|---|
| `PORD_NO` | Production order, e.g. P726Y-00295 (P7 = Kharagpur cable; P1 = HT core for Poly Park) | `sfg_order_lines.prodOrder` |
| `SFG_LEVEL_3_NAME`, `SFG_LEVEL_4_NAME`, `FG_LEVEL_4_NAME` | Run through the page function `sfgLevelSchedule_(L3, L4, FG4)` (all trimmed, upper case) to get the **stage**: CONDUCTOR, INSULATION, LAYING, INNER, ARMOURING, FINISH (= outer sheath), TAPING, … | `sfg_order_lines.stage` |
| `SFG_LEVEL_4_NAME` (raw) | Conductor build: "7 STRAND", "37 STRAND", "SHAPED CONDUCTOR", "COMPACT CONDUCTOR". Used for the 19 / 37-wire rule | `sfg_order_lines.sfgLevel4` **(new column)** |
| `SFG_CODE` | SFG item code of that stage | `sfg_order_lines.sfgCode` |
| `SFG_NAME` | SFG item name; size = first number in it ("300 SQ. MM. SHAPED CONDUCTOR" → 300) | `sfg_order_lines.sfgItem` |
| `SFG_NET_ORD_QTY` | Net order qty at that stage (core km up to INSULATION, km from LAYING) | `sfg_order_lines.netQty` |
| page function `getLineProdDone(line)` | Done qty. It is ERP production (`JC_PROD`) with the dashboard's manual / split entries. **If `SFG_REQUIRED_AG_BAL TO PRD FG` ≤ 0, done = net** (fully produced) | `sfg_order_lines.doneQty` |
| net − done | Balance; a value below 0.05 counts as 0 (complete) | `sfg_order_lines.balance` |
| `FG_LEVEL_4_NAME` | FG type: contains "BIG" → big cable, "SMALL" → small cable, HT → big | `sfg_order_lines.fgType` |
| `PORD_NO` prefix | "P7…" → Kharagpur; P1 HT core orders → "Core for Poly Park (P1)" | `sfg_order_lines.scope` |
| `SFG_BOM` | BOM key → SFG-2 `BOM_ID` | `sfg_order_lines.sfgBom` |
| `FGITEMCODE` (or `FG_ITEM_CODE`) | FG item code (for the S9 drum key) | `sfg_order_lines.fgItemCode` |
| `CONTRACT_VRNO` (or `CONT_VRNO`) | Contract no. (for the S9 drum key) | `sfg_order_lines.contractNo` |

**Rows to pull:**
- Every line of every order that appears in S1 Orders with a lot ticked "Approved by MD", for both P7 and P1 orders.
- All lines of an order are pulled when any one line has balance > 0.05. They are needed for the opening stocks.

### 1.2 SFG-2 fields (`ORACLE_MASTER_ROWS`)

| Field | Goes to |
|---|---|
| `BOM_ID` | `bom_lines.sfgBom` (= `sfg_order_lines.sfgBom`) |
| `SLNO` | `bom_lines.lineNo` |
| `BOM_ITEM_CODE` | `bom_lines.materialCode` |
| `RM_NAME` | `bom_lines.material` (trimmed) |
| `QTYUNIT` | `bom_lines.kgPerKm`: kg of that material per km of the SFG item (core km or km, as the item's unit) |
| `UM` | unit, "KG" |

### 1.3 S1 Club & Run sheet

**Tab Lots** (read by heading):

| Column | Heading | Goes to |
|---|---|---|
| A | Run Order (1 = first) | `club_lots.runOrder` |
| B | Lot No | `club_lots.lotNo` |
| I | Approved by MD | `club_lots.approvedByMd` (TRUE / FALSE). **Plan only TRUE.** |

**Tab Orders:**

| Column | Heading | Goes to |
|---|---|---|
| A | Prod. Order | `club_orders.prodOrder` |
| B | MC No | `club_orders.mcNo` → card "MC" |
| C | Party | `club_orders.party` → short name through R1 `partyShort` |
| D | Cable | `club_orders.cable` (strip / wire, ACSR name, kV) |
| E | Size (sq mm) | `club_orders.sizeSqmm` |
| F | Cores | `club_orders.cores` |
| H | Insulation | `club_orders.insulation` (XLPE / PVC / "XLPE 11 kV" / "XLPE 33 kV") |
| Q | Pending from | `club_orders.pendingFrom` (shown only; not used for quantities) |
| R | Lot No | `club_orders.lotNo` |
| S | Run Order | `club_orders.runOrderInLot` (formula column – read only) |
| U | Supply from | `club_orders.supplyFrom`. Any value other than blank or "Manufacture" means the order is **not planned** (the reason is shown on the cover). |

### 1.4 S4 KHG Machines to Run Daily – tab Machines (header row 6)

| Column | Heading | Goes to |
|---|---|---|
| A | Machine | `machine_men.machine`, joined to the card machine by R1 `machines[].s4Name` |
| F | Men per shift (you fill) | `machine_men.menPerShift`; blank → card shows "Men per shift not set in “KHG Machines to Run Daily” – MD to fill" |

### 1.5 S9 RAW MATERIALS REQUIREMENT (header row 2)

| Column | Heading | Used for |
|---|---|---|
| A | Contract No+ item | Key = `sfg_order_lines.contractNo` + `sfg_order_lines.fgItemCode` |
| AO | Packing Leanth | Metres per drum → km per drum = AO / 1000 |
| AR | Drum Code | Card text (e.g. MD0100085) |
| AS | DRUM NAME | Card text (e.g. 43×15×28×2.25) |

If the key is not found, the card shows "Drum size not in RM Requirement sheet – Samrat to fill" and counts no drums.

### 1.6 R1 rules file `card1_rules_v4.json`

| Array / object | Holds |
|---|---|
| `machines` | The 22 machine pages in card order: name, S4 name, group, runs, makes, speed text, feed text, note, order-wise or not, which machines' days a WD machine follows |
| `conductorRoute` | Which machine makes each order's conductor, and its rate |
| `mdFirst` | MD run order on a machine (made first, in the listed order) |
| `insulationRoute` | Extruder 35 orders, Extruder 22 rates by size, Sioplas 4 rate by kV, tonnage per day |
| `htSequence`, `htDone` | Sioplas 4 / MS-11 order sequence with kV |
| `acsr` | Skip 8 / Skip 10 orders, sequence, rate |
| `layingRoute` | Laying 7 / Laying 5 rule and rates, WIP cap |
| `sheathRoute` | Extruder 51 order list, rates and tonnage of both sheathing extruders, inner-stock targets |
| `armouring` | Armouring 5 rates |
| `bigSmall` | Big / small rule and overrides |
| `limits` | All stock caps and thresholds |
| `orderDecisions` | MD decisions per order (not planned + reason; Laser 298 IS / Normal split) |
| `partyShort` | Short party name for the card |
| `cardFormat` | Titles, serial number, action lines, wording |

R1 is the only place for these values. When the MD changes a rule, a new file version is issued and the table is replaced. The MD still has to say whether R1 moves into a sheet tab; until then the file is the source.

---

## 2. Schema (Prisma)

### 2.1 Existing tables – reused, with the new columns marked `// v4`

```prisma
model ClubLot   { lotNo String @id  runOrder Int  approvedByMd Boolean  status String?  /* existing columns kept */ }
model ClubOrder {
  prodOrder String @id  mcNo String?  party String?  cable String?  sizeSqmm Float?  cores Float?  insulation String?
  lotNo String?  runOrderInLot Int?  supplyFrom String?  pendingFrom String?   /* existing columns kept */
}
model SfgOrderLine {
  id Int @id @default(autoincrement())
  prodOrder String  fgType String?  stage String  sfgCode String  sfgItem String
  netQty Float  doneQty Float  balance Float  scope String?  sfgBom String?  fgItemCode String?  contractNo String?
  sfgLevel4 String?          // v4: raw SFG_LEVEL_4_NAME (7 STRAND / 37 STRAND / SHAPED / COMPACT)
  pulledAt  DateTime?        // v4: time of the SFG pull
  @@unique([prodOrder, stage, sfgCode])
}
model BomLine    { id Int @id @default(autoincrement())  sfgBom String  lineNo Float  materialCode String  material String  kgPerKm Float }
model MachineMen { machine String @id  menPerShift Int?  mustRunDaily Boolean }

model CardIssue {
  id Int @id @default(autoincrement())
  cardNo Int                 // v4: "Production Card No. n" – replaces version/rev
  d0 DateTime @db.Date
  periodEnd DateTime @db.Date   // v4: last day with a planned job
  sfgPulledAt String
  rulesVersion String        // v4: R1 version used
  bottleneck String          // v4
  review Boolean             // true = FOR REVIEW watermark
  jobs CardJob[]  notPlanned CardNotPlanned[]  toConfirm CardToConfirm[]
}
model CardJob {              // = table card_plan
  id Int @id @default(autoincrement())  issueId Int  rowNo Int  day DateTime @db.Date
  process String  machine String  prodOrder String  mc String?  partyCable String  jobText String  lot String?
  qty Float  unit String  sizeCore String  material String  feed String
  feedStatus String          // ok | drum | halt
  drumNote String?           // v4: orange drum line for ACSR
  materials Json             // v4: [{material, kg}] for the raw-material tables
  timeUsed Float             // v4: fraction of the machine day used (qty / rate) – for the bottleneck
  issue CardIssue @relation(fields:[issueId], references:[id])
}
```

### 2.2 New tables

```prisma
model CardNotPlanned { id Int @id @default(autoincrement())  issueId Int  orderText String  reason String }
model CardToConfirm  { id Int @id @default(autoincrement())  issueId Int  seq Int  text String }

// R1 rule tables – seeded from card1_rules_v4.json, replaced whole on each new version
model C1Machine     { seq Int @id  machine String @unique  s4Name String  grp String  runs String  makes String  speedText String  feedText String  note String  orderWise Boolean  workDaysFrom String[] }
model C1CondRoute   { id Int @id @default(autoincrement())  prodOrder String?  sizeSqmm Float?  htAll Boolean @default(false)  machine String  rate Float  coreFirstOn String?  note String? }
model C1MdFirst     { id Int @id @default(autoincrement())  machine String  prodOrder String  seq Int }
model C1InsRoute    { id Int @id @default(autoincrement())  machine String  prodOrder String?  minSqmm Float?  kv Int?  rate Float }
model C1Tonnage     { id Int @id @default(autoincrement())  machine String  compound String  tonnesPerDay Float }
model C1HtSequence  { prodOrder String @id  seq Int  kv Int  done Boolean @default(false) }
model C1Acsr        { prodOrder String @id  machine String  seq Int  rate Float  note String? }
model C1Laying      { machine String @id  maxSizeSqmm Float?  rate300 Float?  rateBig Float?  rateSmall Float?  wipCapKm Float }
model C1Sheath      { machine String @id  orders String[]  innerBig Float  innerSmall Float  outerBig Float  outerSmall Float }
model C1Limit       { key String @id  value Json }
model C1OrderDecision { prodOrder String @id  plan Boolean  reason String  conductorSplit Json? }
model C1PartyShort  { party String @id  short String }
```

---

## 3. How each table is filled

| Table.column | Filled from | Rule |
|---|---|---|
| `SfgOrderLine.*` | SFG-1 (1.1) | Replace the whole table at every pull. Write `pulledAt` = time of the pull. |
| `BomLine.*` | SFG-2 (1.2) | Only BOM_IDs that appear in `SfgOrderLine.sfgBom`. |
| `ClubLot.*`, `ClubOrder.*` | S1 (1.3) | Whole tabs; "-" or blank → null. |
| `MachineMen.menPerShift` | S4 column F (1.4) | Blank → null. |
| `C1*` tables | R1 file | Whole file on every new version. |
| `CardIssue.cardNo` | Last `cardNo` + 1 | Every card shown or sent gets the next number. All cards of one issue share it. |
| `CardIssue.d0` | Date chosen for the issue | Normally the next calendar day after the pull. |
| `CardIssue.periodEnd` | Max `CardJob.day` with qty > 0 | |
| `CardIssue.bottleneck` | 5.1 rule | |
| `CardNotPlanned` | 4.1 | One row per order not planned, with its reason. |
| `CardToConfirm` | R1 notes marked "to confirm", plus every blank found while building | Examples: blank men per shift, BOM line missing, drum key not found. |
| `CardJob.*` | The plan (section 4) | One row per job per day. |

### 3.1 Order meta used everywhere (built once per issue)

| Field | Formula |
|---|---|
| `po` | `ClubOrder.prodOrder` |
| `short` | Last 3 digits of po (e.g. "295") |
| `party` | `C1PartyShort[ClubOrder.party]`, else the first word of the party |
| `cableText` (LT) | `{cores}C×{size} Al {strip\|wire} {insulation}`. "strip" if `cable` contains STRIP, "wire" if it contains WIRE. Add "(railway)" if `cable` contains RAILWAY. Example: "3.5C×300 Al strip XLPE" |
| `cableText` (HT) | `3C×300 Al {kV} kV HT core`; kV from `insulation` |
| `cableText` (ACSR) | "ACSR " + conductor name in title case + " " + size + " sq mm". Example: "ACSR Raccoon 80 sq mm" |
| `partyCable` | `{party} · {cableText}` |
| `lot`, `lotRun` | `ClubOrder.lotNo`, `ClubLot.runOrder` |
| `big` | R1 `bigSmall.overrides` first, else `fgType` contains BIG, else HT → big, else small |
| core items | Pair the order's CONDUCTOR and INSULATION lines **by size** (first number in `sfgItem`). For each pair: `cond` = conductor sfgCode, `ins` = insulation sfgCode, `size`, `share` = INSULATION.netQty / LAYING.netQty (core km per cable km; 3.5C = 3 full + 1 half) |
| `full/half` | When an order has 2 core items, the smaller size is HALF core and the larger is FULL core |
| codes | `L`, `N`, `A`, `F` = sfgCode of its LAYING, INNER, ARMOURING, FINISH line |
| `layMachine` | Laying 7 if the largest core size ≤ R1 `layingRoute.Laying 7` max (35 sq mm), else Laying 5 |
| `sheathMachine` | Extruder 51 if `short` is in R1 `sheathRoute.Extruder 51.orders`, else Extruder 52 |
| `insMachine` | Extruder 35 if `short` is in R1 `insulationRoute.Extruder 35.orders`; Sioplas 4 for HT; else Extruder 22 |
| `condMachine`, `condRate` | First matching `C1CondRoute` row (order, and size if given); HT → MS-11 |
| `compound` of an item | Text of its BOM materials: contains HDPE → HDPE; XLPE → XLPE; PVC → PVC |
| `kgCompound` of an item | Σ `kgPerKm` of its BOM lines whose material contains the compound word |
| `armour` | From the ARMOURING item's BOM: "STEEL STRIP a*b" → "Strip a×b", "STEEL WIRE d" → "Wire d mm"; none → "Armour – BOM to add" |

---

## 4. The plan (fills `CardJob`)

### 4.1 Which orders are planned

1. Orders in `ClubOrder` whose lot has `approvedByMd = TRUE`. They are taken in lot run order, then by `runOrderInLot`.
2. Not planned; each goes to `CardNotPlanned` with its reason:
   - (a) `C1OrderDecision.plan = false`;
   - (b) `supplyFrom` is not blank and not "Manufacture";
   - (c) party contains "ABJ";
   - (d) every SFG line of the order has balance 0 (nothing left – not listed);
   - (e) Club & Run shows work pending but SFG shows nothing, written as "Club & Run shows … pending, SFG shows nothing pending – to confirm".
3. Orders in SFG that are in no lot are not planned. They are listed once on the cover as "Not in any approved lot".
4. A balance below 0.05 (core km / km) at any stage counts as complete.

### 4.2 Opening stock at day 0 (per order, from `SfgOrderLine.doneQty`)

```
conductor stock (core item)  = done(CONDUCTOR cond) − done(INSULATION ins)          (≥ 0, core km)
insulated stock (core item)  = done(INSULATION ins) − done(LAYING) × share           (≥ 0, core km)
laid stock                   = done(LAYING) − done(INNER)                             (≥ 0, km)
inner-sheathed stock         = done(INNER) − done(ARMOURING)                          (≥ 0, km)
armoured stock               = done(ARMOURING) − done(FINISH)                         (≥ 0, km)
HT conductor stock           = done(CONDUCTOR) − done(INSULATION) of the HT order
ACSR balance                 = balance of the ACSR CONDUCTOR line
```

Every stock is a FIFO list of pieces `(qty, machine, day)`. Opening stock is one piece with machine = none.

### 4.3 Day loop: d = 0 … `limits.horizonDays`

Each machine has 1.0 day of time per day. A job of quantity q uses q / rate.

**What a day's production adds:** it is added to the next stage's stock **after** all steps of the day, so the next stage uses it from the next day.

**Raw material of every job** is built from the BOM of the job's SFG item:
- `materials` = for each `BomLine` of the item: `{material, kg = q × kgPerKm}` (lines with kgPerKm = 0 are left out).
- `material` text = the lines joined with " · " as "<material> <kg, 0 dp> kg".
- If the item has no BOM line, the text is "BOM to add".

**Step 1 – Cable conductor** (C1CondRoute machines except MS-11)
- **Tasks:** every core item with conductor balance > 0.05.
- **Sort key:** position in `C1MdFirst` for that machine (MD-first), else 1000 + lot run; then own conductor stock ÷ share.
- **`ahead`** = Σ laying balance of orders with a lower lot run that use the same insulation machine.
  - Skip the task if `ahead` > `limits.layingAheadStopConductorKm` (40). MD-first tasks are never skipped.
- **Size class:** b ≥ 150, m 95–149, s < 95.
- **`waiting`** = conductor stock of all orders with the same insulation machine and the same class, not counting MD-first orders.
- **`room`:**
  - Normal task: `min(conductorWaitingCap[insMachine][class] − waiting, share × conductorOwnCapCoresTimes[class] − own stock)`.
  - MD-first task: `share × 9 + 40 − own stock`.
- **q** = `min(balance, timeLeft × condRate, room)`.
  - Skip if q ≤ 0.05, unless the whole balance is ≤ 0.3.
- **CardJob:**
  - process "Skip strander" or "Multistrand"; job "Conductor"; unit "core km"; sizeCore "<size> sq mm – FULL/HALF core".
  - feed "Aluminium rod from store, drawn on WD14".
  - Add " · Normal conductor (30 core km IS already made)" when the `conductorSplit` of the order is past its first part. Laser 298: the first 30 core km are "IS", the rest "Normal"; split a job that crosses the 30 core km point into two lines.
  - Add " · 19-wire: 7-wire core from Skip 7 the day before" where `coreFirstOn` is set.
- **Core first:** for a `C1CondRoute.coreFirstOn` route, also write a **Skip 7** CardJob on d − 1 with the same q.
  - job "7-wire core for <machine>"; sizeCore "<size> sq mm – 7-wire core"; material "–"; feed "Aluminium wire drawn on WD14".

**Step 2 – ACSR** (`C1Acsr`, per machine in seq)
- **q** = `min(ACSR balance, timeLeft × rate)`.
- **CardJob:** unit "km"; job = cableText; feedStatus `drum`.
  - feed "Aluminium wire drawn on WD17 (Skip 8) / WD14 (Skip 10); steel wire from store".
  - drumNote = "Drums: needs ⌈q / kmPerDrum⌉ drums of <AR> · <AS> (<AO> m) from the yard that day – run only if assembled the day before". The drum values come from S9; see 1.5 for the not-found text.

**Step 3 – HT conductor on MS-11** (`C1HtSequence` order)
- **q** = `min(conductor balance, timeLeft × 12, limits.htConductorAheadCap − Σ HT conductor stock incl. today's)`.
- **CardJob:** job "HT conductor"; sizeCore "300 sq mm – HT conductor"; feed "Aluminium rod from store, drawn on WD14".

**Step 4 – Sioplas 4 and Boiler 7** (`C1HtSequence` order, skip orders whose insulation balance ≤ 0.05)
- **kV change:** if the next order's kV ≠ the kV last run, that day is a halt day.
  - Write one CardJob with qty 0, feedStatus `halt`, partyCable "Changeover <old> kV → <new> kV", feed "1-day halt at each 33/11 kV change (MD 20-Nov)".
  - The machine does nothing else that day.
- **q** = `min(insulation balance, timeLeft × rateByKv, HT conductor stock of that order)`.
  - If q ≤ 0.05, stop for the day: the sequence waits for its conductor.
- **CardJob:** job "HT insulation"; sizeCore "300 sq mm – <kV> kV core"; feed from the FIFO pieces used (4.4).
- **Boiler 7:** same order, same q, on **d + 1**.
  - job "Curing, then to Poly Park"; feed "HT core made on Sioplas 4 on <d>".
- If the order is not finished, stop for the day.

**Step 5 – Insulation, Extruder 22 then Extruder 35**
- **Candidates:** for each LT order of the machine in lot order, skip the order if `ahead` > `layingAheadStopInsulationKm` (28). For each core item with insulation balance > 0.05:
  - `eligible = min(balance, conductor stock)`; keep it if > 0.05;
  - class B = size ≥ 150, else S;
  - keep it only if Σ insulated stock of class (all orders) < `insulatedClassCap` (26 / 44);
  - and own insulated stock < share × `insulatedOwnCapCoresTimes` (4 / 9).
- **Sort:** lot run, then own insulated stock ÷ share.
- **Compound campaign** (one compound per machine per day):
  - Keep the current compound, unless one of these holds: it has no candidate; its work (Σ eligible / rate) < `compoundMinDayWork` (0.5 day); or the first candidate is another compound and the current one has run ≥ `compoundMaxDaysBeforeSwitch` (4) days.
  - In those cases switch to the first candidate's compound and reset the day count.
- **For candidates of the chosen compound:**
  - `q = min(eligible, timeLeft × rate, classCap − classStock, ownCap − own, (tonnage − kg used today) / kgCompound)`.
  - rate: Extruder 35 = 30; Extruder 22 = 16 (≥ 150) / 24 (≥ 95) / 30.
- **CardJob:** job = compound; sizeCore "<size> sq mm – FULL/HALF core"; feed = FIFO of the conductor used.

**Step 6 – Laying 5 and Laying 7** (per machine; LT orders of that machine in lot order)
- `wip` = Σ laid + inner-sheathed stock of the orders on that laying machine.
- `can` = min over core items of (insulated stock ÷ share).
- **Rate:**
  - Laying 7 = 7;
  - Laying 5 = 3 if the largest size ≥ 300, 5 if big, 7 if small.
- **q** = `min(laying balance, can, timeLeft × rate, wipCapKm − wip)`; skip if q ≤ 0.03.
- **CardJob:** job "Laying"; sizeCore "–"; material from the LAYING item's BOM.
  - feed = one FIFO text per core item, joined by " | ". Write "insulated core (full core)" / "(half core)" for a 3.5C cable.

**Step 7 – Sheathing**, first Extruder 51 (its orders), then Extruder 52 (all other LT orders)
- **Tonnage per compound per day** from `C1Tonnage`. Compound and kg/km come from the INNER or FINISH item's BOM.
- **Inner sheath (cap X):** for orders in lot order with inner balance > 0.03 and laid stock > 0.03:
  - `q = min(inner balance, laid stock, timeLeft × innerRate, X − Σ inner stock of the machine's orders, tonnage room)`.
  - innerRate: Extruder 51 = 12; Extruder 52 = 9 big / 12 small.
- **Order of work in the day:**
  1. Inner sheath with X = 9.
  2. Outer sheath of every order with armoured stock > 0.03: `q = min(outer balance, armoured stock, timeLeft × outerRate, tonnage room)`. outerRate: Extruder 51 = 13; Extruder 52 = 8 big / 13 small.
  3. Inner sheath again with X = 16.
- **CardJob:** sizeCore "INNER sheath" / "OUTER sheath"; job "Inner sheath (<compound>)" / "Outer sheath (<compound>)".
  - feed = FIFO of laid cable / armoured cable.

**Step 8 – Armouring 5**
- **Candidates:** orders with armouring balance > 0.03 and inner-sheathed stock > 0.03.
- **Sort:** armour ≠ current armour (current first), then lot run.
- **q** = `min(armour balance, inner stock, timeLeft × (7 big / 10 small))`.
- **job** = armour text, plus " – strip change" when it differs from the previous armouring job.
- **feed** = FIFO of the inner-sheathed cable.

**Step 9** – Add the day's production to the stocks.

### 4.4 Feed text (FIFO)

When a job uses stock, take pieces from the front of the list.

```
all pieces used are opening stock      → "<what>: ready in stock (<opening qty, 2 dp> <unit>)"
some opening, rest made                → "<what>: part from stock, rest from <machine(s)> on <first day>–<last day>"
all made                               → "<what>: from <machine(s)> on <first day>–<last day>"   (one day → just that day)
```

`<what>` is one of: conductor / HT conductor / insulated core (full core / half core) / laid cable / armoured cable / inner-sheathed cable. Days are written "d Mon".

Because a stage only uses stock made on earlier days, **feed missing is always 0** and no job is "same day – no margin".

---

## 5. Building the card from the tables (template = the reference HTML)

Keep the template's `<style>` block unchanged: fonts (Roboto, embedded), colours, `@page` and print rules. Fill only the parts below.

**Global:**
- `@page @top-left` = "KGP Machine Production Cards · Production Card No. {cardNo}".
- `@page @top-right` = "Card No. {cardNo} · Page " counter(page) " of " counter(pages).
- `div.wm` "FOR REVIEW PURPOSE ONLY" is placed before every page block when `CardIssue.review = true`, and left out on the issued card.
- **Every page block** `div.page` starts with:
  - `span.cardno` "Production Card No. {cardNo}";
  - `span.action` = the action line (5.1, 5.2, 5.3);
  - `div.grp` "Kharagpur plant · {group}";
  - `h1` = page title.
- **Period text** = "{d0 d Mon} to {periodEnd d Mon} {yyyy} ({n} days – till the last day of the approved Club & Run plan)", where n = periodEnd − d0 + 1.

### 5.1 Cover page (first `div.page`)

Action: `cardFormat.action`. Title "KGP Machine Production Cards".

**`table.facts[data-section=facts]`** (label | value):

| Label | Value / source |
|---|---|
| Card period | period text |
| Data | "Balances: SFG dashboard live as of {CardIssue.sfgPulledAt} (pulled fresh for this card). Lots: Club & Run sheet, only lots ticked “Approved by MD”, in run order." |
| Machines | "{count of C1Machine}, one or more pages each, in process order: wire drawing → skip → multistrand → laying → armouring → extruders, Sioplas and curing" |
| Stage-feed check | "Job lines checked {N} · feed in stock or from the store {S} · feed made by the previous machine a day or more ahead {N−S} · same day – no margin 0 · feed missing 0". N = CardJob rows with qty > 0. S = rows whose feed contains "ready in stock" or "from store", or starts with "Aluminium". |
| Need drums from the yard | "{count of CardJob feedStatus = drum} ACSR lines (Skip 8, Skip 10) – drums must be assembled the day before" (orange, class `att`) |
| Slowest step | "{bottleneck} – it decides the finish date" (orange) |
| Men on each machine | Fixed text: "Men needed per shift is on each machine page. Names are only on the Labour Allocation Card." |
| Raw material | Fixed text: "Issue plan for the store on the next page; each machine page shows its own issue" |

**Right box:** `div.how` "How to read this card" (fixed text) and `div.leg` legend (fixed).

**`table[data-section=cover-glance]` "All machines at a glance"**, one row per `C1Machine` in seq:

| Column | Source |
|---|---|
| Machine | `C1Machine.machine` (bold) |
| Group | `C1Machine.grp` |
| Working days | "{w} of {n}", w = number of working days (rule below) |
| Planned in this period | Σ CardJob.qty of the machine grouped by unit, e.g. "109.7 core km". For WD machines: "runs {w} days". |
| Load | Load rule below; class `bn` (red) for the bottleneck, `att` (orange) for no or low load |
| Men per shift | `MachineMen.menPerShift`; null → "to confirm" (orange) |

**Working days:**
- Order-wise machine: distinct `CardJob.day` with qty > 0.
- WD machine: the union of the working days of the machines in `C1Machine.workDaysFrom`.

**Bottleneck:** among `cardFormat.bottleneckCandidates`, the machine with the largest Σ `CardJob.timeUsed`.

**Load rule:**
- Bottleneck → "Slowest step – this machine decides the finish date".
- w = 0 → "No work in this period – the labour can be utilized for some other purposes".
- w ≤ `cardFormat.lowLoadDays` (3) → "Low – works only {w} of {n} days. On the other days the labour can be utilized for some other purposes".
- Otherwise → "Normal".

**`table[data-section=cover-not-planned]`** "Not planned on this card": rows of `CardNotPlanned` (Order | Reason in orange).

**`table[data-section=cover-to-confirm]`** "To confirm": rows of `CardToConfirm` (No. | text).

### 5.2 Page 2 – Raw material issue plan

- Action: `cardFormat.rmAction`. Group "Raw material". Title "Raw material issue plan – for the KGP RM store".
- **`table.facts`:**
  - Card period.
  - Quantity: "Planned quantity × ERP bill of material (kg per km). Issue on the morning of the date, for the day and night shift of that date."
  - Stock check: "Against KGP RM Control – Opening Stock, Issue & Requisition; shortages go on the KGP Raw Material Requisition."
- **`table[data-section=rm-total]`:** one row per material over all CardJob.materials, sorted by total kg, descending.
  - Material | Total kg (0 dp, bold) | "Machine kg · Machine kg …".
- **`table.jobs[data-section=rm-by-date]`:** one `<tbody>` per day, so a day never splits across pages.
  - Rows = materials of that day, sorted by kg, descending: Date (first row only, "Ddd d Mon") | Material | kg | machines that take it that day.

### 5.3 One page block per machine (`C1Machine` in seq, all 22, even with no work)

- Action: `cardFormat.action`, or "FOR INFORMATION ONLY" when w = 0. Group = `C1Machine.grp`. Title = machine.
- Left: **`table.facts[data-section=facts]`**:

| Label | Source |
|---|---|
| Machine group | `C1Machine.grp` |
| Makes | `C1Machine.makes` |
| Runs | `C1Machine.runs` |
| Daily speed / limit | `C1Machine.speedText` |
| Feed comes from | `C1Machine.feedText` |
| Men needed | "{menPerShift} in each shift · names are on the Labour Allocation Card". Null → orange "Men per shift not set in “KHG Machines to Run Daily” – MD to fill". w = 0 → "None in this period". |
| Card period | period text |
| Planned in this period | "**{Σ qty by unit}** on {w} of {n} days" (WD: "**runs** on …") |
| Load | load rule; class `bn` / `att` |
| Note | `C1Machine.note`, or "–" |

- Right: **`table.cal[data-section=calendar]`** "Work days in this card":
  - **Weeks:** Mon–Sun, from the Monday of d0's week to the Sunday after periodEnd.
  - **Cell inside the period:**
    - Working day → class `work` (green), big number = Σ qty that day (1 dp), or "runs" for WD machines.
    - Otherwise → class `idle` (yellow) with "off", or "halt – changeover" if the day has a `halt` row.
  - Cell outside the period → class `out` (grey).
  - **Day label** = day number; add the month on the 1st and on the first cell.
  - **"●" after the label** when that day has a job whose text (part before " – ") differs from the previous job of the machine, or whose job text contains "change".
  - Legend line under it (fixed text with `span.sw` swatches); the "●" item only when any "●" exists.
- **Below the header:**
  - **WD machines** (`orderWise = false`): `div.how` "This machine has no order-wise job list. It runs on the {w} green days to supply wire to {machines in workDaysFrom that have work}."
  - **No jobs:** `div.how` in orange "No job on this machine in this card. The labour can be utilized for some other purposes."
  - **Otherwise:** `div.how` "How to read the table…" (fixed text), then **`table.jobs[data-section=machine-jobs]`**.
    - `<thead>` has two rows that repeat on every printed page: `tr.mh` "{machine} · Jobs, day by day (continued)", and the column heads.
    - **One `<tbody>` per day** (CSS keeps it on one page). Rows = CardJob of that machine and day in `rowNo` order:

| Column (width) | Source |
|---|---|
| Date (7%) | "Ddd d Mon", bold, first row of the day only |
| Production order (10%) | `prodOrder`; below in `div.sm` = `mc` |
| Customer · cable (18%) | `partyCable`; below in `div.sm` = `jobText` (orange if it contains "change") |
| Core (9%) | `sizeCore` |
| Lot (6%) | `lot` |
| Planned qty (9%, right) | "{qty, 2 dp} {unit}"; "–" when qty = 0 |
| Material to be used (17%, small) | `material` |
| Feed – where it comes from (24%) | `feed` (" \| " becomes a line break). If feedStatus = `drum`, add `div.drum` (orange) = `drumNote`. If `halt`, the whole text is orange. |

  - Then **`table[data-section=machine-rm]`** "Raw material to issue to this machine, date by date (kg)".
    - Columns = the machine's materials in first-seen order; rows = days with any material; last row **Total**.
    - Repeating head row `tr.mh` "{machine} · Raw material (continued)".

### 5.4 Print rules (already in the template CSS – do not remove)

- A4 landscape. The page number is at the top only.
- Each machine starts a new page (`.page{break-before:page}`). A machine may run to several pages; two machines never share a page.
- Rows and day blocks never split (`tr`, `.jobs tbody {break-inside:avoid}`). Table heads repeat (`thead {display:table-header-group}`).
- **Colours:**
  - blue `#1c3a6b`
  - label `#dfe7f3`
  - attention orange `#c2410c`
  - working day green `#2e7d32`
  - off day yellow `#fde047`
  - outside grey `#eceff3`
- **Wording:** never "free" or "idle" for labour; always "the labour can be utilized for some other purposes". Name the party, not only the production order.
