import { connection } from "next/server";
import { FactoryShell } from "@/components/factory/shell";
import { Panel } from "@/components/ui/panel";
import { dbFor } from "@/lib/db";
import { factoryMe } from "@/lib/factory/me";
import { NO_RIGHT } from "@/lib/factory/rights";
import { stageLabel } from "@/lib/factory/sampling";
import { plantOf } from "@/lib/plant-request";
import { CheckEdit } from "../_parts";

export const metadata = { title: "Factory · IS rules" };
export const instant = false;

/** The IS rule tables in use: scale of sampling and checks, per standard and edition. Users with the "rules" right edit limits here. */
export default async function RulesPage({ params }: PageProps<"/[plant]/factory/samples/rules">) {
  await connection();
  const plant = await plantOf(params);
  const db = dbFor(plant);
  const [scale, checks, me] = await Promise.all([
    db.isSampling.findMany({ orderBy: [{ standard: "asc" }, { edition: "desc" }, { lotFrom: "asc" }] }),
    db.isCheck.findMany({ orderBy: [{ standard: "asc" }, { edition: "desc" }, { seq: "asc" }] }),
    factoryMe(),
  ]);
  const mayEdit = !!me?.can("rules");
  const groups = [...new Set(scale.map((s) => `${s.standard}|${s.edition}`))];
  return (
    <FactoryShell plant={plant} page="/samples" title="IS rules in use" subtitle="Every reading keeps the edition it was judged against. Fixed limits marked '1988 value' are to be confirmed by QC against the plant's copies." back={{ href: `/${plant}/factory/samples`, label: "Cut-section" }}>
      {!mayEdit && groups.length > 0 && <p className="text-label text-ink-2">{NO_RIGHT("rules")}</p>}
      {groups.map((g) => {
        const [standard, edition] = g.split("|");
        return (
          <Panel key={g} id={g} title={`${standard}:${edition}`} glyph="list">
            <h3 className="mb-2 text-label font-medium">Scale of sampling (Appendix A, Table 9)</h3>
            <table className="mb-5 text-label">
              <thead>
                <tr className="text-caption text-ink-2">
                  <th className="pr-6 text-left font-normal">Drums in lot</th>
                  <th className="pr-6 text-right font-normal">Sample</th>
                  <th className="text-right font-normal">Defectives allowed</th>
                </tr>
              </thead>
              <tbody className="num">
                {scale
                  .filter((s) => s.standard === standard && s.edition === edition)
                  .map((s) => (
                    <tr key={s.lotFrom}>
                      <td className="pr-6">{s.lotTo === null ? `${s.lotFrom} and above` : `${s.lotFrom}–${s.lotTo}`}</td>
                      <td className="pr-6 text-right">{s.sample}</td>
                      <td className="text-right">{s.accept}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            <h3 className="mb-2 text-label font-medium">Checks on the cut sample</h3>
            <ul className="divide-y divide-line-2">
              {checks
                .filter((c) => c.standard === standard && c.edition === edition)
                .map((c) => (
                  <li key={c.id} className="grid gap-2 py-2 text-label lg:grid-cols-[10rem_1fr_auto]">
                    <span className="text-ink-2">{stageLabel(c.stage)}</span>
                    <span>
                      {c.name}
                      {c.onlyFor ? ` (${c.onlyFor})` : ""} · {c.kind === "ok" ? "Pass / Fail" : `${c.kind === "min" ? "at least" : "at most"} ${c.limit ?? "per lot"}${c.unit ? ` ${c.unit}` : ""}`}
                      {!c.active && " · not in use"}
                      {c.note && <span className="block text-caption text-ink-2">{c.note}</span>}
                    </span>
                    {mayEdit && c.kind !== "ok" && <CheckEdit id={c.id} limit={c.limit} active={c.active} />}
                  </li>
                ))}
            </ul>
          </Panel>
        );
      })}
      {!groups.length && (
        <Panel id="none" title="No rules" glyph="list">
          <p className="text-label text-ink-2">No IS rules are loaded yet (the migration seeds the 1988 editions).</p>
        </Panel>
      )}
    </FactoryShell>
  );
}
