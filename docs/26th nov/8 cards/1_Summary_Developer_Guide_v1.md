# KGP Production Card – Card 1 of 8: Summary – Developer Guide v1

**Date:** 26-Nov-2026 · **Owner:** Deepak Goel (MD) · **For:** Asmita Mallick (backend team)

**What this card is:** part 1 of the 8 cards that together make one issue of the KGP Production Card ("Production Card No. n"). All 8 cards of one issue carry the same number.

**Files sent with this guide:**

| File | What it is |
|---|---|
| `1_Summary.html` | **Template.** Keep its `<style>` block and HTML structure. Fill only the blocks marked `data-section` (section 5 of this guide). |
| `1_KGP_Summary_Card_No3_27Nov-16Dec.pdf` | **One generated card** (Production Card No. 3, data of 26-Nov-26 15:23). Your card on the same data must match it. |
| `kgp_cards_v5_rules.json` | **New rule values** used by the 8 cards (sections, machine rates, codes, labels, owners, colours). Seed it into your database. |

**Page label of this card:** FOR INFORMATION ONLY – shift supervisors · action: Mukesh, MD · **Pages in the template:** 1 (prints on 3 A4 pages)

## 0. Ground rules for all 8 cards

1. **No AI.** Every value on the card comes from a table column, a count or sum over a table, or a fixed label in the template or the rules file. Nothing is written by a model.
2. **No sentences.** Cells hold only values, codes, numbers, dates and the fixed labels given in this guide. Text is built only by joining fields with " · ". Where Guide v4.1 builds a text sentence (feed, load, men, drum note), this guide replaces it with the separate fields listed in section 3.
3. **Two colours only:** primary blue `#1c3a6b` (tint `#e6ecf5`) and secondary orange `#c2410c` (tint `#fbe9df`). Neutrals: white, line `#9aa7bd`, muted text `#5b6577`, grey `#f4f6f9`. No green, yellow or any other colour, including in the calendar. Orange is used only for: action box, bottleneck, attention values, change / drum / halt tags.
4. **Planning is unchanged.** Which jobs go on which machine on which day is still made by the Card 1 planner exactly as in **Card 1 Developer Guide v4.1, sections 1–4** (sources, tables, order meta, day loop). This guide replaces only **v4.1 section 5** (how the card is drawn) for this card, and adds the structured columns listed in section 2.
5. **Missing value:** shows "to confirm" (orange). The code never fills a value in.
6. **Card number:** `CardIssue.cardNo` = last used + 1 (next backend issue = No. 4). File name: `{no}_KGP_{CardFileKey}_Card_No{cardNo}_{d0 ddMon}-{periodEnd ddMon}.pdf`.

**Build order:** sync sources (section 1) → fill tables (sections 2–3, plus planner of v4.1 section 4) → fill the template (section 5) → print PDF (section 6).
## 1. Sources – where every value comes from

| Ref | Source | Where exactly (columns / fields) | Refresh | Used on this card for |
|---|---|---|---|---|
| **P** | Output of the Card 1 planner (v4.1 §4), stored in `CardIssue`, `CardJob`, `CardNotPlanned`, `CardToConfirm` | One row per job per machine per day | Each issue | All job, quantity, material and feed values |
| **SFG-1** | SFG dashboard (laser-sfg.duckdns.org), main page "SFG Dashboard" | JS global `LINES_ALL` → your table `sfg_order_lines` (fields: Guide v4.1 §1.1) | Live, pulled just before the card | Balances that the planner turns into jobs |
| **S1** | Google Sheet "KGP Production Lots – Club & Run Together" `1fOY-x0tEh20S8jC2cHg2LkaF8N1bGAcHYGaKJNlF_30` | Tab **Lots**: A Run Order, B Lot No, I Approved by MD · Tab **Orders**: A Prod. Order, B MC No, C Party, D Cable, E Size, F Cores, H Insulation, R Lot No, S Run Order, U Supply from | Any time (MD) | Which orders are planned, lot, MC, party, cable |
| **S4** | Google Sheet "KHG Machines to Run Daily" `1EiRA3GUfM0aI7Mp1IpPDqnK41L3PBWN-nvje7AK3dWg` | Tab **Machines**, header row 6: A Machine, **F Men per shift (you fill)** | Rarely (MD) | Men per shift. Blank → null → "to confirm". No fallback to column G |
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

```prisma
// existing tables, NEW structured columns // v5 (replace the free-text columns on the card)
model CardNotPlanned { id Int @id @default(autoincrement())  issueId Int
  customer String   // v5: party short name of the order(s)
  orders   String   // v5: order numbers, same party + same reason grouped, joined ", " (+ " · " + item and qty when R2 gives stagesText)
  lot      String   // v5: ClubOrder.lotNo, "–" when none
  reasonCode String // v5: one code of R2 reasonCodes
}
model CardToConfirm  { id Int @id @default(autoincrement())  issueId Int  seq Int
  machine String  orderRef String  field String  valueUsed String  who String   // v5: from R2 toConfirm + autoToConfirm
}
model C5ReasonCode   { code String @id  label String }
model C5ToConfirm    { seq Int @id  machine String  orderRef String  field String  valueUsed String  who String }
model C5OrderReason  { prodOrder String @id  reasonCode String  stagesText String? }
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
| `CardNotPlanned.*` | planner v4.1 §4.1 + R2 `orderDecisionReasonCodes` | reasonCode: (a) `C1OrderDecision.plan=false` → code from `C5OrderReason`; (b) S1 Orders U Supply from not blank / not "Manufacture" → SUPPLY_FREE_STOCK; (d) completeStages "ALL" or partial → COMPLETE_MD; (e) Club & Run pending but SFG 0 → BALANCE_MISMATCH with crQty = S1 pending qty, sfgQty = 0; order with lot not approved → NOT_IN_APPROVED_LOT; order in SFG with no lot → NOT_IN_LOT. Group rows with the same customer + lot + reasonCode into one row |
| `CardToConfirm.*` | R2 `toConfirm` rows + R2 `autoToConfirm` rules | seq continues after the R2 rows; men-per-shift rule makes ONE row listing all machines with null men |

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

## 4. Card-level counts used on this card

| Name | Formula |
|---|---|
| N (job lines) | count of CardJob with qty > 0 |
| S (feed in stock / store) | count of CardJob with qty > 0 having any feed with source STOCK or RM_STORE, or a feed with fromMachine starting "WD" |
| Feed from previous machine | N − S |
| Same day | count of CardJob with qty > 0 whose MACHINE / STOCK_MACHINE feed has lastDay = CardJob.day (planner guarantees 0) |
| Feed missing | count of CardJob with qty > 0 and no feed (planner guarantees 0) |
| Machines working | count of C5Machine with workingDays > 0 |
| ACSR FG drum lines | count of CardJob with a DRUM_YARD feed; sub-label = distinct machines of those rows joined " · " |

**Check on the sent card (No. 3 data):** N 358 · S 100 · previous machine 258 · same day 0 · missing 0 · working 18 of 22 · drum lines 11 (Skip 8 · Skip 10) · not planned 9 · to confirm 8.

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

### 5.1 The page – title "Summary", label `pageLabels.Summary`

**`div.kv[data-section=fields]`:** Period from · Period to · Days · Data as of · Card = "Summary" · Cards in issue = 8.

**`div.tiles[data-section=tiles]`** – 12 tiles, 6 per row. Each tile = label (small caps) · value (large) · sub-label. Tile top border blue; orange (value orange too) where marked.

| # | Label | Value | Sub-label | Orange |
|---|---|---|---|---|
| 1 | Machines working | Machines working | "of {count C5Machine}" | – |
| 2 | Job lines | N | "checked" | – |
| 3 | Feed in stock / store | S | "lines" | – |
| 4 | Feed from previous machine | N − S | "lines · ≥ 1 day ahead" | – |
| 5 | Same day | Same day | "lines" | value > 0 |
| 6 | Feed missing | Feed missing | "lines" | value > 0 |
| 7 | Bottleneck | `CardIssue.bottleneck` | "decides finish date" | always |
| 8 | ACSR FG drum lines | drum lines | distinct machines | always |
| 9 | Not planned | count of CardNotPlanned rows | "order groups" | always |
| 10 | To confirm | count of CardToConfirm rows | "items" | always |
| 11 | Sections | count of C5Section | "section cards" | – |
| 12 | Machines | count of C5Machine | "on card" | – |

**`div.actbox[data-section=action]`:** one row per CardToConfirm in seq: Item = "{machine} · {orderRef} · {field}" · Action = "Confirm" · Who = `who` · By when = "{d0 d Mon} 08:00".

**`table[data-section=sections]`** "Sections": one row per C5Section in seq: Section (bold) | Machines (count) | Working (count with workingDays > 0) | Job lines (Σ jobLines) | Working machines (names joined ", "; the bottleneck name in orange).

**`table[data-section=not-planned]`** "Not planned on this card": one row per CardNotPlanned: Customer | Orders | Lot | Reason code (label of `reasonCode` from `C5ReasonCode`, as an orange outline tag; BALANCE_MISMATCH fills {crQty} and {sfgQty}).

**`table[data-section=to-confirm]`** "To confirm – values used on this card": No. (seq) | Machine | Order / size (`orderRef`) | Field | Value used | Who.

**`table[data-section=sources]`** "Sources" – fixed 4 rows, Read at = time of that source's last sync (`sync_runs`): SFG dashboard · Order balances | Club & Run sheet · Approved lots · run order | KHG Machines to Run Daily · Men per shift | ERP BOM (SFG dashboard) · Material kg per km.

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
