import { describe, expect, it } from "vitest";
import { crc32 } from "node:zlib";
import { zip } from "../../lib/cards/pdf.ts";

describe("card zip", () => {
  it("stores each file under its folder path with its CRC, and lists them all in the end record", () => {
    const files = [{ name: "Part 1 – Summary/1_KGP_Summary.pdf", data: Buffer.from("%PDF-a") }, { name: "Part 4 – D&C/2 For machine/1_Machine_Card_Skip_8.pdf", data: Buffer.from("%PDF-bb") }];
    const z = zip(files);
    const end = z.length - 22;
    expect([z.readUInt32LE(end), z.readUInt16LE(end + 10)]).toEqual([0x06054b50, 2]);
    let at = 0;
    for (const f of files) {
      const n = z.readUInt16LE(at + 26);
      expect([z.readUInt32LE(at), z.readUInt32LE(at + 14), z.subarray(at + 30, at + 30 + n).toString("utf8"), z.subarray(at + 30 + n, at + 30 + n + f.data.length).toString()]).toEqual([0x04034b50, crc32(f.data), f.name, f.data.toString()]);
      at += 30 + n + f.data.length;
    }
    expect(z.readUInt32LE(end + 16)).toBe(at); // central directory starts right after the files
  });
});
