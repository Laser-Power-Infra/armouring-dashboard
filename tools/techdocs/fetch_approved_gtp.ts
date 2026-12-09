// TECH-DOCS master: download (read-only) the approved-GTP attachments listed in <OUT>/_work/approved_gtp_wanted.json
// into <OUT>/_work/approved_gtp/<fileId>.<ext> - a local cache on this PC. Already-downloaded files are skipped.
// Usage: npx tsx --env-file=.env.local tools/techdocs/fetch_approved_gtp.ts "<LPI_Tech_Master folder>"
import { google } from "googleapis";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/msword": "doc",
  "image/jpeg": "jpg",
  "image/png": "png",
};

async function main() {
  const out = process.argv[2];
  const dir = join(out, "_work", "approved_gtp");
  mkdirSync(dir, { recursive: true });
  const ids: string[] = JSON.parse(readFileSync(join(out, "_work", "approved_gtp_wanted.json"), "utf8"));
  const have = new Set(readdirSync(dir).map((f) => f.split(".")[0]));
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n");
  const auth = new google.auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/drive.readonly"] });
  const drive = google.drive({ version: "v3", auth });
  let ok = 0, fail = 0;
  const queue = ids.filter((id) => !have.has(id));
  async function one(id: string) {
    try {
      const m = await drive.files.get({ fileId: id, fields: "name,mimeType,modifiedTime", supportsAllDrives: true });
      const mt = m.data.mimeType ?? "";
      let data: ArrayBuffer;
      let ext = EXT[mt];
      if (mt === "application/vnd.google-apps.spreadsheet") {
        data = (await drive.files.export({ fileId: id, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }, { responseType: "arraybuffer" })).data as ArrayBuffer;
        ext = "xlsx";
      } else if (mt === "application/vnd.google-apps.document") {
        data = (await drive.files.export({ fileId: id, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, { responseType: "arraybuffer" })).data as ArrayBuffer;
        ext = "docx";
      } else {
        data = (await drive.files.get({ fileId: id, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer" })).data as ArrayBuffer;
        ext ??= (m.data.name ?? "").split(".").pop()?.toLowerCase() || "bin";
      }
      writeFileSync(join(dir, `${id}.${ext}`), Buffer.from(data));
      writeFileSync(join(dir, `${id}.json`), JSON.stringify(m.data));
      ok++;
    } catch (e) {
      fail++;
      writeFileSync(join(dir, `${id}.json`), JSON.stringify({ error: String((e as Error)?.message ?? e).slice(0, 300) }));
    }
  }
  for (let i = 0; i < queue.length; i += 6) await Promise.all(queue.slice(i, i + 6).map(one));
  console.log(`approved GTP attachments: ${ok} downloaded, ${fail} failed, ${ids.length - queue.length} already cached`);
}
main().catch((e) => { console.error(String(e?.message ?? e)); process.exit(1); });
// existsSync kept for callers that pre-check the folder
void existsSync;
