// Poly Park conductor machine rules (MD, 09-Dec-26) on real ERP items.
import { describe, expect, it } from "vitest";
import { CODES, ConductorRuleSetBody, readJob, routeJobs, type ConductorJob } from "../../lib/dhulagori/conductor-rules.ts";
import v1 from "../../prisma/data/polypark_conductor_rules_v1.json";

const set = ConductorRuleSetBody.parse(v1);
const job = (sfgItem: string, fgType: string, sfgLevel4: string, balance = 10) => readJob({ prodOrder: "P126Y-00001", sfgItem, fgType, sfgLevel4, balance });
const route = (jobs: ConductorJob[]) => routeJobs(jobs, set);

const moose = job("ACSR : MOOSE CONDUCTOR - 520 SQ. MM. (54/7/3.53)", "61 STRAND", "61 STRAND");
const raccoon = job("ACSR : RACCOON CONDUCTOR - 80 SQ. MM. (6/1/4.09)", "7 STRAND", "7 STRAND");
const tarantula = job("AAC : TARANTULLA CONDUCTOR - 750 SQ. MM. (37/5.23)", "37 STRAND", "37 STRAND");
const ht300 = job("300 SQ. MM. COMPACT CONDUCTOR - IS", "HT POWER CABLE - ARD", "COMPACT CONDUCTOR");
const cc = job("150 SQ. MM. (AAAC) COVERED CONDUCTOR (TATA/GENERAL)", "COVERED CONDUCTOR", "COVERED CONDUCTOR");

describe("reading ERP items", () => {
  it("takes type, strands and size only as ERP writes them", () => {
    expect([moose.itemType, moose.strands, moose.sqmm]).toEqual(["ACSR", 61, 520]);
    expect([tarantula.itemType, tarantula.strands, tarantula.sqmm]).toEqual(["AAC", 37, 750]);
    expect([ht300.itemType, ht300.strands, ht300.sqmm]).toEqual(["HT_POWER_CABLE", null, 300]);
    expect([cc.itemType, cc.strands]).toEqual(["COVERED_CONDUCTOR", null]);
    expect(job("COMPACT CONDUCTOR - GENERAL", "BIG POWER CABLE - ARD", "COMPACT CONDUCTOR").sqmm).toBeNull();
  });
});

describe("Poly Park conductor machine", () => {
  it("ACSR goes to MST-1", () => {
    const [m, r] = route([moose, raccoon]);
    expect([m.machine, m.code, m.allowed]).toEqual(["MST-1", null, ["MST-1"]]);
    expect(r.machine).toBe("MST-1");
  });
  it("37 strands fits MST-1, MST-2 and MST-7: MACHINE TO CONFIRM (open point)", () => {
    const [t] = route([tarantula]);
    expect([t.machine, t.code, t.allowed]).toEqual([null, CODES.confirm, ["MST-1", "MST-2", "MST-7"]]);
  });
  it("strands or size missing in ERP is never guessed", () => {
    const [h, c] = route([ht300, cc]);
    expect([h.code, h.machine, h.allowed]).toEqual([CODES.noStrands, null, ["MST-1", "MST-2"]]); // MST-1 free: its 300 sq mm+ rule is offered
    expect([c.code, c.allowed]).toEqual([CODES.noStrands, ["MST-7"]]);
    expect(route([job("COMPACT CONDUCTOR - GENERAL", "BIG POWER CABLE - ARD", "COMPACT CONDUCTOR")])[0].code).toBe(CODES.noSize);
  });
  it("300 sq mm: MST-2 first, MST-1 only when free (tie-break)", () => {
    const ht = { ...ht300, strands: 61 };
    const [x] = route([ht]);
    expect([x.allowed, x.machine, x.code]).toEqual([["MST-1", "MST-2"], "MST-2", null]);
  });
  it("priority 2 (MST-1, 300 sq mm and above) only when MST-1 has no priority-1 job waiting", () => {
    const lt400 = job("400 SQ. MM. SHAPED CONDUCTOR - GENERAL", "BIG POWER CABLE - ARD", "7 STRAND");
    expect(route([lt400])[0].machine).toBe("MST-1");
    expect(route([lt400, moose])[0].code).toBe(CODES.noRule);
    expect(route([lt400, { ...moose, balance: 0 }])[0].machine).toBe("MST-1");
  });
  it("below 19 strands with no other rule: NO RULE - MD TO GIVE", () => {
    expect(route([job("50 SQ. MM. COMPACT CONDUCTOR - IS", "BIG ABC", "7 STRAND")])[0].code).toBe(CODES.noRule);
  });
});
