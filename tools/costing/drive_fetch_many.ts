// Read-only: download many Drive files (xlsx) the service account can see, in one process.
// Usage: drive_fetch_many.ts <listFile: "fileId docket" per line> <outDir>
import { google } from "googleapis";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const auth = new google.auth.JWT({
  email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
  key: process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\n/g, "\n"),
  scopes: ["https://www.googleapis.com/auth/drive.readonly"],
});
const drive = google.drive({ version: "v3", auth });
const [list, outDir] = process.argv.slice(2);
const ids = readFileSync(list, "utf8").split(/\r?\n/).map((l) => l.split(" ")[0]).filter(Boolean);
(async () => {
  const meta: Record<string, unknown> = {};
  await Promise.all(Array.from({ length: 6 }, async (_, w) => {
    for (let i = w; i < ids.length; i += 6) {
      const id = ids[i], out = `${outDir}/${id}.xlsx`;
      try {
        const m = await drive.files.get({ fileId: id, fields: "name,mimeType,modifiedTime", supportsAllDrives: true });
        meta[id] = m.data;
        if (existsSync(out)) continue;
        const r = m.data.mimeType === "application/vnd.google-apps.spreadsheet"
          ? await drive.files.export({ fileId: id, mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }, { responseType: "arraybuffer" })
          : await drive.files.get({ fileId: id, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer" });
        writeFileSync(out, Buffer.from(r.data as ArrayBuffer));
      } catch (e) { meta[id] = { error: String((e as Error).message) }; }
    }
  }));
  writeFileSync(`${outDir}/_meta.json`, JSON.stringify(meta, null, 1));
  console.log(Object.keys(meta).length, "checked");
})();
