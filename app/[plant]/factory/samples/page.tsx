import Link from "next/link";
import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { buttonClass } from "@/components/ui/button";
import { ServerTable } from "@/components/table/server-table";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { SAMPLE_STAGES } from "@/lib/factory/sampling";
import { lotOptions } from "@/lib/factory/sampling-data";
import { plantOf } from "@/lib/plant-request";
import { StartSampling } from "./_parts";

export const metadata = { title: "Factory · Cut-section" };
export const instant = false;

/** Lot list with "x of n sampled, y defective"; start sampling a lot at a stage. */
export default async function SamplesPage({ params, searchParams }: PageProps<"/[plant]/factory/samples">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [lots, me] = await Promise.all([lotOptions(db), factoryMe()]);
  const sp = await searchParams;
  const initialFilters = typeof sp.status === "string" ? { status: [sp.status] } : undefined;
  return (
    <FactoryShell plant={plant} page="/samples" title="Cut-section sampling" subtitle="Lot by lot, by the IS standard of the cable (XLPE: IS 7098-1, PVC: IS 1554-1), latest edition loaded. The app reads n and the defectives allowed from the scale of sampling and picks the drums to cut at random."
      actions={
        <Link href={`/${plant}/factory/samples/rules`} className={buttonClass()}>
          IS rules
        </Link>
      }
    >
      <Panel id="start" title="Sample a lot">
        {!me ? <p className="text-label text-ink-2">Sign in to sample.</p> : me.can("samples") ? <StartSampling plant={plant} lots={lots} stages={SAMPLE_STAGES.map((s) => ({ key: s.key, label: s.label }))} /> : <p className="text-label text-ink-2">{NO_RIGHT("samples")}</p>}
      </Panel>
      <Panel id="lots" title="Lots">
        <ServerTable name="factory-samples" machineCode={plant.toUpperCase()} initialFilters={initialFilters} />
      </Panel>
    </FactoryShell>
  );
}
