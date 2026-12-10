// Matches the Windows-run against the Claude-run, run by run (logs\windows.log vs logs\claude.log), for the 3-day parallel
// check. Per source: rows of the nearest Windows run and Claude run in the same hour, OK/FAIL, and a MISMATCH flag when
// one failed and the other did not, or the rows differ by more than 1 % (data can change between the two runs).
//   node tools/flow-sync-task/compare-runs.mjs
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = join(import.meta.dirname, "logs");
function runs(runner) {
  const f = join(dir, `${runner}.log`);
  if (!existsSync(f)) return [];
  const out = [];
  let cur = null;
  for (const line of readFileSync(f, "utf8").split(/\r?\n/)) {
    const head = /^=== (\S+ \S+) \S+ START/.exec(line);
    if (head) { cur = { at: head[1], hour: head[1].slice(0, 13), sources: {} }; out.push(cur); continue; }
    const ok = /^OK\s+(\S+)\s+(\d+) rows/.exec(line);
    const fail = /^FAIL\s+(\S+)\s+kept last copy: (.*)$/.exec(line);
    if (cur && ok) cur.sources[ok[1]] = { ok: true, rows: Number(ok[2]) };
    if (cur && fail) cur.sources[fail[1]] = { ok: false, problem: fail[2] };
  }
  return out;
}
const w = runs("windows"), c = runs("claude");
const byHour = (rs) => new Map(rs.map((r) => [r.hour, r]));
const W = byHour(w), C = byHour(c);
const hours = [...new Set([...W.keys(), ...C.keys()])].sort();
let both = 0, bad = 0;
for (const h of hours) {
  const a = W.get(h), b = C.get(h);
  if (!a || !b) { console.log(`${h}  only ${a ? "windows" : "claude"} ran`); continue; }
  both++;
  for (const s of [...new Set([...Object.keys(a.sources), ...Object.keys(b.sources)])].sort()) {
    const x = a.sources[s], y = b.sources[s];
    const show = (v) => (!v ? "–" : v.ok ? `${v.rows}` : "FAIL");
    const mismatch = !x || !y || x.ok !== y.ok || (x.ok && Math.abs(x.rows - y.rows) > Math.max(1, 0.01 * Math.max(x.rows, y.rows)));
    if (mismatch) bad++;
    console.log(`${h}  ${s.padEnd(16)} windows ${show(x).padStart(7)}  claude ${show(y).padStart(7)}${mismatch ? "  MISMATCH" : ""}`);
  }
}
console.log(`\n${both} hours with both runs, ${bad} mismatched source(s).`);
