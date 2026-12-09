// Embossing check on the inspection card (MD 09-Dec-26, E).
import { describe, expect, it } from "vitest";
import { embossingFor, embossingText, parseEmbossing } from "../../lib/cards/embossing";

const row = (order: string, k: string, l: string, m: string, n: string) => [order, "", "", "", "", "S726Y-00001", "", "link", "4", "", k, l, m, n, "", "No", ""];

describe("GTP Embossing Register", () => {
  const reg = parseEmbossing([["Production Order", "", "", "", "", "Contract No"], row("P726Y-00320", "LASER 1.1 KV 3C X 300 SQMM AL XLPE", "Every 1 m", "ISI mark", "Found"), row("P726Y-00321", "", "", "", "GTP not attached")]);

  it("reads K, L, M and N by production order; the header is skipped", () => {
    expect(reg.size).toBe(2);
    expect(reg.get("P726Y-00320")).toEqual({ required: "LASER 1.1 KV 3C X 300 SQMM AL XLPE", seqMarking: "Every 1 m", other: "ISI mark", status: "Found" });
  });

  it("prints K · L · M, the status where K is blank, and says when an order is not in the register", () => {
    expect(embossingText(reg.get("P726Y-00320"))).toBe("LASER 1.1 KV 3C X 300 SQMM AL XLPE · Sequential length marking: Every 1 m · Other marking: ISI mark");
    expect(embossingText(reg.get("P726Y-00321"))).toBe("Required embossing not filled · status: GTP not attached");
    expect(embossingText(undefined)).toBe("Not in the GTP Embossing Register");
  });

  it("keeps the card's orders only and lists the missing ones", () => {
    const c = embossingFor(["P726Y-00320", "P726Y-00320", "P726Y-00999"], reg);
    expect(Object.keys(c.orders)).toEqual(["P726Y-00320"]);
    expect(c.missing).toEqual(["P726Y-00999"]);
  });
});
