import { crc32 } from "node:zlib";
import chromium from "@sparticuz/chromium";
import puppeteer, { type Browser } from "puppeteer-core";

// Card PDFs: headless Chrome prints the card page itself (its A4 landscape print CSS), so the PDF is the card as shown.
// CHROME_PATH = a local Chrome (Windows dev); unset = the serverless Chromium of @sparticuz/chromium (Vercel).
export const launchChrome = async () =>
  puppeteer.launch(
    process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, headless: true } : { args: chromium.args, executablePath: await chromium.executablePath(), headless: true },
  );

/** The page at `url` as PDF bytes; throws when the page does not answer 200. */
export async function printPdf(browser: Browser, url: string) {
  const page = await browser.newPage();
  try {
    const res = await page.goto(url, { waitUntil: "networkidle0", timeout: 45_000 });
    if (!res?.ok()) throw new Error(`Card page answered ${res?.status()}: ${url}`);
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await page.close();
  }
}

/** A zip of the files as stored (PDFs are compressed already); folders come from the "/" in the names. */
export function zip(files: { name: string; data: Uint8Array }[], at = new Date()) {
  const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
  const date = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const crc = crc32(f.data);
    // Shared fields of both headers: version 2.0, UTF-8 names (bit 11), stored (method 0), DOS time and date, sizes.
    const common = (b: Buffer, at: number) => {
      b.writeUInt16LE(20, at);
      b.writeUInt16LE(0x0800, at + 2);
      b.writeUInt16LE(0, at + 4);
      b.writeUInt16LE(time, at + 6);
      b.writeUInt16LE(date, at + 8);
      b.writeUInt32LE(crc, at + 10);
      b.writeUInt32LE(f.data.length, at + 14);
      b.writeUInt32LE(f.data.length, at + 18);
      b.writeUInt16LE(name.length, at + 22);
    };
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    common(local, 4);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0);
    dir.writeUInt16LE(20, 4);
    common(dir, 6);
    dir.writeUInt32LE(offset, 42);
    locals.push(local, name, Buffer.from(f.data));
    central.push(dir, name);
    offset += local.length + name.length + f.data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
