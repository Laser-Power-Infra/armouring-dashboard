# Order chain and ordered items (Factory, phase 1c)

Each open contract line in the ERP, with its whole chain: enquiry → our quotation → party PO → contract → MC →
production orders → inspection offers and requests → inspection → DI → billed. Read-only from the SFG Data API
(`SFG_DATA_API_URL`, already set for the card build). Kharagpur only.

## Set up once

1. Apply the migration (additive, seven new tables):
   `npx prisma migrate deploy` (Kharagpur) and `PLANT_SCHEMA=dhulagori npx prisma migrate deploy`.
2. Schedule `POST /api/jobs/order-chain` with `Authorization: Bearer <JOB_SECRET>`, e.g. hourly from n8n.
   `GET` on the same address checks the secret and runs nothing. After a good copy, order-copy mails are matched again,
   now also by the contract's party PO no.

## ERP tables read

| Table (SFG Data API) | Gives |
|---|---|
| oracle_open_contract, oracle_bal_mc_ag_contract | contract lines: enquiry, quotation, party PO, marketing person, qty ordered / offered / inspected / DI / billed, PV fields, schedule |
| oracle_open_mc | MC lines and the stock booked to them |
| oracle_prod_ord_ag_open_mc | production order → MC → contract per FG item |
| oracle_balance_insp_ag_offer | inspection offers with quantity still to inspect, proposed inspection date |
| request_for_offer | requests to offer for inspection (SFG dashboard) |
| oracle_balance_di_ag_ic | inspected, DI not made |

## Rules on screen

- **Ready by call?** An open offer = offered. Else, for a request: stock on its MCs covers it → In stock; else the
  latest Club & Run expected FG date of its orders with work left, against the call date. Requests more than a week
  gone are ignored.
- **PV** (PV DATE RULE MAP sheet): PVD = offer date − 30 days, PVG = offer − 15, PV4 = dispatch − 30. The index month
  is the month the index date falls in (to confirm). Offer codes show the first offer date that moves to the next
  month, never past the schedule end. Codes whose offset is not in the map are shown as not known. RATE_BASIS_PV is
  shown only; its meaning is not confirmed. No index values are in the app, so no amounts are shown.
