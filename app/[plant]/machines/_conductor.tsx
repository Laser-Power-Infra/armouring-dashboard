// Poly Park conductor machine rules (MD, 09-Dec-26): the rule set in force, its versions, and the machine or code of
// every open conductor job. Read from the plant's own tables; Kharagpur conductor rules are not shown or changed here.
import { dbFor } from "@/lib/db";
import { conductorRuleVersions, latestConductorRules, loadConductorJobs, routeJobs, CODES } from "@/lib/dhulagori/conductor-rules";
import { Panel, Badge, Table } from "@/components/dhulagori/ui";

const range = (lo: number | null, hi: number | null, unit: string) => (lo === null && hi === null ? "Any" : lo === null ? `≤ ${hi} ${unit}` : hi === null ? `≥ ${lo} ${unit}` : `${lo} – ${hi} ${unit}`);
const type = (t: string) => (t === "ANY" ? "Any" : t.replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()));

export async function ConductorRules() {
  const db = dbFor("dhulagori");
  const set = await latestConductorRules(db);
  const [versions, stored] = await Promise.all([conductorRuleVersions(db), loadConductorJobs(db)]);
  const routed = stored ? routeJobs(stored.jobs, set) : [];
  const counts = Map.groupBy(routed, (j) => j.machine ?? j.code ?? "–");

  return (
    <>
      <Panel
        title={`Conductor machine rules · version ${set.version}`}
        subtitle={`Approved by ${set.approvedBy} on ${set.approvedOn}. ${set.note} A change is saved as a new version with its date and "approved by MD"; old versions are kept.`}
      >
        <Table head={["Machine", "Priority", "Item type", "Strands", "Size", "When"]}>
          {set.rules.map((r, i) => (
            <tr key={i}>
              <td className="font-medium">{r.machine}</td>
              <td className="num">{r.priority}</td>
              <td>{r.item_type.map(type).join(", ")}</td>
              <td className="num">{range(r.strands_min, r.strands_max, "")}</td>
              <td className="num">{range(r.sqmm_min, r.sqmm_max, "sq mm")}</td>
              <td>{r.condition === "always" ? "Always" : "Only when MST-1 has no priority 1 job waiting"}</td>
            </tr>
          ))}
        </Table>
        <div className="mt-4 grid gap-4 text-body sm:grid-cols-2">
          <div>
            <h3 className="text-label font-medium">Tie-breaks fixed by the MD</h3>
            <ul className="mt-1 list-disc pl-5">{set.tieBreaks.map((t) => <li key={t.sqmm}>{t.text}</li>)}</ul>
          </div>
          <div>
            <h3 className="text-label font-medium">Open points – {CODES.confirm} until the MD answers</h3>
            <ul className="mt-1 list-disc pl-5">{set.openPoints.map((p) => <li key={p}>{p}</li>)}</ul>
          </div>
        </div>
        {versions.length > 1 && (
          <p className="mt-3 text-label text-ink-2">
            Earlier versions: {versions.slice(1).map((v) => `v${v.version} (MD, ${v.approvedOn})`).join(" · ")}
          </p>
        )}
      </Panel>

      <Panel
        title={`Conductor jobs and their machine (${routed.length})`}
        subtitle={stored ? `Open conductor lines of Poly Park orders, SFG data of ${stored.pulledAt}. Item type, strands and size only as ERP gives them – never guessed. No dates: the machines' daily rates are not given yet.` : "Not loaded yet – run the Poly Park sync (npm run sync:polypark) on the LAN."}
      >
        {routed.length > 0 && (
          <p className="mb-3 flex flex-wrap gap-2 text-label">
            {[...counts].map(([k, v]) => (
              <Badge key={k} tone={k.startsWith("MST") ? "good" : "warning"}>
                {k}: {v.length}
              </Badge>
            ))}
          </p>
        )}
        <Table head={["Order", "Conductor (ERP)", "Item type", "Strands", "Size", "Balance", "Allowed machines", "Machine / code"]}>
          {routed.map((j) => (
            <tr key={`${j.prodOrder}|${j.item}`}>
              <td className="num whitespace-nowrap">{j.prodOrder}</td>
              <td className="text-ink-2">{j.item}</td>
              <td>{type(j.itemType)}</td>
              <td className="num">{j.strands ?? "–"}</td>
              <td className="num">{j.sqmm ?? "–"}</td>
              <td className="num whitespace-nowrap">
                {j.balance.toLocaleString("en-IN", { maximumFractionDigits: 2 })} {j.unit}
              </td>
              <td>{j.allowed.join(", ") || "–"}</td>
              <td>{j.machine ? <span className="font-medium">{j.machine}</span> : <Badge tone="warning">{j.code}</Badge>}</td>
            </tr>
          ))}
        </Table>
      </Panel>
    </>
  );
}
