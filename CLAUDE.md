@AGENTS.md

# Tables (user rule, 10-Dec-26)

- Every data table in the app is the ONE shared table: `components/table/` (port of the tender executive dashboard's v2 DataTable), served
  server-side through `lib/tables/defs*.ts` and `/api/tables/<name>` (+ `/facets`): server-side pagination, search, sort, column filters
  with facet counts. See the HOW-TO at the top of `lib/tables/defs.ts`.
- Never add another table component, a raw `<table>` for data, `SortTable`, or a page-local table. Missing feature → add it to
  `components/table/` so every page gets it.
- Only exceptions: printed production-card documents (`app/[plant]/cards/*` card layouts that print as the issued card) and charts.
- Design follows the tender executive dashboard v3 design system (`app/v3.css`).
