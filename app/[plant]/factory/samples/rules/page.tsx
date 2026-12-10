import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { ServerTable, tableProps } from "@/components/table/server-table";
import { plantOf } from "@/lib/plant-request";
import { CheckTable } from "./_table";

export const metadata = { title: "Factory · IS rules" };
export const instant = false;

/** The IS rule tables in use: scale of sampling and checks, per standard and edition. Users with the "rules" right edit limits here. */
export default async function RulesPage({ params }: PageProps<"/[plant]/factory/samples/rules">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [scale, me] = await Promise.all([
    db.isSampling.findMany({ orderBy: [{ standard: "asc" }, { edition: "desc" }, { lotFrom: "asc" }], select: { standard: true, edition: true } }),
    factoryMe(),
  ]);
  const mayEdit = !!me?.can("rules");
  const groups = [...new Set(scale.map((s) => `${s.standard}|${s.edition}`))];
  return (
    <FactoryShell plant={plant} page="/samples" title="IS rules in use" subtitle="Every reading keeps the edition it was judged against. Fixed limits marked '1988 value' are to be confirmed by QC against the plant's copies." back={{ href: `/${plant}/factory/samples`, label: "Cut-section" }}>
      {!mayEdit && groups.length > 0 && <p className="text-label text-ink-2">{NO_RIGHT("rules")}</p>}
      {await Promise.all(groups.map(async (g) => {
        const [standard, edition] = g.split("|");
        return (
          <Panel key={g} id={g} title={`${standard}:${edition}`} glyph="list">
            <h3 className="mb-2 text-label font-medium">Scale of sampling (Appendix A, Table 9)</h3>
            <div className="mb-5">
              <ServerTable name="factory-is-scale" machineCode={plant.toUpperCase()} scopeKey={g} />
            </div>
            <h3 className="mb-2 text-label font-medium">Checks on the cut sample</h3>
            <CheckTable table={await tableProps({ name: "factory-is-checks", machineCode: plant.toUpperCase(), scopeKey: g })} mayEdit={mayEdit} />
          </Panel>
        );
      }))}
      {!groups.length && (
        <Panel id="none" title="No rules" glyph="list">
          <p className="text-label text-ink-2">No IS rules are loaded yet (the migration seeds the 1988 editions).</p>
        </Panel>
      )}
    </FactoryShell>
  );
}
