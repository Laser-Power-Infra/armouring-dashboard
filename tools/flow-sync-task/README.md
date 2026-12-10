# Business Flow hourly sync – Windows Task Scheduler

The Business Flow pages read only the app's own `flow_*` tables. This task fills them every hour from the office LAN
sources (`npm run flow:sync`, `scripts/flow-sync.ts`). Vercel never calls the LAN. "Last synced" on the pages turns red
when the last run is older than 1 hour.

Where it runs (Puja, 10-Dec-26): **office server 192.168.1.242** first; if that is not possible, Puja's office PC
(PUJA-AGARWAL). Node only – no Python needed.

## Setup (IT – Bidyut)

1. Install Node.js 24 LTS and Git (if not there): `node -v` must print v24 or later.
2. Get the code (read-only clone of the private repo; ask Puja for access):
   `git clone <repo URL> C:\Businessflow\armouring-dashboard`
   `cd C:\Businessflow\armouring-dashboard` then `npm ci` (also generates the database client).
3. Copy `.env.local` from Puja's office PC into the repo folder **directly on the machine** (USB / LAN copy).
   Never send it on WhatsApp or mail: it holds the database password and the source keys.
4. Test once by hand: `powershell -NoProfile -ExecutionPolicy Bypass -File tools\flow-sync-task\run-flow-sync.ps1`
   then read `tools\flow-sync-task\logs\windows.log`: one `OK` / `FAIL` line per source.
5. Register the hourly task (PowerShell as the user who will run it):
   `powershell -NoProfile -ExecutionPolicy Bypass -File tools\flow-sync-task\install-task.ps1`
   Task name **"Businessflow Sync (Hourly)"**; first run at the next full hour, then every hour. If it must run with no
   one logged in: Task Scheduler → task → Properties → "Run whether user is logged on or not".
6. Updates: `git pull` then `npm ci` in the repo folder.

Remove: `Unregister-ScheduledTask -TaskName "Businessflow Sync (Hourly)" -Confirm:$false`

## 3-day parallel check

For 3 days the Windows-run (this task, `logs\windows.log`) and the Claude-run (`-Runner claude`, `logs\claude.log`)
both run. `node tools/flow-sync-task/compare-runs.mjs` matches them hour by hour, source by source. When 3 days match,
the Claude-run is stopped and only the Windows task stays.
