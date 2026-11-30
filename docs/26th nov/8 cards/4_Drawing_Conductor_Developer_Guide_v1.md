# KGP Production Card – Card 4 of 8: Drawing & Conductor – Developer Guide v1

**Date:** 26-Nov-2026 · **Owner:** Deepak Goel (MD) · **For:** Asmita Mallick (backend team)

**What this card is:** part 4 of the 8 cards that together make one issue of the KGP Production Card ("Production Card No. n"). All 8 cards of one issue carry the same number.

**Files sent with this guide:**

| File | What it is |
|---|---|
| `4_Drawing_Conductor.html` | **Template.** Keep its `<style>` block and HTML structure. Fill only the blocks marked `data-section` (section 5 of this guide). |
| `4_KGP_Drawing_Conductor_Card_No3_27Nov-16Dec.pdf` | **One generated card** (Production Card No. 3, data of 26-Nov-26 15:23). Your card on the same data must match it. |
| `kgp_cards_v5_rules.json` | **New rule values** used by the 8 cards (sections, machine rates, codes, labels, owners, colours). Seed it into your database. |

**Page label of this card:** FOR ACTION – Shift supervisors and machine operators · **Pages in the template:** 13 (prints on 27 A4 pages)

## 0. Ground rules for all 8 cards

1. **No AI.** Every value on the card comes from a table column, a count or sum over a table, or a fixed label in the template or the rules file. Nothing is written by a model.
2. **No sentences.** Cells hold only values, codes, numbers, dates and the fixed labels given in this guide. Text is built only by joining fields with " · ". Where Guide v4.1 builds a text sentence (feed, load, men, drum note), this guide replaces it with the separate fields listed in section 3.
3. **Two colours only:** primary blue `#1c3a6b` (tint `#e6ecf5`) and secondary orange `#c2410c` (tint `#fbe9df`). Neutrals: white, line `#9aa7bd`, muted text `#5b6577`, grey `#f4f6f9`. No green, yellow or any other colour, including in the calendar. Orange is used only for: action box, bottleneck, attention values, change / drum / halt tags.
4. **Planning is unchanged.** Which jobs go on which machine on which day is still made by the Card 1 planner exactly as in **Card 1 Developer Guide v4.1, sections 1–4** (sources, tables, order meta, day loop). This guide replaces only **v4.1 section 5** (how the card is drawn) for this card, and adds the structured columns listed in section 2.
5. **Missing value:** shows "to confirm" (orange). The code never fills a value in.
6. **Card number:** `CardIssue.cardNo` = last used + 1 (next backend issue = No. 4). File name: `{no}_KGP_{CardFileKey}_Card_No{cardNo}_{d0 ddMon}-{periodEnd ddMon}.pdf`.

**Build order:** sync sources (section 1) → fill tables (sections 2–3, plus planner of v4.1 section 4) → fill the template (section 5) → print PDF (section 6).

**Machines on this card** (R2 `machines` with section = "Drawing & Conductor", groups Wire drawing, Skip strander, Multistrand): WD14, WD17, Skip 7, Skip (12+7)-1, Skip (12+7)-2, Skip 8, Skip 10, Skip 11, Buncher 4, MS-14, MS-11, MS-18.

## 1. Sources – where every value comes from

| Ref | Source | Where exactly (columns / fields) | Refresh | Used on this card for |
|---|---|---|---|---|
| **P** | Output of the Card 1 planner (v4.1 §4), stored in `CardIssue`, `CardJob`, `CardNotPlanned`, `CardToConfirm` | One row per job per machine per day | Each issue | All job, quantity, material and feed values |
| **SFG-1** | SFG dashboard (laser-sfg.duckdns.org), main page "SFG Dashboard" | JS global `LINES_ALL` → your table `sfg_order_lines` (fields: Guide v4.1 §1.1) | Live, pulled just before the card | Balances that the planner turns into jobs |
| **SFG-2** | SFG dashboard, Oracle BOM master | JS global `ORACLE_MASTER_ROWS` → `bom_lines` (`BOM_ID`, `SLNO`, `BOM_ITEM_CODE`, `RM_NAME`, `QTYUNIT` = kg per km) | Daily | kg of each raw material per job |
| **S1** | Google Sheet "KGP Production Lots – Club & Run Together" `1fOY-x0tEh20S8jC2cHg2LkaF8N1bGAcHYGaKJNlF_30` | Tab **Lots**: A Run Order, B Lot No, I Approved by MD · Tab **Orders**: A Prod. Order, B MC No, C Party, D Cable, E Size, F Cores, H Insulation, R Lot No, S Run Order, U Supply from | Any time (MD) | Which orders are planned, lot, MC, party, cable |
| **S4** | Google Sheet "KHG Machines to Run Daily" `1EiRA3GUfM0aI7Mp1IpPDqnK41L3PBWN-nvje7AK3dWg` | Tab **Machines**, header row 6: A Machine, **F Men per shift (you fill)** | Rarely (MD) | Men per shift. Blank → null → "to confirm". No fallback to column G |
| **S9** | Google Sheet Samrat_VINAY-DHIRAJ "RAW MATERIALS REQUIREMENT" `1LYLR9h7LiWtqsFYS0eeBvrm-li-6XLUWm56R3KYMfSw` | Tab RAW MATERIALS REQUIREMENT, header row 2: A Contract No+item (key = contractNo + fgItemCode), AO Packing Leanth (m per drum), AR Drum Code, AS DRUM NAME | When contracts change (Samrat) | FG drum size and metres for ACSR jobs (Skip 8, Skip 10) |
| **R1** | Rules file `card1_rules_v4_1.json` (sent with Guide v4.1) | machines, routes, rates, limits, order decisions, party short names | New version on each MD change | Planner rules (v4.1 §4) |
| **R2** | Rules file **`kgp_cards_v5_rules.json`** (sent with this guide) | `sections`, `machines`, `machineRates`, `loadStatus`, `feedSources`, `reasonCodes`, `orderDecisionReasonCodes`, `toConfirm`, `autoToConfirm`, `actionOwners`, `actionLabels`, `pageLabels`, `colours`, `cardFormat` | New version on each MD change | Everything on the 8 cards that is not a planner result |

**Not used by any of the 8 cards:** Grid (WorkOnGrid); the Club & Run balance columns K–P; "KGP Finished Goods Drum Stock & Alternative" (drum stock is Cards FG Drum Requirement / Drum Assembly only); roster and skill sheets (Labour Allocation Card only).

**Freshness:** build the card only if the SFG pull (`sync_runs.s8PulledAt`) is less than 18 hours old; else show "Balances are older than 18 hours – card not made" and stop.

## 2. Schema (Prisma)

```prisma
// existing (Guide v4.1) – unchanged
model CardIssue { id Int @id @default(autoincrement())  cardNo Int  d0 DateTime @db.Date  periodEnd DateTime @db.Date
  sfgPulledAt String  rulesVersion String  bottleneck String  review Boolean }
model MachineMen { machine String @id  menPerShift Int?  mustRunDaily Boolean }

// CardJob – existing table; NEW structured columns marked // v5 (the old text columns may stay, the cards do not read them)
model CardJob {
  id Int @id @default(autoincrement())  issueId Int  rowNo Int  day DateTime @db.Date
  machine String  prodOrder String  mc String?  lot String?  qty Float  unit String  sizeCore String
  feedStatus String            // ok | drum | halt   (v4.1)
  materials Json               // [{material, kg}]  (v4.1)
  timeUsed Float               // qty / rate        (v4.1)
  customer String              // v5: party short name  = C1PartyShort[ClubOrder.party] (v4.1 §3.1 "party")
  cable    String              // v5: cable text        = v4.1 §3.1 "cableText"
  jobSpec  String              // v5: job without the change suffix, e.g. "Strip 4×0.60", "XLPE", "Inner sheath (PVC)", "Conductor"
  change   Boolean             // v5: true when v4.1 step 8 adds " – strip change" (job differs from the previous armouring job)
  feeds    Json                // v5: [{item, source, fromMachine, firstDay, lastDay, stockQty, unit, drumCode, drumName, drumMetres}] – section 3.2
}

// v5 rule tables – seeded from kgp_cards_v5_rules.json (R2), replaced whole on each new version
model C5Section      { seq Int @id  section String @unique  groups String[]  cardNo Int  fileKey String }
model C5Machine      { seq Int @id  machine String @unique  grp String  section String  shift String  feedFromIfNoJobs String[] }
model C5MachineRate  { id Int @id @default(autoincrement())  machine String  seq Int  condition String  value String  unit String }
model C5Label        { key String @id  label String }   // feedSources, reasonCodes, actionLabels, pageLabels, loadStatus labels
model C5ActionOwner  { action String @id  who String }
```

## 3. How each table is filled

| Table.column | Filled from | Rule |
|---|---|---|
| `CardJob.*` (v4.1 columns) | planner, Guide v4.1 §4 | unchanged |
| `CardJob.customer` | R1 `partyShort`[S1 Orders C Party] | else first word of Party |
| `CardJob.cable` | S1 Orders D, E, F, H → v4.1 §3.1 cableText | e.g. "4C×95 Al strip XLPE", "ACSR Raccoon 80 sq mm", "3C×300 Al 33 kV HT core" |
| `CardJob.jobSpec` | planner job text | without " – strip change" |
| `CardJob.change` | planner step 8 | true when the armour differs from the previous armouring job |
| `CardJob.feeds` | planner FIFO (v4.1 §4.4) + S9 for drums | section 3.2 |
| `CardJob.materials` | SFG-2 `QTYUNIT` × qty | 0 kg lines left out |
| `MachineMen.menPerShift` | S4 Machines col F | blank → null |
| `C5*` tables | R2 file | whole file on each new version |

### 3.2 `CardJob.feeds` – one object per feed of a job (replaces the v4.1 feed sentence)

The planner already knows, for every job, which stock pieces it used (v4.1 §4.4 FIFO). Write them as objects instead of text:

| v4.1 situation | `item` | `source` | `fromMachine` | `firstDay` / `lastDay` | `stockQty` + `unit` |
|---|---|---|---|---|---|
| All pieces are opening stock | what (conductor, HT conductor, insulated core (full / half core), laid cable, inner-sheathed cable, armoured cable) | `STOCK` | – | – | opening qty used (2 dp) + unit |
| Some opening stock, rest made | what | `STOCK_MACHINE` | machine(s) joined ", " | first / last day of the made pieces | – |
| All made by the previous machine | what | `MACHINE` | machine(s) | first / last day | – |
| Conductor, HT conductor, ACSR on skip / MS | "Aluminium Wire Rod" (or "Alloy rod") | `RM_STORE` | – | – | – |
| …drawn on the WD machine | "Aluminium wire" | `MACHINE` | WD14 / WD17 (v4.1 step 1 / 2) | same day | – |
| ACSR steel | "STEEL WIRE" | `RM_STORE` | – | – | – |
| 19-wire, 7-wire core first (v4.1 step 1 core-first) | "7-wire core" | `MACHINE` | `coreFirstOn` (Skip 7) | `D-1` | – |
| Laser 298 conductor split (R1 `conductorSplit`) | "Conductor type" | `COND_TYPE_IS` / `COND_TYPE_NORMAL` | – | – | IS core km already made |
| ACSR drum line (feedStatus `drum`) | "FG drum" | `DRUM_YARD` | – | `Assemble D-1` | `drumCode` = S9 AR, `drumName` = S9 AS, `drumMetres` = S9 AO |
| Sioplas kV changeover (feedStatus `halt`) | "Voltage change" | `HALT` | – | "1 day" | – |
| Boiler 7 | "HT core" | `MACHINE` | Sioplas 4 | the Sioplas day (d − 1) | – |

**Printed as three cells:** Feed item = `item`; Feed source = label of `source` (R2 `feedSources`) as a tag; "From · date · stock" = non-empty of (`fromMachine`, day text, `stockQty unit`, `drumName · drumMetres m`) joined " · ". Day text = "d Mon" or "d Mon–d Mon". A job with several feeds prints one line per feed in each of the three cells (`<br>`).

### 3.3 Machine values used on several cards

| Value | Formula |
|---|---|
| `workingDays(m)` | order-wise machine: count of distinct `CardJob.day` with qty > 0 for m · WD machine (WD14, WD17): union of the working days of R1 `machines[].workDaysFrom` |
| `jobLines(m)` | count of `CardJob` rows of m with qty > 0 (halt rows are not counted) |
| `planned(m)` | Σ `CardJob.qty` of m, 1 dp, with its unit (core km / km); WD machines and machines with no job → "–" |
| `load(m)` | R2 `loadStatus` in order: m = `CardIssue.bottleneck` → Bottleneck; workingDays = 0 → No work; workingDays ≤ 3 (`cardFormat.lowLoadDays`) → Low; else Normal |
| `men(m)` | `MachineMen.menPerShift` (S4 col F); null → "to confirm" (orange); machine with no work and null → "–" |
| `shift(m)` | `C5Machine.shift` ("Day" / "Day + Night") |
| `feedFrom(m)` | distinct values over all feeds of m's jobs, in first-seen order: `fromMachine` for MACHINE / STOCK_MACHINE, else the source label (Stock, RM store, Drum yard); no jobs → `C5Machine.feedFromIfNoJobs`; empty → "–" |
| `bottleneck` | v4.1 §5.1 rule, unchanged: among `cardFormat.bottleneckCandidates` (R1) the machine with the largest Σ `CardJob.timeUsed` |

## 4. Check on the sent card (No. 3 data)

12 machines, 9 working; Skip 8 / Skip 10 carry the 11 ACSR drum lines (rule A2 rows, by day − 1); WD14 / WD17 show ✓ days only (no job table).

## 5. Building the card – block by block

### 5.0 Parts on every page (`section.page`)

| Element | Value | Source |
|---|---|---|
| `div.topline` left (screen only) | "{card name} · Production Card No. {cardNo}" | card name = this guide's card; `CardIssue.cardNo` |
| `div.topline` right (screen only) | "Page {x} of {y}" | x = position of the `section.page` in the file |
| `div.head h1` | page title (given per page below) | – |
| `div.head` chips | "Production Card No. {cardNo}" (white chip) + page label chip | label = R2 `pageLabels`; chip is orange (`chip act`) when it starts with "FOR ACTION", outline (`chip info`) when "FOR INFORMATION" |
| `div.head` class | none (blue band); `bn` (orange band) on the bottleneck machine page; `low` (white band, dashed blue border) on Low / No-work machine pages | `CardIssue.bottleneck`, load status (3.3) |
| `div.actbox[data-section=action]` | ACTION REQUIRED table: Item · Action · Who · By when | rows given per page below; when there are no rows print one row "– · None · – · –" |

**Period fields** (used in several field blocks): Period from = `CardIssue.d0` "d Mon yyyy"; Period to = `CardIssue.periodEnd` "d Mon yyyy"; Days = periodEnd − d0 + 1; Data as of = `CardIssue.sfgPulledAt` "dd-Mon-yy HH:mm".

### Machine action rows (rule A, used on machine pages and section overview)

Built for one machine m, in this order, duplicates removed:

| # | When | Item | Action (R2 `actionLabels`) | Who (R2 `actionOwners`) | By when |
|---|---|---|---|---|---|
| A1 | m has jobs with `change = true` – one row per distinct `jobSpec` | "{m} · Change to {jobSpec} · {n} day(s)" | Setup change | Shift supervisor | the days of those jobs, "d Mon" joined ", " |
| A2 | each job with a feed `source = DRUM_YARD` | "{day Ddd d Mon} · {prodOrder} · {drumName} · {drumMetres} m" | Assemble FG drum | Drum assembly | day − 1, "d Mon" |
| A3 | each job with feedStatus `halt` | "{day} · {prodOrder}" | Voltage change halt | Shift supervisor | the day |
| A4 | `men(m)` = "to confirm" | "{m} · Men per shift" | Fill value | MD | "{d0 d Mon} 08:00" |
| A5 | `load(m)` = Low or No work | "{m} · Labour on non-working days" | Utilize for other purposes | Mukesh | "{d0 d Mon} 08:00" |

### 5.1 Page 1 – "Drawing & Conductor – overview"

Label = `pageLabels.Section`.

**`div.kv[data-section=fields]`:** Period from · Period to · Days · Data as of · Machines (count of `C5Machine` with section = Drawing & Conductor) · Working (count of those with workingDays > 0).

**`div.actbox[data-section=action]`:** rule A rows of every machine of the section, in machine order. If more than `cardFormat.sectionOverviewMaxActions` (12) rows: print the first 12, then one row "+ {k} more · See machine pages · – · –".

**`table[data-section=section-machines]`** – one row per machine of the section:

| Column | Value |
|---|---|
| Machine | name (bold) |
| Group | `C5Machine.grp` |
| Working days | `workingDays(m)` (right) |
| Planned | Σ qty, 1 dp, or "–" (right) |
| Unit | unit |
| Load | `load(m)` as tag: Bottleneck filled orange, Low / No work orange outline, Normal blue outline |
| Men per shift | `men(m)` (right) |
| Job lines | `jobLines(m)` (right) |

**`table.strip[data-section=machine-date]`** "Machine × date": first column Machine, then one column per day d0…periodEnd (head: day number + first letter of weekday). Cell: working day → Σ qty that day 1 dp ("✓" for WD) on blue (orange for the bottleneck machine); other day → "–" grey text.

### 5.M Machine page – one `section.page` per machine of this section, in `C5Machine.seq` order (all machines, also with no work)

Page title = machine name. Label = `pageLabels.Section`. Head chip after the title: Bottleneck → orange chip "BOTTLENECK MACHINE"; Low → outline chip "LOW LOAD"; No work → outline chip "NO WORK".

**`div.kv[data-section=machine-fields]`** – 12 cells, 6 per row (label | value):

| Label | Value | Orange when |
|---|---|---|
| Section | `C5Machine.section` | – |
| Group | `C5Machine.grp` | – |
| Shift | `shift(m)` | – |
| Men per shift | `men(m)` | "to confirm" |
| Working days | "{workingDays} of {Days}" | – |
| Planned | `planned(m)` + unit | – |
| Load | `load(m)` label | not Normal |
| Job lines | `jobLines(m)` | – |
| Feed from | `feedFrom(m)` joined " · " | – |
| Period from / Period to / Days | period fields | – |

**`div.actbox[data-section=action]`:** rule A rows for m (A1–A5).

**`table.cal[data-section=calendar]`** "Work days" (left, 330 px):
- Columns Mon … Sun. Weeks from the Monday of d0's week to the Sunday on or after periodEnd.
- Cell outside d0…periodEnd → class `x` (grey, no value).
- Working day (m has a job with qty > 0, or WD union day) → class `w` (blue, white text); value = Σ qty that day, 1 dp; WD machines show "✓".
- Other day in the period → class `o` (white); value "–".
- Day label: day number; add " Mon" on the first cell and on the 1st of a month.
- Change marker: orange "C" box in the cell when that day has a job whose `jobSpec` differs from the previous job of m, or `change = true`.
- Legend under the calendar (fixed): Working day · qty / Off day / Outside card / C = change day / ✓ = runs.

**`table[data-section=machine-rate]`** "Machine rate (master)" (right): one row per `C5MachineRate` of m in `seq`: Condition | Rate (`value`) | Unit.

**`table[data-section=machine-jobs]`** "Jobs, day by day" – only when m has CardJob rows. `table-layout:fixed`, `<colgroup>` widths in %:

| Column | % | Value | Format |
|---|---|---|---|
| Date | 6 | `day` "Ddd d Mon" | bold, first row of the day only |
| Production order · MC | 9 | `prodOrder`; below in `div.sm` = `mc` | – |
| Customer | 6 | `customer` | – |
| Cable | 9 | `cable` | – |
| Job | 8 | `jobSpec`; when `change` add orange outline tag "Change" | – |
| Core | 7 | `sizeCore` | **column left out** when every row of m has no size/core (armouring, laying, sheath) |
| Lot | 5 | `lot` | no wrap |
| Qty | 5 | `qty` 2 dp (halt row "–") | right |
| Unit | 4 | `unit` | – |
| Material (kg) | 15 | one line per `materials[]`: "{material} **{kg, 0 dp, thousands ,}**"; none → "–" | – |
| Feed item | 8 | `feeds[].item`, one per line | – |
| Feed source | 6 | tag per feed: STOCK = filled blue; DRUM_YARD, HALT = filled orange; others = blue outline | – |
| From · date · stock | 9 | see 3.2 | – |
| Done | 3 | empty tick box (13 px square, blue border) | – |

Rows: one `<tbody class=blk>` per day (rows in `rowNo` order); every second day block gets class `alt` (blue tint background). The first row of a block has a 2 px blue top border.

**`table.rm[data-section=machine-rm]`** "Raw material to issue to this machine (kg)" – only when m has materials: columns = Date + each material of m in first-seen order; one row per day with any material (kg 0 dp, blank when none); last row "Total" (Σ per column).

## 6. Page, print and colour rules (in the template CSS – do not remove)

| Rule | How |
|---|---|
| A4 landscape | `@page{size:A4 landscape;margin:15mm 10mm 12mm 10mm}` |
| Page number once, at the top | `@page @top-left` = "{card name} · Production Card No. {cardNo} · Page " counter(page) " of " counter(pages). The screen top line `div.topline` is hidden in print. Nothing at the bottom. |
| New page | every `section.page` starts a new printed page (`break-before:page`); each machine is its own `section.page`; two machines never share a page |
| No split | `tr{break-inside:avoid}`; each date block is its own `<tbody>` |
| Table runs on | `thead{display:table-header-group}` repeats both header rows; row `tr.cont` "{table name} (continued)" is printed |
| Watermark | `div.wm` "FOR REVIEW PURPOSE ONLY" in every `section.page` while `CardIssue.review = true`; left out on the issued card |
| Colours | only R2 `colours`; orange only where this guide says |
| Font | Roboto, embedded in the template (`@font-face`) |
| Labour wording | never "free" or "idle" |
