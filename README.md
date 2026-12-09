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

## Data sources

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
