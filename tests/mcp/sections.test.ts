import { describe, expect, it } from "vitest";
import { htmlText } from "../../lib/mcp/sections";

describe("card html as text", () => {
  it("keeps one row per line with cells split, drops styles and decodes entities", () => {
    const html = `<style>td{color:red}</style><h2>Armouring&nbsp;5</h2><table><tr><th>Day</th><th>Km</th></tr><tr><td>02-Dec</td><td>7&amp;8</td></tr></table><p>Men &#8211; 4</p>`;
    expect(htmlText(html)).toBe("Armouring 5\nDay | Km\n02-Dec | 7&8\nMen – 4");
  });
});
