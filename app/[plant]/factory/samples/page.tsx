import Link from "next/link";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { SAMPLE_STAGES } from "@/lib/factory/sampling";
import { loadStageLots, lotOptions } from "@/lib/factory/sampling-data";
import { plantOf } from "@/lib/plant-request";
import { StartSampling } from "./_parts";

export const metadata = { title: "Factory · Cut-section" };
export const instant = false;

/** Lot list with "x of n sampled, y defective"; start sampling a lot at a stage. */
export default async function SamplesPage({ params, searchParams }: PageProps<"/[plant]/factory/samples">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [rows, lots, me] = await Promise.all([loadStageLots(db), lotOptions(db), factoryMe()]);
  const sp = await searchParams;
  const initialFilters = typeof sp.status === "string" ? { status: sp.status } : undefined;
  const columns: SortColumn[] = [
    { key: "id", label: "Sampling", kind: "text", href: `/${plant}/factory/samples` },
    { key: "lotNo", label: "Lot", kind: "text", filter: true },
    { key: "stage", label: "Stage", kind: "text", filter: true },
    { key: "standard", label: "Standard", kind: "text", filter: true },
    { key: "drums", label: "Drums (N)", kind: "number", format: "num" },
    { key: "sample", label: "To sample (n)", kind: "number", format: "num" },
    { key: "accept", label: "Defectives allowed", kind: "number", format: "num" },
    { key: "sampled", label: "Sampled", kind: "text" },
    { key: "defective", label: "Defective", kind: "number", format: "num" },
    { key: "status", label: "Status", kind: "text", filter: true, tones: { Accepted: "good", Rejected: "critical", Sampling: "warning" } },
    { key: "started", label: "Started", kind: "text" },
    { key: "startedBy", label: "By", kind: "text", filter: true },
  ];
  return (
    <FactoryShell plant={plant} page="/samples" title="Cut-section sampling" subtitle={<>Lot by lot, by the IS standard of the cable (XLPE: IS 7098-1, PVC: IS 1554-1), latest edition loaded. <Link href={`/${plant}/factory/samples/rules`} className="text-primary hover:underline">IS rules in use</Link></>}>
      <Panel id="start" title="Sample a lot" subtitle="The app reads n and the defectives allowed from the scale of sampling and picks the drums to cut at random." glyph="list">
        {!me ? <p className="text-label text-ink-2">Sign in to sample.</p> : me.can("samples") ? <StartSampling plant={plant} lots={lots} stages={SAMPLE_STAGES.map((s) => ({ key: s.key, label: s.label }))} /> : <p className="text-label text-ink-2">{NO_RIGHT("samples")}</p>}
      </Panel>
      <Panel id="lots" title="Lots" glyph="list">
        <SortTable key={JSON.stringify(initialFilters ?? {})} label="sampled lots" columns={columns} rows={rows} rowKey="id" initialFilters={initialFilters} defaultSort={{ key: "started", dir: "desc" }} empty="No lot sampled yet." />
      </Panel>
    </FactoryShell>
  );
}
