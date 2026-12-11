// KGP planner MD rule 11-Dec-26 (A–L) on the Card No. 3 input with the 10-Dec and 11-Dec rules on.
import { describe, expect, it } from "vitest";
import { planNo3, RULE_I, type No3Row } from "../../lib/cards/no3/plan.ts";
import { CARD3_MD, type LtOrder, type No3Input } from "../../lib/cards/no3/input.ts";
import { no3Checks } from "../../lib/cards/no3/checks.ts";
import input from "./fixtures/no3-input.json";

const lt = input.lt as unknown as LtOrder[];
const base = { ...(input as unknown as Omit<No3Input, "md">), lt };
const md = { ...CARD3_MD, dec10: true, laying5: ["314"], dec11: true };
const plan = planNo3({ ...base, md }, "2026-12-09");
const on = (m: string, rows: No3Row[] = plan.rows) => rows.filter((r) => r.machine === m && r.qty > 0);
const byDay = (rows: No3Row[]) => Map.groupBy(rows, (r) => r.d);
const big = new Map(lt.map((o) => [o.k, o.big]));
const arm = new Map(lt.map((o) => [o.k, o.arm]));

describe("MD rule 11-Dec-26", () => {
  it("A: Armouring 5 at 7 km/day big and 10 small, never more", () => {
    for (const rs of byDay(on("Armouring 5")).values()) expect(rs.reduce((s, r) => s + r.qty / (big.get(r.k) ? 7 : 10), 0)).toBeLessThanOrEqual(1 + 1e-9);
  });

  it("B/D: Armouring 5 runs one armour size a day and keeps it while its lots run in run order", () => {
    const days = [...byDay(on("Armouring 5")).entries()].sort(([a], [b]) => a - b);
    for (const [, rs] of days) expect(new Set(rs.map((r) => arm.get(r.k))).size).toBe(1);
    const changes = days.filter(([, rs]) => rs.some((r) => r.extra === "Size change"));
    const sizes = days.map(([, rs]) => arm.get(rs[0].k));
    expect(changes.length).toBe(sizes.filter((s, i) => i && s !== sizes[i - 1]).length);
    expect(plan.lotBreaks.filter(([, st]) => st === "Armouring")).toEqual([]);
  });

  it("J: MS-11 full OR MS-19 + MS-11 split on a day, within 14 / 12 / 12 core km", () => {
    const ms = [...on("MS-11"), ...on("MS-19")];
    for (const rs of byDay(ms).values()) {
      const full = rs.filter((r) => r.extra.startsWith("MS-11 full"));
      const split = rs.filter((r) => r.extra.startsWith("MS-11 split") || r.machine === "MS-19");
      expect(full.length === 0 || split.length === 0).toBe(true);
      const sum = (xs: No3Row[]) => xs.reduce((s, r) => s + r.qty, 0);
      expect(sum(full)).toBeLessThanOrEqual(14 + 1e-9);
      expect(sum(rs.filter((r) => r.machine === "MS-19"))).toBeLessThanOrEqual(12 + 1e-9);
      expect(sum(rs.filter((r) => r.extra.startsWith("MS-11 split")))).toBeLessThanOrEqual(12 + 1e-9);
    }
    expect(plan.ms11?.days).toBeDefined();
  });

  it("I: a ready-cable line out of lot order is marked and is not a lot order break", () => {
    for (const r of plan.rows.filter((r) => r.extra === RULE_I)) expect(["DT-9", "Laying 5", "Laying 7", "Skip 1602", "Extruder 51", "Extruder 52"]).toContain(r.machine);
    expect(plan.lotBreaks).toEqual([]);
  });

  it("L: a machine the MD marks not to run gets no job; nothing else stops", () => {
    const stopped = planNo3({ ...base, md: { ...md, notToRun: ["Laying 7"] } }, "2026-12-09");
    expect(on("Laying 7", stopped.rows)).toEqual([]);
    expect(on("Laying 7").length).toBeGreaterThan(0);
  });

  it("puts the MD rules on the cover; only the limits they do not cover stay proposed", () => {
    const c = no3Checks(plan, "2026-12-09", "x", String);
    expect(c.mdRules?.map((x) => x.where[0])).toEqual([..."ABCDEFGHIJKL"]);
    // The IS 8130 wire rule was approved on 10-Dec-26 (card1_rules v2): not proposed.
    expect(c.proposed.map((x) => x.value)).toEqual(["0.1 core km / 0.06 km", "½ day"]);
    // None of the limits the MD fixed on 11-Dec-26 is left as proposed.
    for (const v of ["21 core km", "32 core km", "36 core km", "40 core km", "60 core km", "90 core km", "44 core km", "26 core km", "22 km", "9 km / 16 km"]) expect(c.proposed.map((x) => x.value)).not.toContain(v);
  });
});

describe("rule set guard (Card No. 9, 11-Dec-26)", () => {
  it("orders rule sets by number, an unreadable one as oldest", async () => {
    const { compareRuleSets } = await import("../../lib/cards/v5/rules.ts");
    expect(compareRuleSets("cards-v5.8", "cards-v5.7")).toBe(1);
    expect(compareRuleSets("cards-v5.7", "cards-v5.8")).toBe(-1);
    expect(compareRuleSets("cards-v5.10", "cards-v5.9")).toBe(1);
    expect(compareRuleSets("cards-v5.8", "cards-v5.8")).toBe(0);
    expect(compareRuleSets(null, "cards-v5.1")).toBe(-1);
  });
  it("refuses to plan when the rule set in force is newer than the app's", async () => {
    const { APP_RULE_SET, assertLatestRuleSet } = await import("../../lib/cards/v5/rules.ts");
    const db = (label: string | null) => ({ c5Label: { findUnique: async () => (label ? { key: "version", label } : null) } }) as never;
    await expect(assertLatestRuleSet(db("cards-v99.0"))).rejects.toThrow(/Cards not built: rule set cards-v99.0 is in force/);
    await expect(assertLatestRuleSet(db(APP_RULE_SET))).resolves.toBe(APP_RULE_SET);
    await expect(assertLatestRuleSet(db("cards-v5.1"))).resolves.toBe("cards-v5.1");
  });
});
