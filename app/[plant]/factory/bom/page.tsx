import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel, Stat } from "@/components/ui/panel";
import { SortTable, type SortColumn } from "@/components/ui/sort-table";
import { bomFlags } from "@/lib/factory/bom-check";
import { loadBomChecks } from "@/lib/factory/bom-data";
import { dbFor } from "@/lib/db";
import { int } from "@/lib/format";
import { plantOf } from "@/lib/plant-request";

export const metadata = { title: "Factory · BOM: MC stage to production" };
export const instant = false;

/** The BOM fixed at MC stage (non-chain) against what each production order is made with (chain BOMs), with flags. */
export default async function BomPage({ params, searchParams }: PageProps<"/[plant]/factory/bom">) {
  await connection();
  const plant = await plantOf(params);
  const sp = await searchParams;
  const db = dbFor(plant);
  const [checks, changes] = await Promise.all([loadBomChecks(db), db.mcBomChange.findMany({ orderBy: { at: "desc" } })]);
  const rows = checks.map((c) => {
    const flags = bomFlags(c, changes.filter((x) => x.contractNo === c.contractNo && x.itemCode === c.fgItemCode));
    const flag = flags.some((f) => f.tone === "critical") ? "Critical" : flags.length ? "Check" : "OK";
    return {
      key: c.prodOrder, prodOrder: c.prodOrder, contract: c.contractNo ?? "", item: c.fgItemCode ?? "", flag, chain: c.chain,
      mcBom: c.mcBom ?? "", orderChain: c.orderChain ?? "", mcKg: c.mcKg || null, prodKg: c.prodKg || null, diffPct: c.diffPct,
      drum: [c.drumCode, c.packingM ? `${c.packingM} m` : null].filter(Boolean).join(" · "), flags: flags.map((f) => f.text).join(" | "),
    };
  });
  const columns: SortColumn[] = [
    { key: "prodOrder", label: "Production order", kind: "text", href: `/${plant}/factory/orders`, },
    { key: "flag", label: "Flag", kind: "text", filter: true, tones: { Critical: "critical", Check: "warning", OK: "good" } },
    { key: "chain", label: "Chain BOM", kind: "text", filter: true, tones: { Matches: "good", "Different chain BOM": "critical", "No chain BOM mapped": "warning", "No MC BOM": "warning" } },
    { key: "contract", label: "Contract", kind: "text" },
    { key: "item", label: "FG item", kind: "text" },
    { key: "mcBom", label: "MC BOM (non-chain)", kind: "text" },
    { key: "orderChain", label: "Order's chain BOM", kind: "text" },
    { key: "mcKg", label: "MC kg / unit", kind: "number", format: "num" },
    { key: "prodKg", label: "Production kg / unit", kind: "number", format: "num" },
    { key: "diffPct", label: "Weight change %", kind: "number", format: "num" },
    { key: "drum", label: "Drum · packing", kind: "text" },
    { key: "flags", label: "What to look at", kind: "text" },
  ];
  const initialFilters = typeof sp.flag === "string" ? { flag: sp.flag } : undefined;
  return (
    <FactoryShell plant={plant} page="/bom" title="BOM: MC stage to production" subtitle="The non-chain BOM fixed at MC stage (BOM sheet) against the chain BOMs each production order is made with, rolled up per unit of the cable.">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-panel border border-line-2 bg-surface p-5 sm:grid-cols-4">
        <Stat label="Orders checked" value={int(rows.length)} />
        <Stat label="Different chain BOM" value={int(checks.filter((c) => c.chain === "Different chain BOM").length)} tone="critical" />
        <Stat label="Weight more than MC BOM" value={int(checks.filter((c) => c.changed.some((m) => m.diff > 0)).length)} tone="critical" />
        <Stat label="MC BOM / drum / packing changes logged" value={int(changes.length)} tone={changes.length ? "warning" : undefined} />
      </div>
      <Panel id="orders" title="Production orders" subtitle="Weights in kg per unit of the cable. A material counts as moved when it changes by more than 2 %." glyph="list">
        <SortTable key={JSON.stringify(initialFilters ?? {})} label="BOM checks" columns={columns} rows={rows} rowKey="key" initialFilters={initialFilters} defaultSort={{ key: "flag", dir: "asc" }} empty="No production order to check." />
      </Panel>
      <Panel id="changes" title="Changes in the MC-stage BOM" subtitle="Seen between two copies of the BOM sheet: BOM, drum or packing length." glyph="list">
        <SortTable
          label="MC BOM changes"
          columns={[
            { key: "at", label: "Seen", kind: "text" },
            { key: "contractNo", label: "Contract", kind: "text" },
            { key: "itemCode", label: "Item", kind: "text" },
            { key: "field", label: "What", kind: "text", filter: true },
            { key: "oldValue", label: "Was", kind: "text" },
            { key: "newValue", label: "Now", kind: "text" },
          ]}
          rows={changes.map((c) => ({ key: String(c.id), at: c.at.toISOString().slice(0, 10), contractNo: c.contractNo, itemCode: c.itemCode, field: c.field, oldValue: c.oldValue ?? "", newValue: c.newValue ?? "" }))}
          rowKey="key"
          defaultSort={{ key: "at", dir: "desc" }}
          empty="No change seen yet. Changes are logged from the next copy on."
        />
      </Panel>
    </FactoryShell>
  );
}
