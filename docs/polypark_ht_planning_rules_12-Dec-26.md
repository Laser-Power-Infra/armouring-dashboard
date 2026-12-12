# Poly Park (Dhulagarh) – HT Club & Run and Production Planning Rules
Version: 12-Dec-26 (replaces the block of 12-Dec-26 morning). Rules are from the MD (Deepak Goel) only.
Section letters are new in this version; see section L for what changed and the answers to the 5 developer questions.

## A. Scope and sources
A1. Plant: Poly Park (Dhulagarh). Orders = P1 series (P126Y-…). L4 series MCs are never taken.
A2. Balances and BOM: SFG dashboard (laser-sfg.duckdns.org), ERP data only. Never Grid.
A3. Done per stage = net order qty when "SFG_REQUIRED_AG_BAL TO PRD FG" <= 0, else getLineProdDone.
A4. Finished quantity complete and under 1% left over = no balance production.
A5. Lots: Club & Run working sheet "Poly Park Production Lots – Club & Run Together (Draft, KGP rules)",
    https://docs.google.com/spreadsheets/d/1Du_d_E0g6Pp0CJTzBaiqSjXaT2nj6PC2h54Almv4Qls
    tabs "Lots (Armour-wise)" and "Lot Orders (Armour-wise)", PL-01 … PL-11. Read only; never write to it.
    Only the MD approves lots (column K). Claude / the app never ticks it.
A6. Stages for HT: CONDUCTOR, (CONDUCTING TAPE), INSULATION, TAPING, LAYING (3 core only), INNER, ARMOURING, FINISH (= outer sheath).
A7. Wire count of a conductor: from IS 8130 (up to 150 sq mm = 19, 185 to 300 = 37, 400 and above = 61).

## B. Club & Run (Poly Park deviations from Kharagpur; all other Kharagpur rules apply)
B1. Lots are made on armour size and armouring machine only. kV, XLPE/PVC, LT/HT make no difference. Strip and wire never in one lot.
B2. Lot size: wire armour 20 km, strip armour 30 km; 10–20% over or under allowed without splitting (wire up to ~24 km, strip up to ~36 km).
B3. Armouring No-1: every strip, wire up to 2.5 mm, up to 48 strips/wires. Armouring No-4: up to 84, wire up to 4 mm.
B4. Aluminium armour by count: 18 or less → Armouring No-6 (first) or Multistrand 6; 19 to 48 → Armouring No-1; above 48 → Armouring No-4.
B5. Strip/wire count per item: "Strip-Wire Count" tab (row added only for a new item).
B6. Aluminium armour (wire or strip): count and size come from the IS standard (MD, 12-Dec-26):
    a. Which IS and which Part: by backward mapping from the FG item name (insulation and kV in the name, e.g. "XLPE … 33 KV" → IS 7098 Part 2).
    b. Diameter under armour: calculated from the item's IS specification (construction as per that IS).
    c. Armour wire / strip size and number of wires / strips: from that IS for that diameter under armour.
B7. Armour type from the BOM of the ARMOURING stage: "Aluminium Wire Rod" = aluminium wire armour (no wire size in BOM); "ALUMINIUM STRIP" / "Aluminium STRIP (OLD)" = aluminium strip armour; steel wire / steel strip with size as written.
B8. Party Laser Power & Infra: show the project with the party. Project name comes from the CONSIGNEE (MD, 12-Dec-26). SFG has no consignee field: ERP field TO CONFIRM (see K1).
B9. Large order 1037 (Laser, UHBVN RDSS Haryana, 72 km): split into lots of about 25 km.
B10. Production cards are for the whole series, conductor to outer sheath, lots running serially in lot order. No armouring-only card.

## C. Conductor – machine choice (first choice first)
C1. 61 strands → MST-1 only.
C2. 37 strands → MST-2, MST-7, MST-1, MST-6.
C3. ACSR / AAAC above 19 and up to 37 wires → MST-2, MST-7.
C4. 300 sq mm → MST-2 first, then MST-1.
C5. 19-strand cable conductor, and 19-strand CG / AAC → Skip (12+7)-3, then Skip (12+7)-4.
C6. 19-strand with taping over the conductor (from BOM), and 19-strand alloy AAAC → MST-2, then MST-7.
C7. Covered conductor → MST-7 only.
C8. 7-strand cable conductor up to 50 sq mm → Skip 2, 6, 7, 1. Above 50 sq mm → Skip 12, 6, 1.
C9. 7-strand AAAC and ACSR (not Dog) → Skip 1, 6, 7, 2.
C10. 7-strand compact EC / CG → Skip 6, 7, 2. Compact alloy → Skip 1, 6.
C11. Dog (ACSR / AAAC) → Skip 1, then Skip 12. Skip 12 is a separate 12-bobbin skip (not Skip (12+7)).
C12. Taping over the conductor is done on the conductor machine itself (MD, 12-Dec-26). The SFG "CONDUCTING TAPE" stage is taken as done with the conductor, same machine, no separate time, never on a taping machine.

## D. Conductor – rates, km per day
D1. Skip 1: ACSR Dog 40, AAAC Dog 40, 7-str ACSR/AAAC 60, compact alloy 50, cable >50 sq mm 40, cable ≤50 sq mm 65.
D2. Skip 2: cable ≤50 70, compact EC/CG 70, 7-str ACSR/AAAC 70.
D3. Skip 6: compact EC/CG 65, compact alloy 50, cable ≤50 70, cable >50 40, ACSR/AAAC 40.
D4. Skip 7: compact EC/CG 70, cable ≤50 65, ACSR/AAAC 65.
D5. Skip 12: cable >50 60, ACSR Dog 65, AAAC Dog 40.
D6. Skip (12+7)-3 and -4: 19-strand cable 65, 19-strand CG/AAC 65.
D7. MST-2: 19-str taped 10, 19-str AAAC 40, 37-str 15, ACSR/AAAC 19–37 wires 15, HT cable up to 300 sq mm 15.
D8. MST-7: covered 15, 19-str taped 10, 19-str AAAC 15, 37-str 15, ACSR 15, AAAC 12.
D9. MST-1: 61-str 16, HT cable 37–61 strands 12, 37-str (third choice) 15, other ≥300 sq mm 15.
D10. MST-6: 37-str 15.
D11. When two rates fit (MD, 12-Dec-26):
     - MST-2, 19-strand HT conductor with tape over it → 10 (not 15).
     - MST-1, 37-strand HT conductor → 12 (not 15).
     - MST-1, 61-strand HT conductor → 12 (not 16).

## E. HT insulation
E1. Poly Park lines: CCV Line, Sioplass-01, Sioplass Line 2 (covered conductor only).
E2. Core made at Kharagpur (MD, 12-Dec-26): if the HOD up to core (conductor / insulation) in SFG is Mukesh Sharma or Kamalesh Sharma, the Poly Park plan does NOT plan that order's conductor or insulation. Its plan starts at copper taping; core is taken as coming from Kharagpur.
E3. Machine rule (first, second):
    33 kV 240–400 sq mm → CCV Line, Sioplas 4 (KGP)
    33 kV below 240 or above 400 → Sioplas 4 (KGP)
    11 kV above 400 → Sioplas 4 (KGP)
    11 kV 400 → Sioplas 4 (KGP), CCV Line
    11 kV below 400 → Sioplass-01, Sioplas 3 (KGP)
    Covered conductor → Sioplass Line 2, Sioplas 3 (KGP)
E4. Rates, core km per day: CCV 33 kV 6; CCV 11 kV 400 sq mm 8; Sioplass-01 above 185 sq mm 12, 185 and below 15; Sioplass Line 2 covered 20;
    Sioplas 4 (KGP) 33 kV 6, 11 kV 10 (1-day halt per 33↔11 kV change); Sioplas 3 (KGP) covered 25, 11 kV below 400 12.
E5. Long-run rule for CCV Line, Sioplass-01, Sioplass Line 2 (MD, 12-Dec-26). NOT for Sioplas 3 / 4 at Kharagpur (Kharagpur rules there).
    a. Running kV takes a long run: no back and forth between 33 and 11 kV.
    b. Run group = kV + full conductor name in BOM (size, IS / GENERAL) + taping over conductor yes/no.
       IS / General from the conductor name: "GENERAL" = normal, "IS" = IS.
    c. A loaded run group runs in full; all ready core of that group is finished before anything else. An order is not split into two runs when its conductor is ready.
    d. No run is broken for another job; a job that cannot be fitted waits.
    e. Every change on the line (size, IS↔General, taping↔no taping) = 10 to 12 hours (planned as 0.5 day). No fixed order among them.
    f. Next run group after a run = the one armouring needs first.
    g. Line never stands idle waiting for conductor still to come: load another ready group; it also takes a full run.

## F. HT taping (revised by MD, 12-Dec-26; replaces 11-Dec rules)
F1. Machines: Taping No-1, No-2, No-3. Variety read from the BOM.
F2. Taping No-1 can put three tapes together in one pass. Two tapes together run only on No-1 and No-3. No-2 takes single-tape work only.
F3. Rule (first, second, third; km per day):
    Three tapes (copper + water swellable + polyester), one pass → No-1 only; 6
    Copper + water swellable → No-1, No-3; 6
    Copper + semiconductive → No-1, No-3; 12
    11 kV plain copper → No-2, No-3, No-1; 12
    33 kV plain copper → No-2, No-1, No-3; 12
    Semiconducting tape only, no copper → No-2, No-3, No-1; 12
F4. Taping No-3: for 33 kV only up to 185 sq mm, for every item. 11 kV: no size limit.
F5. Rates are the same on all three machines.
F6. Withdrawn: two-process "double taping"; two-tape items on No-2; conductor taping on any taping machine; "No-1 first for every item".

## G. HT laying
G1. Machines: Drum Twister No-3 (DT-3), Drum Twister No-4 (DT-4).
G2. 11 kV 3 core up to 300 sq mm → DT-3, DT-4 when free. 11 kV above 300 → DT-4.
    33 kV 185 sq mm and below → DT-3. 33 kV above 185 → DT-4 only.
G3. PP filler (MD, 12-Dec-26): facility on both DT-3 and DT-4. PP filler items follow G2 and G4 like all other items. ("PP filler → DT-4 only" is withdrawn.)
G4. Rates km/day: DT-3 11 kV ≤300 8, DT-3 33 kV ≤185 8; DT-4 11 kV >300 6, DT-4 33 kV >185 4, DT-4 11 kV ≤300 7.

## H. Inner and outer sheath
H1. Extruder 6 = Extruder 59; use only "Extruder 59".
H2. An extruder doing inner sheath on a day does no outer sheath that day.
H3. Inner sheath: up to 185 sq mm → Extruder 60 (6); above 185 → Extruder 59 (6); pressure inner sheath → Extruder 59 only (4).
H4. Outer sheath: up to 185 sq mm → Extruder 60 (4), then Extruder 59 (4); above 185 strip armoured → Extruder 36 (9);
    GI wire armoured, any size → Extruder 36 (4).
H5. "STEEL WIRE" armour in the BOM = GI wire armour (MD, 12-Dec-26).

## I. Armouring
I1. Plan at rule rate: wire 5 km/day, strip 7 km/day.
I2. Size campaign: armour size is not changed while cable of that size is ready or coming; this has priority over lot order.

## J. Planning engine
J1. Day-by-day plan; each machine 1 day of capacity; first choice first, next choice only when the first is full.
J2. Feed: a stage can use only what the previous stage has done up to the day before (plus stock).
J3. Units: core km up to taping; cable km from laying. Convert by net qty ratio of the order.
J4. Kharagpur core: taken as available (arrival dates not given yet).
J5. Show on the card: lot, production order, party (+ project for Laser), cable, stage/item, plan km, rate, feed source.

## K. To confirm with the MD (do not build final logic on these yet)
K1. B8: ERP field that holds the consignee (SFG has only PARTYREFNO, e.g. "N926Y-00014 (KESCO - RDSS - KANPUR)").
K2. E2/E3: is the plant of the core decided only by the HOD in SFG (so the Poly Park plan never puts a job on Sioplas 3 / 4 KGP by itself)?
K3. E5e: change time on Sioplass-01 and Sioplass Line 2 (CCV given as 10–12 hours).
K4. E5f: "armouring needs first" – currently taken as lot order of the sheet.
K5. H3: how to recognise pressure inner sheath (not in BOM).
K6. Kharagpur core arrival dates at Poly Park.
K7. LT / AB cable rules (insulation Extruder 24, 40, 23; PVC 3, 48, 58; AB laying SKIP 1600, DT-7) – parked by the MD.

## L. Changes in this version (12-Dec-26)
L1. Developer Q1 – MST-2, 19-strand HT conductor with tape: 10 km/day (D11).
L2. Developer Q2 – 33 kV core with water swellable tape: 6 km/day; old "DOUBLE" no longer exists, three-tape item = 6 km/day on No-1 only (F3).
L3. Developer Q3 – MST-1, 37-strand HT conductor: 12 km/day (D11).
L4. Developer Q4 – "STEEL WIRE" in BOM = GI wire (H5).
L5. Developer Q5 – project name for Laser rows: from the consignee (B8); field to confirm (K1).
L6. Taping rules revised (F).
L7. Conductor taping on conductor machine; CONDUCTING TAPE stage not on taping machines (C12).
L8. PP filler on DT-3 and DT-4 (G3).
L9. Long-run rule for CCV / Sioplass-01 / Sioplass Line 2 and Kharagpur-HOD core rule (E2, E5).
L11. MST-1, 61-strand HT conductor: 12 km/day (D11).
L10. Aluminium armour count and size from IS standard: IS/Part from item name, diameter under armour from the item's IS specification (B6).
