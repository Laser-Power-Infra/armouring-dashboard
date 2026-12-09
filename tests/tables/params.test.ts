import { describe, expect, it } from "vitest";
import { TABLES } from "../../lib/tables/defs";
import { parseTableParams } from "../../lib/tables/params";

const def = TABLES["work-left"];
const parse = (qs: string) => parseTableParams(def, new URLSearchParams(qs));

describe("table request params", () => {
  it("defaults", () => {
    expect(parse("machine=ARM5")).toEqual({ machine: "ARM5", page: 1, size: 10, sort: null, dir: "desc", key: "", q: "", filters: {}, text: {}, range: {} });
  });
  it("upstream lists default to 5 rows", () => {
    expect(parseTableParams(TABLES["wait-inner"], new URLSearchParams("machine=ARM5")).size).toBe(5);
  });
  it("repeated f.<col> params; values may contain commas", () => {
    expect(parse("machine=ARM5&f.cable=3C%20x%20240%2C%20AL&f.cable=4C").filters).toEqual({ cable: ["3C x 240, AL", "4C"] });
  });
  it("blank filter value is kept: it means rows with no value", () => {
    expect(parse("machine=ARM5&f.customer=").filters).toEqual({ customer: [""] });
  });
  it("yes/no filters accept only true, false and blank", () => {
    expect(parse("machine=ARM5&f.approved=false").filters).toEqual({ approved: ["false"] });
    expect(parse("machine=ARM5&f.approved=").filters).toEqual({ approved: [""] });
    expect(() => parse("machine=ARM5&f.approved=maybe")).toThrow();
  });
  it.each(["size=1000", "size=7", "page=0", "page=abc", "page=1.5", "sort=password", "dir=up", "f.km=1", "f.nope=x", "q=" + "x".repeat(201)])("rejects %s", (bad) => {
    expect(() => parse("machine=ARM5&" + bad)).toThrow();
  });
  it.each(["", "machine=", "machine=ARM5%27%3B--", "machine=" + "A".repeat(21)])("rejects machine in '%s'", (qs) => {
    expect(() => parse(qs)).toThrow();
  });
  // Postgres refuses a NUL byte in text: stop it here as a bad request, not a server error.
  it.each(["q=a%00b", "f.customer=a%00"])("rejects a NUL byte in %s", (bad) => {
    expect(() => parse("machine=ARM5&" + bad)).toThrow();
  });
  it("trims q", () => {
    expect(parse("machine=ARM5&q=%20tata%20").q).toBe("tata");
  });
  it("accepts a valid sort and direction", () => {
    expect(parse("machine=ARM5&sort=customer&dir=asc&page=3&size=25")).toMatchObject({ sort: "customer", dir: "asc", page: 3, size: 25 });
  });
  it("t.<col> is a contains filter on text columns, trimmed; empty is dropped", () => {
    expect(parse("machine=ARM5&t.customer=%20ac%20&t.cable=").text).toEqual({ customer: "ac" });
  });
  it("ge./le. ranges on number and day columns", () => {
    expect(parse("machine=ARM5&ge.km=1.5&le.km=10").range).toEqual({ km: { ge: "1.5", le: "10" } });
    const e = TABLES.entries;
    expect(parseTableParams(e, new URLSearchParams("machine=ARM5&ge.shiftDay=2026-12-01")).range).toEqual({ shiftDay: { ge: "2026-12-01" } });
  });
  it.each(["t.km=1", "t.approved=x", "t.nope=x", "ge.customer=a", "ge.km=abc", "le.km=1e9", "ge.nope=1", "t.customer=a%00"])("rejects %s", (bad) => {
    expect(() => parse("machine=ARM5&" + bad)).toThrow();
  });
  it("a bad day bound is refused", () => {
    expect(() => parseTableParams(TABLES.entries, new URLSearchParams("machine=ARM5&le.shiftDay=1%27%20OR%201=1"))).toThrow();
  });
  it("key is the scope key: kept as typed, capped and NUL-free", () => {
    expect(parse("machine=ARM5&key=P726Y-00287").key).toBe("P726Y-00287");
    expect(parse("machine=ARM5&key=a%27%3B%20DROP").key).toBe("a'; DROP");
    expect(() => parse("machine=ARM5&key=" + "x".repeat(201))).toThrow();
    expect(() => parse("machine=ARM5&key=a%00")).toThrow();
  });
});
