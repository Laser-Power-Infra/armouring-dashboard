import { describe, expect, it } from "vitest";
import { sideFor, withExtra } from "../lib/nav";

describe("sidebar extras", () => {
  it("hangs a page's views under their entry once, even when the views share its path (crash of 12-Dec-26)", () => {
    const views = [
      { label: "Card 10", path: "/cards/production", query: { issue: "10" } },
      { label: "Card 11", path: "/cards/production", query: { issue: "11" } },
    ];
    const items = withExtra(sideFor("kgp", "/kgp/cards/production"), { "/cards/production": { children: views } });
    const cards = items?.find((i) => i.label === "Cards");
    const production = cards?.children?.find((i) => i.path === "/cards/production");
    expect(production?.children).toEqual(views);
  });

  it("adds counts without touching entries the page does not name", () => {
    const items = withExtra(sideFor("kgp", "/flow/profit"), { "/flow/profit": { count: 7 } });
    expect(items?.find((i) => i.path === "/flow/profit")?.count).toBe(7);
    expect(items?.find((i) => i.path === "/flow/response")?.count).toBeUndefined();
  });
});
