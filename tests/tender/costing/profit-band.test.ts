import { test } from "vitest";
import assert from "node:assert/strict";
import { DEFAULT_BANDS, bandsFrom, readBands, saveBands, vaBand } from "../../../lib/tender/costing/profit-band.ts";
import { FLOW_RULES_KEY, rulesFrom, vaBand as flowBand } from "../../../lib/flow/rules.ts";
import { freshDb } from "./_db.ts";

// Ported from laser-tender lib/profitBand.test.ts (eeec942); the limits are flow_rules.va (in %), shared with Business Flow.
test("VA bands: 6% and up OK, 3% up to 6% Puja review, below 3% MD; limits editable, bad values refused", async () => {
  assert.deepEqual([0.06, 0.0599, 0.03, 0.0299, -0.01].map((v) => vaBand(v)), ["GREEN", "AMBER", "AMBER", "RED", "RED"]);
  const db = await freshDb();
  assert.deepEqual(await readBands(db), DEFAULT_BANDS);
  await saveBands(db, 8, 4, "admin@x");
  assert.deepEqual(await readBands(db), { green: 0.08, amber: 0.04 });
  assert.equal(vaBand(0.07, await readBands(db)), "AMBER");
  await assert.rejects(saveBands(db, 3, 5, "a"), /amber limit cannot be above/);
  await assert.rejects(saveBands(db, 120, 5, "a"), /between 0 and 100/);
});

test("one master: saving keeps the other flow_rules fields, and Business Flow reads the same limits", async () => {
  const db = await freshDb();
  await db.query("INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)", [FLOW_RULES_KEY, JSON.stringify({ validity: { firmDays: 20 }, va: { okPct: 6, reviewPct: 3, uicExtraRsPerKg: [4, 5] } })]);
  await saveBands(db, 7.5, 2.5, "admin@x");
  const value = (await db.query("SELECT value, updated_by FROM settings WHERE key = $1", [FLOW_RULES_KEY])).rows[0];
  const flow = rulesFrom(value.value);
  assert.deepEqual([flow.va.okPct, flow.va.reviewPct, flow.va.uicExtraRsPerKg, flow.validity.firmDays, value.updated_by], [7.5, 2.5, [4, 5], 20, "admin@x"]);
  assert.deepEqual(await readBands(db), { green: 0.075, amber: 0.025 });
  assert.equal(flowBand(7, false, flow), "Puja review");
  assert.equal(vaBand(0.07, await readBands(db)), "AMBER");
  assert.deepEqual(bandsFrom({ va: { okPct: 3, reviewPct: 5 } }), DEFAULT_BANDS);   // amber above green -> defaults, as laser-tender
  assert.deepEqual(bandsFrom({ va: { okPct: 150, reviewPct: 5 } }), { green: 0.06, amber: 0.05 });
});
