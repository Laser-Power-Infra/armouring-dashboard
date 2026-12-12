// Appendix B of docs/club-and-run-drum-purchase-developer-guide.md: Kharagpur flanges against the 30-day plan
// (cards 02-Dec Rev 1, window 2–31 Dec). The board must give the guide's "Flange by flange" table from the same inputs:
// drums still to make per drum size (card 2–16 Dec, known lines 17–31 Dec), the drum → flange map (43×15×23 and
// 43×15×28 share one flange), stock at both plants and the open requisitions.
import { describe, expect, it } from "vitest";
import { drumFlange, flangeKey, matchFlange, parseFlange } from "../../lib/drum-purchase/flange.ts";
import { netFlanges, type FlangeIn, type NeedLine, type OpenReq } from "../../lib/drum-purchase/netting.ts";
import { DEFAULT_SETTINGS } from "../../lib/drum-purchase/settings.ts";

// Flange items, by ERP name (STOCK_REPORT / drum BOM tab). "42×2" has no ERP item: the drum is marked NOT IN USE.
const ITEMS = [
  { code: "SP0700128", name: 'WOODEN FLANGE-84 * 3+( 1 SEG)"C 32"' },
  { code: "SP0700134", name: 'WOODEN FLANGE-43" * 2.25C 13"G4' },
  { code: "SP0700235", name: "WOODEN FLANGE-43\" * 2.25''C 16\"" },
  { code: "SP0700111", name: 'WOODEN FLANGE-62 * 3"C 22"' },
  { code: "SP0700092", name: 'WOODEN FLANGE-36 * 2"C 12"' },
  { code: "SP0700099", name: 'WOODEN FLANGE-48 * 2.25"C 18"G4' },
  { code: "TXT:42×2", name: "WOODEN FLANGE-42 * 2" },
].map((i) => ({ ...i, ...parseFlange(i.name)! }));

// Drum BOM (wooden drum requirement tab): drum code → flange item; drums of one diameter × thickness share it.
const BOM: Record<string, string> = {
  "84×35×38×3+seg": "SP0700128", "43×15×23×2.25": "SP0700134", "43×15×28×2.25": "SP0700134", "62×25×32×3": "SP0700111",
  "48×20×28×2.25 RDSO": "SP0700099", "36×14×23×2": "SP0700092", "42×15×32×2": "TXT:42×2",
};
const line = (drum: string, drums: number, window: "card" | "plan", ref: string, readyBy = "2026-12-10"): NeedLine => ({ plant: "kgp", flange: BOM[drum], drums, perDrum: 2, readyBy, window, ref });

// Card 02-Dec Rev 1, 2–16 Dec: drums still to make (stock already taken by the card).
const CARD = [line("84×35×38×3+seg", 86, "card", "card"), line("43×15×23×2.25", 44, "card", "card"), line("43×15×28×2.25", 48, "card", "card"), line("62×25×32×3", 1, "card", "card"), line("48×20×28×2.25 RDSO", 0, "card", "card")];
// Known 17–31 Dec lines (ITEM WISE DRUM REQ MASTER, STD LENGTH).
const KNOWN = [line("43×15×28×2.25", 1, "plan", "P726Y-00157"), line("42×15×32×2", 85, "plan", "P726Y-00114"), line("36×14×23×2", 2, "plan", "P726Y-00162")];
const PL022 = line("43×15×28×2.25", 218, "plan", "PL-022 (1000 m)");

// Open requisitions (Drum Requirement sheet): #422 balance 4, #425 142, #430 290 (84×3); #431 200 (43×2.25). #412 is closed.
const OPEN: OpenReq[] = [
  { reqNo: 422, plant: "kgp", flange: "SP0700128", balance: 4 },
  { reqNo: 425, plant: "kgp", flange: "SP0700128", balance: 142 },
  { reqNo: 430, plant: "kgp", flange: "SP0700128", balance: 290 },
  { reqNo: 431, plant: "kgp", flange: "SP0700134", balance: 200 },
];
// Stock: card stock at Kharagpur; Poly Park has 2 of the 84×3 flange. 62×3: not in the stock sheet, taken as 0 (the guide: "Short 2"); 36×2: unknown.
const KGP_STOCK = (kgp43: number): Record<string, number | null | undefined> => ({ SP0700128: 0, SP0700134: kgp43, SP0700111: 0, SP0700099: 711, SP0700092: null, "TXT:42×2": 0 });
const stock = (kgp43: number): FlangeIn[] =>
  ITEMS.map((i) => ({
    code: i.code, name: i.name,
    stock: { kgp: KGP_STOCK(kgp43)[i.code] === undefined ? 0 : KGP_STOCK(kgp43)[i.code]!, dhulagori: i.code === "SP0700128" ? 2 : 0 },
  }));

const board = (kgp43: number, lines: NeedLine[]) => netFlanges("kgp", stock(kgp43), lines, OPEN, { today: "2026-12-02", settings: DEFAULT_SETTINGS });
const row = (rows: ReturnType<typeof board>, code: string) => rows.find((r) => r.code === code);

describe("flange matching (guide 4.3)", () => {
  it("reads flange names of the sheet, the ERP and the requisitions alike", () => {
    expect(flangeKey(parseFlange('WOODEN FLANGE-84 * 3+( 1 SEG)"C 32"')!)).toBe("84×3+1seg C32");
    expect(flangeKey(parseFlange('WOODEN FLANGE-43" * 2.25C 13"G4')!)).toBe("43×2.25 C13");
    expect(flangeKey(parseFlange("wooden flange-60x3x27c")!)).toBe("60×3 C27");
    expect(flangeKey(parseFlange("WOODEN FLANGE - 60 X 2 X C22+1 SEG")!)).toBe("60×2+1seg C22");
    expect(flangeKey(parseFlange("WOODEN FLANGE 48*2.25*C18")!)).toBe("48×2.25 C18");
    expect(parseFlange("MS FLANGE 1.5'' (12MM T)")).toBeNull();
  });
  it("matches by flange, not by drum: 43×15×23 and 43×15×28 need the same flange, C decides between 43×2.25 C13 and C16", () => {
    expect(matchFlange(parseFlange("WOODEN FLANGE 43*2.25*C13")!, ITEMS)).toBe("SP0700134");
    expect(matchFlange(drumFlange("DRUM - 43 X 15 X 23 X 2.25")!, ITEMS)).toBeNull(); // C unknown: two 43×2.25 flanges, so the BOM must say
    expect(matchFlange(drumFlange("84×35×38×3\"+ extra segment")!, ITEMS)).toBe("SP0700128");
  });
});

describe("Appendix B: Kharagpur flanges, 30 days (cards 02-Dec Rev 1)", () => {
  const base = board(230, [...CARD, ...KNOWN]);

  it("84×3 + 1 seg C32: 172 needed, 2 shifted from Poly Park, 170 to buy; 436 open – over-ordered by 266", () => {
    expect(row(base, "SP0700128")).toMatchObject({ need: 172, transferIn: 2, toBuy: 170, open: 436, purchase: 0, spare: 266, status: "Above plan" });
  });
  it("43×2.25 C13 (shared): card 184 + 2 firm = 186; stock 230 + #431 200 covers it with 244 spare (90 if stock is 76)", () => {
    expect(row(base, "SP0700134")).toMatchObject({ cardNeed: 184, planNeed: 2, need: 186, stock: 230, open: 200, purchase: 0, spare: 244 });
    expect(row(board(76, [...CARD, ...KNOWN]), "SP0700134")).toMatchObject({ need: 186, toBuy: 110, purchase: 0, spare: 90 });
  });
  it("43×2.25 C13 with PL-022 in full at 1000 m: need 622, short 192 (346 if stock is 76)", () => {
    expect(row(board(230, [...CARD, ...KNOWN, PL022]), "SP0700134")).toMatchObject({ need: 622, purchase: 192 });
    expect(row(board(76, [...CARD, ...KNOWN, PL022]), "SP0700134")).toMatchObject({ need: 622, purchase: 346 });
  });
  it("62×3: 2 needed, none open – short 2", () => {
    expect(row(base, "SP0700111")).toMatchObject({ need: 2, open: 0, purchase: 2 });
    expect(row(base, "SP0700111")!.status).toMatch(/^Short/);
  });
  it("42×2: 170 for P726Y-00114 (17–31 Dec), none open – short 170", () => {
    expect(row(base, "TXT:42×2")).toMatchObject({ cardNeed: 0, planNeed: 170, purchase: 170, refs: "P726Y-00114" });
  });
  it("36×2 C12: 4 for P726Y-00162, stock unknown", () => {
    expect(row(base, "SP0700092")).toMatchObject({ need: 4, status: "Stock unknown" });
  });
  it("48×20×28 RDSO: no drum to make (14 from stock) – nothing on the board", () => {
    expect(row(base, "SP0700099")).toBeUndefined();
  });
});
