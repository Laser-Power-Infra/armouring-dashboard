# KGP Proposed Machine Roster – Rules and Build Logic (v1, 29-Nov-2026)

Approved by MD (Deepak Goel) in chat on 29-Nov-2026 for development. Reference output: Google Sheet **"KGP Proposed Roster – Rev 1 (1–16 Dec 2026)"**, ID `18I1GAPGWqDhcrdGvdXNjuwm4VMMNAmjJ7_LQOu-yQYk`, in Drive folder *Production Card No. 2 › Part 9 – Labour*.

Build your roster sheet / dashboard to give the same result from the same inputs. Do not add rules of your own; anything not covered here is "to confirm" with the MD.

---

## 1. Inputs (sources)

| # | Input | Where | Used for |
|---|---|---|---|
| 1 | Men needed per machine, per shift, per date | Google Sheet `1IDjb8V2XwpSXKiLB2qy9__oyUJ6-j2wzUUyz9T781Y8`, tab **Labour by date** (cols: Machine, Section, Men per shift, Shifts, then one column per date) | Requirement. Night men = "Men per shift" when the date cell is filled and Shifts = "Day + Night"; Day men = date value − night men. Shifts = "Day" → all men in day shift. Blank date cell = machine not running. |
| 2 | ERP labour allocation history (30-Aug onward) | ERP queries `EMP_ALLOCATION` + `EMP_ALLOCATION_HIST` (SFG dashboard, global `ATT_ALLOC`, key `ENTITY|EMP_CODE|DATE` → COST_CODE, COST_NAME, ATTEND_CHAR, SHIFT_CODE, ERP_IN, ERP_OUT) | Who is a machine man, home machine, skills, attendance |
| 3 | Employee master | ERP `EMP_MASTER` (dashboard `KHG_EMP`) | Name, code, designation (OPERATOR / HELPER / LABOR), dept. Filter: plant = KHARAGPUR, entity ≠ GM (GMD staff excluded) |
| 4 | Block list (factory entry blocked) | MD's mails to Sujoy Chowdhury (27-Oct, 1-Nov, 8/11-Nov, 16-Nov); to be kept as a table | Excluded from the roster completely (rule 15-Nov) |
| 5 | No-weekly-off list (25 men, 7-Nov) | MD's list: name, section, usual off day | Shift-change rule (see §4) |

ATTEND_CHAR meaning: P = present, X = punched in only (present), A = absent, R = weekly off, H = holiday.

---

## 2. Who is in the roster – "production payroll"

- A man is in the roster if he has **at least one allocation to a machine cost centre** in ERP history **and is not on the block list**. (Result on 29-Nov: 142 men; 137 mostly on machines, 5 sometimes.)
- Machine cost centres (by COST_NAME): Wire Drawing 14/17/18, Skip (12+7)-1, Skip (12-7) = Skip (12+7)-2, Skip 8/10/11, Skip (1+6)-7, Multi Strand 11/14/18, Extruder 22/35/51/52, Sioplas Line 3/4, Boiler 6/7, Laying 5/7, Armouring 5, Rewinding 22/23, Bobbin Rewinding 9/10/11, GI Opening 7/12/13/14/15, Tie Rod Threading, Autoclave, Buncher 4, Belling, Cable Scrap MC.
- Not machines: hydra, forklift, platform truck, toto, maintenance, dispatch, loading/unloading, drum shifting/painting, canteen, QC, housekeeping, store, civil, floor management.

## 3. Home machine and skills

- **Home machine** = the machine (from the running machines in the period) on which the man has the most allocation days. If none of his machines run in the period → "Relief".
- **Skills** = every machine in his allocation history.
- **Operator** = ERP designation OPERATOR.
- **Lead (helper)** = a helper/labour with **30 or more allocation days** on that machine (may lead the machine only when no operator who has run it is available).

## 4. Shift and weekly-off rules

1. One weekly off in 7 days. Off days are spread over the week so about the same number are off each day (ERP shows Sunday for everyone, so days are proposed; plant to replace with agreed days).
2. **After the weekly off the man returns in the other shift** (Day → Night, Night → Day).
3. **Night → Day on the next day is never allowed** (must have an off in between). Day → Night next day is allowed. No 24-hour continuous duty.
4. **No-weekly-off list:** on his day, if on Day → he works Night that day (no off). If on Night → he gets the off and returns on Day (≈ 2 offs a month).
5. **Day-only machines:** WD14, WD17, WD-18, Tie-rod – always Day shift, no shift change.
6. Day and night men kept almost equal: within each home-machine group operators and helpers are split D/N; across off-day groups D/N alternate so the daily flips balance (result ≈ 65 day / 58 night incl. day-only machines).

## 5. Daily allocation (per date, per shift)

Machine priority order: Armouring 5, Laying 5, Ext 52, Ext 22, Ext 51, Sioplas 4, Boiler 7, MS-11, MS-14, Skip 8, Skip 10, Skip (12+7)-2, Ext 35, Laying 7, WD14, WD17, GI Opening, Rewinding 22/23, Bobbin Rewinding 9/10, WD-18, Skip (12+7)-1, Skip (1+6)-7, Tie-rod.

1. Men on duty in that shift go first to their **home machine** (operators first) up to the men needed.
2. **Operator check:** every running machine-shift needs one operator who has run that machine. If none, take a free operator with that machine in his history (most days first); if the shift is already full, swap out one helper.
3. If still no operator: put a free **lead helper** (30+ days on that machine).
4. Fill the remaining gaps with free men who have that machine in their history (most days first).
5. Then with any free helper/labour.
6. Anyone left on duty = **Relief** ("the labour can be utilized for some other purposes" – never write "free" or "idle").
7. Flag: machine-shift with no operator and no lead = **NO OPERATOR**.

GI Opening requirement (support process): 4 men on any day Armouring runs (Day 2, Night 2) + 2 more (day) when a skip machine runs an ACSR product. Rewinding 22+23: 5 men (Day 3, Night 2). These support lines are kept from ERP history and are under review (orange in the labour sheet).

## 6. Attendance marking

- Attendance % (1–28 Nov) = present days ÷ (present + absent days). Weekly off and holidays not counted.
- **Below 50 % → name shown purple** wherever it appears.

## 7. Output sheet – tabs

| Tab | Content |
|---|---|
| Read me | Title, status PROPOSAL, For:, ACTION REQUIRED, rules |
| Proposed roster | One row per man: Sr, Emp code, Name, Designation, Home machine, Weekly off, Duty days, OFF days, one column per date (`D · Ext 52`, `N · Sioplas 4`, `OFF`, `D · Relief`, `(lead)`), Attendance % (col Y) |
| **Machine-wise tiles** (approval tab) | One block per machine; tiles like a calendar, 7 dates per row; each tile = date row + Day 1..n + "Day + add" + Night 1..n + "Night + add". Each name has 3 cells: **Name · ✓ checkbox (accept) · Replace with (dropdown of all 142 names, strict)**. ✓ in the date row = whole tile OK |
| Machine-wise approval (locked) | Old row-wise approval list – locked, MD only |
| Machine cover | Per machine and shift, per date: "rostered / required", NO OP / lead flags |
| Daily summary | Required day/night/total, on duty day/night, weekly off, Relief, NO OP count, men needed at 27 % absence |
| Open points | Items for MD/Debika to decide |
| Lists (hidden) | Name, designation, home machine, attendance % – source of the dropdown |

**Colours (with contrast):** regular crew = white/black · from other machine = light orange F8CBAD with dark brown 7A2E0E bold · NO OPERATOR = red C00000 with white bold · attendance < 50 % = light purple E4C1F9 with dark purple 4A1D6E bold · machine not running = grey D9D9D9 with dark grey 404040 · Day rows light yellow FFF4CC · Night rows light blue DCE6F2 · headers blue 1C3A6B with white. Colour key shown as coloured boxes at the top of the tab.

**Locks / validation:** all tabs locked to MD except, in the tiles tab, the ✓ and "Replace with" cells; ✓ = checkbox; Replace with = strict dropdown (list only); grey (not running) tiles have no checkbox/dropdown.

## 8. Checks before issue

- 0 cases of Night → Day next day.
- Every running machine-shift has an operator or lead, else NO OPERATOR shown.
- Required vs rostered shown per machine-shift.
- Blocked men absent from every tab.

## 9. Open points (as on 29-Nov)

1. Ext 51 has no operator in history; Ext 35 and Skip (1+6)-7 also short of operators in week 1.
2. From 9-Dec card load drops – Relief 65–85/day (Production Card No. 3 to add work).
3. Weekly-off days are proposed (ERP shows Sunday for all) – plant to give agreed days.
4. Shift on 30-Nov unknown – check 1-Dec Night → Day cases.
5. Preferred-helper teams (each operator with 2 preferred helpers) and the 27–28-duty-day operators not yet applied.
6. Buncher 4 is on the production card but not in the labour sheet.
