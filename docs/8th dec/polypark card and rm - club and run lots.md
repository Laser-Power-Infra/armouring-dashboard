# Poly Park Card & RM – Club & Run Lots: Rules

Source: chat "Polypark Card & RM – Club & Run Lots" and the saved Poly Park notes (last updated 8-Dec-2026).

## 1. Basis and sheets
- Poly Park cards and RM are built the same way as the Kharagpur (KGP) cards and RM.
- Working copy: "Poly Park Production Lots – Club & Run Together (Draft, KGP rules)". This is the sheet to refer to for Poly Park.
- Jayanta's sheet and Deepak's own earlier sheet are the two source sheets. The working copy is built from Jayanta's sheet and developed on the KGP Club & Run rules.
- Planning basis is the armouring machine (8-Dec-2026). Lots follow armouring machine logic, and plan suggestions are given machine-wise.

## 2. What may be taken from Jayanta's sheet
Allowed:
- Which material runs on which machine (Machine Routing tab, e.g. Armouring No-1 vs No-4).

Not allowed:
- Lot numbers and which orders are clubbed in a lot. Making the lots is Claude's job.
- Armour (strip / wire) size per order. Armour size comes from the ERP BOM.
- Stage-wise balances per order (conductor, insulation, laying, inner, armouring, finish).
- Lot size limits. Deepak gives these item by item.
- Jayanta's lot rule (same kV, cores, sq mm, armour size, copper tape size).

## 3. Stock and source of balances
- Stock figures (inner sheath, laid-up HT cable) are read from the SFG dashboard, not from sheet balances.
- Armour size is read from the ERP BOM.

## 4. Lot clubbing checks (confirmed one by one)
1. One armour size per lot. Wire lots grouped by wire size, strip sizes kept separate, strip and wire never together.
2. Conductor size is not a lot condition. Only the armour size matters for armouring.
3. L series and SP series are never mixed in one lot.
4. Small and big cable are never mixed in one lot.
5. One kind of insulation per lot.
6. An order whose conductor has not started goes into no lot, unless a running lot is making the same conductor size.
7. Orders not yet approved in ERP go into a lot only after ERP approval.
8. L4 series production (MC numbers L426Y…) is never considered in planning.

## 5. Lot size limits (HT)
- Poly Park armouring rates: wire about 5 km a day, strip about 7–8 km a day.
- One item cannot run continuously for more than about 4–5 days.
- Wire armour lot: 20 km maximum.
- Strip armour lot: 30 km maximum.
- Example: Laser 3C×185 Type-B strip order (1037, 72 km) is split into 3 lots of about 25 km.

## 6. LT orders
- Clubbed with the item currently running on armouring. "Same item" means the same armour wire or strip size only.
- Clubbed with HT on the same armour size, so the HT limits apply. No separate LT limit.
- LT km count inside the same 20 km (wire) / 30 km (strip) limit.

## 7. Order of work
- Armoured cable lots first.
- Unarmoured items (covered conductor, AB cable) later.
- Aluminium-armoured items run on a separate machine; their lots are discussed later.
- Railway signalling and quad cable (steel tape armour) deferred.

## 8. Armouring machine rules
- Armouring No-1: takes every kind of strip; wire only up to 2.5 mm; maximum 48 strips or wires.
- Armouring No-4: takes what No-1 cannot: up to 84 wires, wire from 2.5 mm up to 4 mm. Anything that can be made on No-1 is not run on No-4.
- Club rule: if No-4 is already running a strip size, an item on the same strip that could run on No-1 is clubbed with it on No-4.
- Lots split only by machine are merged back.
- Low count: an item with about 10, 15 or 20 strips/wires must run on No-1.
- Aluminium armour: more than 18 and up to 48 wires/strips runs on No-1 only; 18 or fewer runs on Armouring 6 (or Multistrand 6); more than 48 runs on No-4.

## 9. Wire and strip counts
- Whenever an item's lot comes up for approval, Claude asks how many wires or strips it has.
- Deepak fills the count; then Claude decides the armouring machine.
- "Strip-Wire Count" tab: count column is a dropdown (1–84); lists all armoured cable items; only the count column is editable.

## 10. Feed, leftover and approval rules
- Feed-missing: an order whose feed is missing gets a different lot number. An order that can become ready while the lot's armouring runs is shown.
- Leftover: if a running order's finished stages are complete and less than 1% is left, it is not counted as balance production.
- Approval: lots are approved one by one. First approvals on Armouring No-4 in this priority: PP-002, PP-007, PP-012, PP-006.
- Approved lots are shown as an HTML card.

## 11. Naming and display
- Whenever a "Laser" order is shown, its project details are shown alongside.
- Party names are shown, not just order numbers.
- Questions to Deepak are asked one at a time, as yes/no.
