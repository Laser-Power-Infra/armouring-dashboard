# KGP Production Card – Card 2 of 8: All machines at a glance – Developer Guide v1

**Date:** 26-Nov-2026 · **Owner:** Deepak Goel (MD) · **For:** Asmita Mallick (backend team)

**What this card is:** part 2 of the 8 cards that together make one issue of the KGP Production Card ("Production Card No. n"). All 8 cards of one issue carry the same number.

**Files sent with this guide:**

| File | What it is |
|---|---|
| `2_All_Machines_at_a_Glance.html` | **Template.** Keep its `<style>` block and HTML structure. Fill only the blocks marked `data-section` (section 5 of this guide). |
| `2_KGP_All_Machines_at_a_Glance_Card_No3_27Nov-16Dec.pdf` | **One generated card** (Production Card No. 3, data of 26-Nov-26 15:23). Your card on the same data must match it. |
| `kgp_cards_v5_rules.json` | **New rule values** used by the 8 cards (sections, machine rates, codes, labels, owners, colours). Seed it into your database. |

**Page label of this card:** FOR INFORMATION ONLY – shift supervisors · action: Mukesh, MD (page 1) · FOR INFORMATION ONLY – shift supervisors (page 2) · **Pages in the template:** 2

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

## 4. Card-level counts

| Name | Formula |
|---|---|
| Machines | count of C5Machine |
| Working | count with workingDays > 0 |

**Check on the sent card:** 22 machines, 18 working; bottleneck Armouring 5; men "to confirm" on WD14, Skip 7, Buncher 4, Extruder 35; Low: Skip 7, Buncher 4; No work: Skip (12+7)-1, Skip 11, MS-18, Sioplas 3.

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

### 5.1 Page 1 – title "All machines at a glance", label `pageLabels['All machines at a glance']`

**`div.kv[data-section=fields]`:** Period from · Period to · Days · Data as of · Machines · Working.

**`div.actbox[data-section=action]`:** rule A4 rows for every machine with men "to confirm", then rule A5 rows for every Low / No-work machine (Item "{m} · Men per shift" / "{m} · {load}"; Action Fill value / Utilize labour for other purposes; Who MD / Mukesh; By "{d0 d Mon} 08:00").

**`table[data-section=glance]`** – one row per C5Machine in seq:

| Column | Value | Format |
|---|---|---|
| Machine | name | bold |
| Section | `C5Machine.section` | – |
| Shift | `shift(m)` | – |
| Working days | `workingDays(m)` | right |
| Card days | Days | right |
| Planned | Σ qty 1 dp or "–" | right |
| Unit | unit | – |
| Load | `load(m)` tag: Bottleneck filled orange · Low / No work orange outline · Normal blue outline | – |
| Men per shift | `men(m)` | right; orange when "to confirm" |
| Labour on off days | "Other purposes" when Low / No work, else "–" | – |

### 5.2 Page 2 – title "Machine × date", label `pageLabels['All machines at a glance p2']`

**`div.kv[data-section=fields]`:** Period from · Period to · Days · Data as of · Bottleneck (`CardIssue.bottleneck`, orange) · Cell = "qty per day".

**`div.actbox`:** no rows → "– · None · – · –".

**`table.strip[data-section=machine-date]`:** first column Machine (bold, all 22 in seq), then one column per day d0…periodEnd; head = day number + first letter of weekday. Cell = Σ CardJob.qty of that machine and day, 1 dp, blue background white text; WD machines "✓"; bottleneck machine cells orange; no work that day "–" in grey text. Legend under the table (fixed): Working day · qty / Bottleneck machine / – = off day / ✓ = runs.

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
