# Armouring 5 Dashboard

Morning-meeting dashboard for Armouring No-5 (Kharagpur). The full spec is in [documentation.md](documentation.md).

## Setup

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev                  # http://localhost:3000
npm test
```

Google OAuth: add `http://localhost:3000/api/auth/callback/google` as an authorised redirect URI. Only verified `ALLOWED_GOOGLE_DOMAIN` accounts can sign in.

Database (Prisma + Neon) is not set up yet.

## Data sources for the MD's offer rules (08-Dec-2026)

The MD's standing rule: no data source is changed without his approval, and every source used is written here with its date
and "approved by MD". Until he approves, an entry reads "MD approval pending".

| Rule | Figure | Source | Date | Status |
|---|---|---|---|---|
| R5, R6, R15 | Open production orders, their contract, party and account holder | ERP copy: `oracle_prod_ord_ag_open_mc`, `oracle_open_contract` (SFG Data API → `sales_prod_orders`, `sales_contract_lines`) | 09-Dec-2026 | Confirmed by Puja; MD approval pending |
| R5 | Issue date of a production order | Not in the ERP copy: the day the order first appears in the ERP copy (order-chain job); orders open on 09-Dec-2026 count as past due | 09-Dec-2026 | Confirmed by Puja; MD approval pending |
| R5 | Delivery location, "Not known yet", expected DI date | Entered in the app (Factory → Delivery location), logged | 09-Dec-2026 | Confirmed by Puja; MD approval pending |
| R5 | Starting value from the quotation / contract | Not connected yet: waiting for the source | – | To confirm |
