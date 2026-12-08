import { describe, expect, it } from "vitest";
import { DEFAULT_DELIVERY_RULES as R, deliveryRulesFrom, deliveryState } from "../../lib/sales/delivery.ts";

describe("delivery location (MD R5)", () => {
  it("is overdue 3 days after issue when blank", () => {
    expect(deliveryState({ location: null, notKnown: false, issuedOn: "2026-12-07" }, "2026-12-09", R)).toEqual({ state: "Pending", daysPending: 2 });
    expect(deliveryState({ location: " ", notKnown: false, issuedOn: "2026-12-06" }, "2026-12-09", R)).toEqual({ state: "Overdue", daysPending: 3 });
    expect(deliveryState({ location: null, notKnown: false, issuedOn: null }, "2026-12-09", R).state).toBe("Overdue");
  });
  it("is settled by a location or by 'not known yet'", () => {
    expect(deliveryState({ location: "Kanpur store", notKnown: false, issuedOn: null }, "2026-12-09", R).state).toBe("Recorded");
    expect(deliveryState({ location: null, notKnown: true, issuedOn: null }, "2026-12-09", R).state).toBe("Not known yet");
  });
  it("reads saved rules", () => {
    expect(deliveryRulesFrom({ days: 5, owner: " Jayanta Das " })).toEqual({ days: 5, owner: "Jayanta Das" });
    expect(deliveryRulesFrom(null)).toEqual(R);
  });
});
