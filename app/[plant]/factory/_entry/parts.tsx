"use client";

import { upload } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import type { Item } from "@/lib/factory/items";
import type { CoilDraft } from "@/lib/factory/ocr";
import type { Point } from "@/lib/factory/points";
import { addPhotos, discardPhoto, linkLineItem, readEntry, recheckBobbins, removeEntry, saveCoil, saveReceipt, searchItems } from "./actions";

type Photo = { id: number; name: string };
const MAX_SIDE = 2000;

/** The phone's photo made smaller (and JPEG) before upload: quicker on a weak signal and well within the reader's limit. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * k);
    canvas.height = Math.round(bmp.height * k);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("no image"))), "image/jpeg", 0.85));
  } catch {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
    throw new Error(`${file.name} is not a photo this phone can open.`);
  }
}

/** Take or pick photos, see them, drop one. Uploads go straight to the store; the server then records them. */
function PhotoStrip({ plant, point, photos, setPhotos }: { plant: string; point: Point; photos: Photo[]; setPhotos: (f: (p: Photo[]) => Photo[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      const stored = [];
      for (const f of [...files].slice(0, 8 - photos.length)) {
        const blob = await shrink(f);
        const name = f.name.replace(/\.[^.]+$/, "") || "photo";
        const r = await upload(`factory/${plant}/${point}/${name.replace(/[^\w-]+/g, "_").slice(0, 60)}.jpg`, blob, { access: "private", handleUploadUrl: "/api/factory/photo-upload", contentType: blob.type || "image/jpeg" });
        stored.push({ pathname: r.pathname, name: f.name });
      }
      const res = await addPhotos(point, stored);
      if (!res.ok) setError(res.error);
      else setPhotos((p) => [...p, ...res.photos]);
    } catch (e) {
      setError((e as Error).message || "The photo could not be uploaded.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {photos.map((p) => (
          <figure key={p.id} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- private photo through the app's own route */}
            <img src={`/api/factory/photo/${p.id}?plant=${plant}`} alt={p.name} className="h-24 w-24 rounded-control border border-line-2 object-cover" />
            <button
              type="button"
              aria-label={`Drop ${p.name}`}
              className="absolute right-1 top-1 rounded-full bg-surface px-1.5 text-label text-ink shadow"
              onClick={async () => {
                const why = await discardPhoto(p.id);
                if (why) setError(why);
                else setPhotos((x) => x.filter((y) => y.id !== p.id));
              }}
            >
              ×
            </button>
          </figure>
        ))}
      </div>
      <input ref={input} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => add(e.target.files)} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => input.current?.click()} loading={busy} disabled={photos.length >= 8}>
          {photos.length ? "Add another photo" : "Take or choose photos"}
        </Button>
        <span className="text-caption text-ink-2">{photos.length} of 8 photos</span>
      </div>
      {error && <p role="alert" className="text-label text-critical">{error}</p>}
    </div>
  );
}

const Unsure = ({ on, children }: { on: boolean; children: ReactNode }) => <div className={on ? "rounded-control bg-warning-bg p-1 ring-1 ring-warning" : ""}>{children}</div>;
const num = (s: string) => (s.trim() === "" ? null : Number(s));
const txt = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

type Line = { itemText: string; itemCode: string; itemName: string; qty: string; unit: string; weightKg: string; lotNo: string; drumCode: string; unsure: string[] };
const emptyLine = (): Line => ({ itemText: "", itemCode: "", itemName: "", qty: "", unit: "", weightKg: "", lotNo: "", drumCode: "", unsure: [] });

/** Material in: photos → Read photos → check the draft → Save. The reader only fills the form; a person saves it. */
export function ReceiptEntry({ plant, point, pending }: { plant: string; point: "material_external" | "material_inhouse"; pending: Photo[] }) {
  const inhouse = point === "material_inhouse";
  const router = useRouter();
  const [photos, setPhotos] = useState<Photo[]>(pending);
  const [head, setHead] = useState({ source: inhouse ? "inhouse" : "", party: "", docNo: "", docDate: "", note: "" });
  const [unsure, setUnsure] = useState<string[]>([]);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [msg, setMsg] = useState<{ error?: string; done?: string; info?: string }>({});
  const [reading, startRead] = useTransition();
  const [saving, startSave] = useTransition();
  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const read = () =>
    startRead(async () => {
      setMsg({});
      const r = await readEntry(point, photos.map((p) => p.id));
      if (!r.ok) return setMsg({ error: r.error });
      const d = r.receipt!;
      setHead((h) => ({ ...h, party: d.party ?? h.party, docNo: d.docNo ?? h.docNo, docDate: d.docDate ?? h.docDate }));
      setUnsure(d.unsure);
      setLines(
        d.lines.length
          ? d.lines.map((l) => ({ itemText: l.itemText ?? "", itemCode: l.match?.code ?? l.itemCode ?? "", itemName: l.match ? `${l.match.name} (${l.match.by === "code" ? "printed code" : "matched by name"})` : "", qty: txt(l.qty), unit: l.unit ?? "", weightKg: txt(l.weightKg), lotNo: l.lotNo ?? "", drumCode: l.drumCode ?? "", unsure: l.unsure }))
          : [emptyLine()],
      );
      setMsg({ info: `Read. Check every field, above all the ones marked yellow, then save.${d.note ? ` Note from the reader: ${d.note}` : ""}` });
    });

  const save = () =>
    startSave(async () => {
      setMsg({});
      const r = await saveReceipt(point, {
        ...head,
        docDate: head.docDate || null,
        note: head.note || null,
        photoIds: photos.map((p) => p.id),
        lines: lines.map((l) => ({ itemText: l.itemText, itemCode: l.itemCode || null, qty: num(l.qty), unit: l.unit || null, weightKg: num(l.weightKg), lotNo: l.lotNo || null, drumCode: l.drumCode || null })),
      });
      if (!r.ok) return setMsg({ error: r.error });
      setPhotos([]);
      setHead({ source: inhouse ? "inhouse" : "", party: "", docNo: "", docDate: "", note: "" });
      setLines([emptyLine()]);
      setUnsure([]);
      setMsg({ done: `Saved as receipt ${r.id}.` });
      router.refresh();
    });

  return (
    <form className="space-y-5" onSubmit={(e) => (e.preventDefault(), save())}>
      <PhotoStrip plant={plant} point={point} photos={photos} setPhotos={setPhotos} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={read} loading={reading} disabled={!photos.length}>
          Read photos
        </Button>
        <span className="text-caption text-ink-2">Or type the entry yourself; the photos are kept either way.</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {!inhouse && (
          <Field label="Came from">
            <Select value={head.source} onChange={(e) => setHead({ ...head, source: e.target.value })} className="w-full" required>
              <option value="">Choose</option>
              <option value="intercompany">Intercompany (sister company)</option>
              <option value="bought">Bought (supplier)</option>
            </Select>
          </Field>
        )}
        <Unsure on={unsure.includes("party")}>
          <Field label={inhouse ? "From unit" : "Sent by"}>
            <Input value={head.party} onChange={(e) => setHead({ ...head, party: e.target.value })} required maxLength={200} />
          </Field>
        </Unsure>
        <Unsure on={unsure.includes("docNo")}>
          <Field label={inhouse ? "Transfer slip no." : "Invoice / challan no."}>
            <Input value={head.docNo} onChange={(e) => setHead({ ...head, docNo: e.target.value })} required maxLength={80} />
          </Field>
        </Unsure>
        <Unsure on={unsure.includes("docDate")}>
          <Field label="Document date">
            <Input type="date" value={head.docDate} onChange={(e) => setHead({ ...head, docDate: e.target.value })} />
          </Field>
        </Unsure>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-label font-medium text-ink">Material lines</legend>
        {lines.map((l, i) => (
          <div key={i} className="grid gap-3 rounded-control border border-line-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
            <Unsure on={l.unsure.includes("itemText")}>
              <Field label={`Line ${i + 1}: material as written`}>
                <Input value={l.itemText} onChange={(e) => setLine(i, { itemText: e.target.value })} maxLength={200} />
              </Field>
            </Unsure>
            <ItemPick value={l.itemCode} name={l.itemName} onPick={(code, name) => setLine(i, { itemCode: code, itemName: name })} seed={l.itemText} />
            <Unsure on={l.unsure.includes("qty")}>
              <Field label="Qty and unit">
                <div className="flex gap-2">
                  <Input inputMode="decimal" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} className="w-24" />
                  <Input value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} className="w-20" placeholder="unit" maxLength={20} />
                </div>
              </Field>
            </Unsure>
            <Unsure on={l.unsure.includes("weightKg")}>
              <Field label="Net weight (kg)">
                <Input inputMode="decimal" value={l.weightKg} onChange={(e) => setLine(i, { weightKg: e.target.value })} />
              </Field>
            </Unsure>
            <Unsure on={l.unsure.includes("lotNo")}>
              <Field label="Coil / lot / batch no.">
                <Input value={l.lotNo} onChange={(e) => setLine(i, { lotNo: e.target.value })} maxLength={80} />
              </Field>
            </Unsure>
            {inhouse && (
              <Unsure on={l.unsure.includes("drumCode")}>
                <Field label="Drum code (drums only)">
                  <Input value={l.drumCode} onChange={(e) => setLine(i, { drumCode: e.target.value })} maxLength={40} />
                </Field>
              </Unsure>
            )}
            <div className="flex items-end">
              <Button type="button" variant="quiet" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : [emptyLine()]))}>
                Remove line
              </Button>
            </div>
          </div>
        ))}
        <Button type="button" onClick={() => setLines((ls) => [...ls, emptyLine()])}>
          Add a line
        </Button>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={saving}>
          Save receipt
        </Button>
        {msg.error && <span role="alert" className="text-label text-critical">{msg.error}</span>}
        {msg.info && <span role="status" className="text-label text-ink-2">{msg.info}</span>}
        {msg.done && <span role="status" className="text-label text-good">{msg.done}</span>}
      </div>
    </form>
  );
}

/** Choose the ERP item: type words or a code, pick from what the item master finds. Empty = left for Not linked. */
function ItemPick({ value, name, onPick, seed }: { value: string; name: string; onPick: (code: string, name: string) => void; seed: string }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Item[] | null>(null);
  const [busy, start] = useTransition();
  const find = (text: string) => start(async () => setFound(await searchItems(text)));
  return (
    <Field label="ERP item">
      <div className="space-y-1">
        {value ? (
          <p className="text-label text-ink">
            <span className="num font-medium">{value}</span> {name}{" "}
            <button type="button" className="text-primary hover:underline" onClick={() => onPick("", "")}>
              change
            </button>
          </p>
        ) : (
          <>
            <div className="flex gap-2">
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={seed ? "Search the item master" : "Code or words"} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), find(q || seed))} />
              <Button type="button" onClick={() => find(q || seed)} loading={busy}>
                Find
              </Button>
            </div>
            {found && (
              <ul className="max-h-48 overflow-y-auto rounded-control border border-line-2">
                {found.length ? (
                  found.map((it) => (
                    <li key={it.code}>
                      <button type="button" className="w-full px-2 py-1.5 text-left text-label hover:bg-ground" onClick={() => (onPick(it.code, it.name), setFound(null))}>
                        <span className="num font-medium">{it.code}</span> {it.name} {it.unit ? `(${it.unit})` : ""}
                      </button>
                    </li>
                  ))
                ) : (
                  <li className="px-2 py-1.5 text-label text-ink-2">Nothing found. Try fewer words, or leave it: it goes to Not linked.</li>
                )}
              </ul>
            )}
          </>
        )}
      </div>
    </Field>
  );
}

/** The Not linked fix on a receipt page: set the ERP item of one saved line. */
export function LineItemFix({ lineId, code, name, seed }: { lineId: number; code: string | null; name: string | null; seed: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  return (
    <div className="space-y-1">
      <ItemPick
        value={code ?? ""}
        name={name ?? ""}
        seed={seed}
        onPick={(c) =>
          start(async () => {
            const why = await linkLineItem(lineId, c || null);
            setError(why);
            if (!why) router.refresh();
          })
        }
      />
      {error && <p role="alert" className="text-label text-critical">{error}</p>}
    </div>
  );
}

type Bob = { bobbinNo: string; weightKg: string; unsure: string[] };

/** Steel coil to bobbin: photos of the coil tag and bobbins → Read photos → check → Save. Lots come from the Bobbin Log. */
export function CoilEntry({ plant, pending }: { plant: string; pending: Photo[] }) {
  const router = useRouter();
  const [photos, setPhotos] = useState<Photo[]>(pending);
  const [coil, setCoil] = useState({ coilNo: "", heatNo: "", weightKg: "", itemText: "" });
  const [unsure, setUnsure] = useState<string[]>([]);
  const [bobbins, setBobbins] = useState<Bob[]>([{ bobbinNo: "", weightKg: "", unsure: [] }]);
  const [msg, setMsg] = useState<{ error?: string; done?: string; info?: string }>({});
  const [reading, startRead] = useTransition();
  const [saving, startSave] = useTransition();

  const read = () =>
    startRead(async () => {
      setMsg({});
      const r = await readEntry("steel_bobbin", photos.map((p) => p.id));
      if (!r.ok) return setMsg({ error: r.error });
      const d = r.coil as CoilDraft;
      setCoil({ coilNo: d.coilNo ?? "", heatNo: d.heatNo ?? "", weightKg: txt(d.weightKg), itemText: d.itemText ?? "" });
      setUnsure(d.unsure);
      setBobbins(d.bobbins.length ? d.bobbins.map((b) => ({ bobbinNo: b.bobbinNo ?? "", weightKg: txt(b.weightKg), unsure: b.unsure })) : [{ bobbinNo: "", weightKg: "", unsure: [] }]);
      setMsg({ info: `Read. Check every field, above all the ones marked yellow, then save.${d.note ? ` Note from the reader: ${d.note}` : ""}` });
    });

  const save = () =>
    startSave(async () => {
      setMsg({});
      const r = await saveCoil({ coilNo: coil.coilNo, heatNo: coil.heatNo || null, weightKg: num(coil.weightKg), itemText: coil.itemText || null, photoIds: photos.map((p) => p.id), bobbins: bobbins.map((b) => ({ bobbinNo: b.bobbinNo, weightKg: num(b.weightKg) })) });
      if (!r.ok) return setMsg({ error: r.error });
      setPhotos([]);
      setCoil({ coilNo: "", heatNo: "", weightKg: "", itemText: "" });
      setBobbins([{ bobbinNo: "", weightKg: "", unsure: [] }]);
      setUnsure([]);
      setMsg({ done: `Saved as coil ${r.id}.` });
      router.refresh();
    });

  const setBob = (i: number, patch: Partial<Bob>) => setBobbins((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  return (
    <form className="space-y-5" onSubmit={(e) => (e.preventDefault(), save())}>
      <PhotoStrip plant={plant} point="steel_bobbin" photos={photos} setPhotos={setPhotos} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={read} loading={reading} disabled={!photos.length}>
          Read photos
        </Button>
        <span className="text-caption text-ink-2">Or type the entry yourself; the photos are kept either way.</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Unsure on={unsure.includes("coilNo")}>
          <Field label="Coil no.">
            <Input value={coil.coilNo} onChange={(e) => setCoil({ ...coil, coilNo: e.target.value })} required maxLength={80} />
          </Field>
        </Unsure>
        <Unsure on={unsure.includes("heatNo")}>
          <Field label="Heat / lot no.">
            <Input value={coil.heatNo} onChange={(e) => setCoil({ ...coil, heatNo: e.target.value })} maxLength={80} />
          </Field>
        </Unsure>
        <Unsure on={unsure.includes("weightKg")}>
          <Field label="Coil weight (kg)">
            <Input inputMode="decimal" value={coil.weightKg} onChange={(e) => setCoil({ ...coil, weightKg: e.target.value })} />
          </Field>
        </Unsure>
        <Unsure on={unsure.includes("itemText")}>
          <Field label="Strip / wire size">
            <Input value={coil.itemText} onChange={(e) => setCoil({ ...coil, itemText: e.target.value })} maxLength={200} />
          </Field>
        </Unsure>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-label font-medium text-ink">Bobbins wound from it</legend>
        {bobbins.map((b, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3">
            <Unsure on={b.unsure.includes("bobbinNo")}>
              <Field label={`Bobbin ${i + 1} no.`}>
                <Input value={b.bobbinNo} onChange={(e) => setBob(i, { bobbinNo: e.target.value })} maxLength={40} className="w-36" />
              </Field>
            </Unsure>
            <Unsure on={b.unsure.includes("weightKg")}>
              <Field label="Weight (kg)">
                <Input inputMode="decimal" value={b.weightKg} onChange={(e) => setBob(i, { weightKg: e.target.value })} className="w-28" />
              </Field>
            </Unsure>
            <Button type="button" variant="quiet" onClick={() => setBobbins((bs) => (bs.length > 1 ? bs.filter((_, j) => j !== i) : [{ bobbinNo: "", weightKg: "", unsure: [] }]))}>
              Remove
            </Button>
          </div>
        ))}
        <Button type="button" onClick={() => setBobbins((bs) => [...bs, { bobbinNo: "", weightKg: "", unsure: [] }])}>
          Add a bobbin
        </Button>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={saving}>
          Save coil
        </Button>
        {msg.error && <span role="alert" className="text-label text-critical">{msg.error}</span>}
        {msg.info && <span role="status" className="text-label text-ink-2">{msg.info}</span>}
        {msg.done && <span role="status" className="text-label text-good">{msg.done}</span>}
      </div>
    </form>
  );
}

/** Two steps, no browser dialog: Remove, then Yes, remove. */
export function RemoveEntry({ kind, id, back }: { kind: "receipt" | "coil"; id: number; back: string }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!ask) return <Button variant="quiet" onClick={() => setAsk(true)}>Remove this {kind}</Button>;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="text-label text-ink">Remove it and its photos?</span>
      <Button
        variant="primary"
        loading={pending}
        onClick={() =>
          start(async () => {
            const why = await removeEntry(kind, id);
            if (why) return setError(why);
            router.push(back);
          })
        }
      >
        Yes, remove
      </Button>
      <Button variant="quiet" onClick={() => setAsk(false)}>
        Keep
      </Button>
      {error && <span role="alert" className="text-label text-critical">{error}</span>}
    </span>
  );
}

export function RecheckBobbins() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-wrap items-center gap-3">
      <Button
        loading={pending}
        onClick={() =>
          start(async () => {
            const r = await recheckBobbins();
            setMsg("found" in r ? `${r.sheet} ${r.found} bobbin(s) found in the Bobbin Log.`.trim() : r.error);
            router.refresh();
          })
        }
      >
        Look in the Bobbin Log again
      </Button>
      {msg && <span role="status" className="text-label text-ink-2">{msg}</span>}
    </span>
  );
}
