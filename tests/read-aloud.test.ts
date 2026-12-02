import { describe, expect, it } from "vitest";
import { chunks, speechLang } from "../lib/read-aloud";

describe("read aloud", () => {
  it("picks the language from the script", () => {
    expect(speechLang("Extruder 52 next job")).toBe("en-IN");
    expect(speechLang("एक्सट्रूडर 52 पर अगला काम")).toBe("hi-IN");
    expect(speechLang("পরের কাজ")).toBe("bn-IN");
  });
  it("splits into sentences and caps long ones at a word break", () => {
    expect(chunks("One.  Two!\nThree। Four")).toEqual(["One.", "Two!", "Three।", "Four"]);
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
    const parts = chunks(long);
    expect(parts.every((p) => p.length <= 200)).toBe(true);
    expect(parts.join(" ")).toBe(long);
    expect(chunks("   ")).toEqual([]);
  });
});
