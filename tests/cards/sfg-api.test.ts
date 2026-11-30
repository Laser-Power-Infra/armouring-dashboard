import { afterEach, describe, expect, it, vi } from "vitest";
import { readSfgApi } from "../../lib/cards/clone.ts";

const API = "http://api.test/";
const CLONE = "http://clone.test/";

function serve(routes: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (u: URL | string, init?: RequestInit) => {
    const url = String(u);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    const hit = Object.entries(routes).find(([k]) => url === k || url.startsWith(`${k}?`));
    return hit ? new Response(JSON.stringify(hit[1]), { status: 200 }) : new Response("no", { status: 404 });
  });
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe("SFG Data API source", () => {
  const routes = {
    [API]: { tables: [{ table_name: "feed", loaded_at: "2026-11-30T10:52:41.898642+00:00" }] },
    [`${API}feed`]: [{ PORD_NO: "P726Y-00299", SFG_NET_ORD_QTY: "40" }],
    [`${API}input_api`]: [{ line_id: "x", done: "1" }],
    [`${API}oracle_bom_rm_master`]: [{ BOM_ID: "B1" }],
    [`${API}load_bom_data`]: [{ drum_code: "MD1" }],
    [`${API}oracle_rm_stock`]: [{ ITEM_CODE: "RC0100001" }],
    [`${API}ed-prod/sums`]: { cfg: { KHARAGPUR: true }, sums: [] },
    [`${API}load-splits`]: { splits: { k: [] } },
  };
  const clone = { [`${CLONE}data/ed-prod_sums.json`]: { cfg: { KHARAGPUR: false }, sums: [] }, [`${CLONE}data/load-splits.json`]: { splits: {} } };
  const without = (r: Record<string, unknown>, ...ks: string[]) => Object.fromEntries(Object.entries(r).filter(([k]) => !ks.includes(k)));

  it("reads ED sums and split lines from the API's own routes, the clone only when the API cannot give them", async () => {
    serve({ ...routes, ...clone });
    expect((await readSfgApi(API, CLONE, "")).ed.cfg.KHARAGPUR).toBe(true);
    serve({ ...without(routes, `${API}ed-prod/sums`, `${API}load-splits`), ...clone });
    const c = await readSfgApi(API, CLONE, "");
    expect(c.ed.cfg.KHARAGPUR).toBe(false);
    expect(c.splits).toEqual({});
  });

  it("reads the five tables from the API and the feed load time in IST", async () => {
    const calls = serve(routes);
    const c = await readSfgApi(API, CLONE, "");
    expect(c.pulledAt).toBe("2026-11-30 16:22 IST");
    expect(c.feed[0].PORD_NO).toBe("P726Y-00299");
    expect(c.rmStock).toHaveLength(1);
    expect(c.ed.cfg.KHARAGPUR).toBe(true);
    expect(c.splits).toEqual({ k: [] });
    expect(calls).toContain(`GET ${API}feed?limit=100000&offset=0`);
    expect(calls.some((x) => x.startsWith("POST"))).toBe(false); // no key = no refresh
  });

  it("asks the API to sync first when a key is set, and still reads when that fails", async () => {
    const calls = serve(routes);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await readSfgApi(API, CLONE, "k");
    expect(calls[0]).toBe(`POST ${API}api/scheduler/sfg-sync`);
  });

  it("refuses to read when neither the API nor the clone gives ED sums, so done qty is never short", async () => {
    serve(without(routes, `${API}ed-prod/sums`));
    await expect(readSfgApi(API, undefined, "")).rejects.toThrow(/ed-prod\/sums: HTTP 404, and no SFG_CLONE_URL/);
  });
});
