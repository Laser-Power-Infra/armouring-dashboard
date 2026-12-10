import { describe, expect, it } from "vitest";
import { CLAUDE_WHO, isLoggedView, isMcpWrite, screenPath, usageRow, valueText } from "../../lib/access/usage";

describe("usage log rows", () => {
  it("a signed-in user: id, lower-case email, name as who", () => {
    expect(usageRow({ id: "u1", email: "A@B.in", name: "Puja" }, { kind: "view", screen: "/kgp/club-run?x=1#top" })).toEqual({
      userId: "u1",
      email: "a@b.in",
      who: "Puja",
      kind: "view",
      screen: "/kgp/club-run",
      what: null,
      field: null,
      oldValue: null,
      newValue: null,
    });
  });

  it("no name: the email is who; nothing at all: unknown", () => {
    expect(usageRow({ email: "x@y.in" }, { kind: "login", screen: "/login" }).who).toBe("x@y.in");
    expect(usageRow(null, { kind: "login", screen: "/login" }).who).toBe("unknown");
  });

  it("Claude and scripts are recorded as Claude (draft); an email label is kept as the email", () => {
    const r = usageRow(CLAUDE_WHO, { kind: "edit", screen: "scripts/seed-rules.ts", what: "md_rules:kgp:x", field: "rules added", new: "R1, R2" });
    expect(r).toMatchObject({ who: "Claude (draft)", email: null, userId: null, screen: "scripts/seed-rules.ts", newValue: "R1, R2" });
    expect(usageRow("MD@laser.in", { kind: "edit", screen: "/flow/response" })).toMatchObject({ who: "md@laser.in", email: "md@laser.in" });
  });

  it("old and new values: text as is, others as JSON, null stays null, long values cut", () => {
    const r = usageRow("x@y.in", { kind: "edit", screen: "/a", field: "value", old: { a: 1 }, new: 5 });
    expect(r.oldValue).toBe('{"a":1}');
    expect(r.newValue).toBe("5");
    expect(valueText(undefined)).toBeNull();
    expect(valueText(null)).toBeNull();
    expect(valueText(false)).toBe("false");
    expect(valueText(BigInt(10))).toBe('"10"');
    expect(valueText("x".repeat(5000))!.length).toBe(2000);
  });

  it("empty what / field are stored as null", () => {
    expect(usageRow("x@y.in", { kind: "edit", screen: "/a", what: "", field: "" })).toMatchObject({ what: null, field: null });
  });
});

describe("screens and page views", () => {
  it("keeps the path only, and only an app path", () => {
    expect(screenPath("/flow/profit?view=x")).toBe("/flow/profit");
    expect(screenPath("/kgp/factory/orders/P1#a")).toBe("/kgp/factory/orders/P1");
    expect(screenPath("https://evil.example/x")).toBe("");
    expect(screenPath("//evil.example/x")).toBe("");
    expect(screenPath("/a b")).toBe("");
    expect(screenPath(null)).toBe("");
    expect(screenPath(`/${"a".repeat(400)}`).length).toBe(300);
  });

  it("logs app pages, not the API, Next's files, static files or the sign-in pages", () => {
    for (const p of ["/kgp/club-run", "/flow", "/admin/usage", "/kgp/factory/orders/P1.2"]) expect(isLoggedView(p), p).toBe(true);
    for (const p of ["", "/api/usage", "/_next/static/x.js", "/favicon.ico", "/login", "/signup", "/oauth/authorize", "/logo.png"]) expect(isLoggedView(p), p).toBe(false);
  });

  it("MCP: list_* and read_* tools only read; every other tool is a change", () => {
    expect(isMcpWrite("update_club_lot")).toBe(true);
    expect(isMcpWrite("approve_lot")).toBe(true);
    expect(isMcpWrite("list_rules")).toBe(false);
    expect(isMcpWrite("read_data")).toBe(false);
    expect(isMcpWrite(undefined)).toBe(false);
    expect(isMcpWrite("")).toBe(false);
  });
});
