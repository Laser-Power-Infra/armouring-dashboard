<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Page layout (hard rule for every team, user 25-Dec-26)

The table gets the screen. Every page is built from the same shared parts, in this order, and nothing else is made for one page.
Each layout can be seen, on made-up data, at `/design-system/layouts`: copy the one the page needs.

1. **Frame and header**: `pageClass` and `PageHeader` (`components/ui/page-header.tsx`), or a shell that uses them (`FlowPage`,
   `FactoryShell`, `AdminPage`, `DistFrame`). The header is one line: title, explanation behind the info icon, "Updated ...",
   actions on the right. No paragraph of explanation above a table.
2. **Number cards**: `Stats` with `Stat` inside (`components/ui/stat.tsx`). Small cards on one row: icon, label, value; the note is
   behind the card's info icon. At most 6 to 7 on the page; the others go in an `Accordion` titled "N more figures". A card whose
   figure has a list gets `href`, or `onPick` to filter the table. The icon follows the label's words: a new meaning is added to
   `ICONS` in that file, never on a page.
3. **Forms, decisions and notes above a table**: `Accordion` (`components/ui/accordion.tsx`), closed when the page opens. What
   waits inside is said by its `badge` ("3 waiting"). A form is never left open above a table and never put below it. Only a
   filter that changes more than the table (the cards, the tabs, what is loaded) stays visible, on one row. What a column's own
   filter does is never repeated above the table (user, 26-Dec-26). Setup that is changed rarely: `SettingsSheet`.
4. **Tabs**: `InnerTabs`, one table per tab. A long dashboard (charts, lots, stages) keeps its table in a tab of its own.
5. **The table**: the shared table (`components/table/`), last on the page, down to the window's bottom.

**Badges**: a status, count or tag is always `Badge` (`components/ui/badge.tsx`), in a table cell and on a page alike, with one of
its tones: `critical`, `warning`, `good`, `accent`, `neutral`, `mint`, `butter`, `apricot`, `rose`. Never a `<span>` with its own
colours, never a second badge component. A badge that is switched on and off (a filter choice) is `ToggleBadge` from the same file,
in a row through `LinkSwitch`: on is a filled tick, a ring and bold text, never a colour alone. A choice that counts 0 is not shown.

**Actions**: one button per job, in the header's actions. Two buttons that do the same kind of thing are one button whose window asks
which (example: `UploadButton`, `app/tender-desk/_tenders/upload.tsx`). A source out of date is the header's red badge, never a banner.
Nothing floats over a page: the assistant opens from the slim tab in the right margin.

Something missing in a shared part is added to that part, so every page gets it. `tests/ui/page-layout.test.ts` fails on the plain
cases: a second badge, card or accordion component, a badge `<span>`, a hand-made grid of cards, the old wide page frame. It does not
see everything, so the rule holds where the test is silent too. Do not weaken it, ask the user instead. Left out: printed documents (production cards, CSD, mail
templates), charts, and the ported KHG apps that keep their own look (`docs/khg-apps-rules.md` section 7; Capital goods does use
`Badge`).

# No Postgres inside Node (hard rule for every team, user 25-Dec-26)

- Never start a Postgres inside Node: no PGlite (`@electric-sql/pglite`), no `embedded-postgres`, no `pg-mem`, nothing like them, in a
  test, a script or the app. They loaded the whole computer.
- A test of SQL uses a real Postgres named in `TEST_DATABASE_URL` and is skipped when that is not set. Otherwise test the logic without
  a database. At most 4 test workers (`vitest.config.ts`).

# Every job route asks for the secret (hard rule for every team, user 25-Dec-26)

- The first line of every handler under `app/api/jobs/` and `app/api/sync/`, GET included, is
  `if (!jobAuthorized(req)) return unauthorized();` (`lib/tender/sync/job-auth.ts`: `JOB_SECRET`, or `CRON_SECRET` from Vercel Cron).
  "It takes no input" or "it only returns counts" is no reason to leave it open: a job costs money and changes data.
- Never trust the user agent (`vercel-cron`): anyone can write it. A job that calls another job sends `Authorization: Bearer JOB_SECRET`.
- Guards: `tests/access/api-guard.test.ts`, `tests/access/cron-secret.test.ts`. Do not weaken them.
