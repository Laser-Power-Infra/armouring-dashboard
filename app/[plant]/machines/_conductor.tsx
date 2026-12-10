// Poly Park conductor machine rules (MD, 09-Dec-26): the rule set in force, its versions, and the machine or code of
// every open conductor job. Read from the plant's own tables; Kharagpur conductor rules are not shown or changed here.
import { dbFor } from "@/lib/db";
import { conductorRuleVersions, latestConductorRules, loadConductorJobs, routeJobs, CODES } from "@/lib/dhulagori/conductor-rules";
import { Panel, Badge } from "@/components/dhulagori/ui";
import { ServerTable } from "@/components/table/server-table";

/** Poly Park only: the tables give rows to the Dhulagori plant scope alone. */
const DG = "DHULAGORI";

/** The rule set in force (`rules`) or every open conductor job with its machine (`jobs`); one per sidebar view. */
export async function ConductorRules({ show }: { show: "rules" | "jobs" }) {
  const db = dbFor("dhulagori");
  const set = await latestConductorRules(db);

  if (show === "rules") {
    const versions = await conductorRuleVersions(db);
    return (
      <Panel
        title={`Conductor machine rules · version ${set.version}`}
        subtitle={`Approved by ${set.approvedBy} on ${set.approvedOn}. ${set.note} A change is saved as a new version with its date and "approved by MD"; old versions are kept.${versions.length > 1 ? ` Earlier versions: ${versions.slice(1).map((v) => `v${v.version} (MD, ${v.approvedOn})`).join(", ")}.` : ""}`}
      >
        <ServerTable name="dg-conductor-rules" machineCode={DG} />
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
      </Panel>
    );
  }

  const stored = await loadConductorJobs(db);
  const routed = stored ? routeJobs(stored.jobs, set) : [];
  const counts = Map.groupBy(routed, (j) => j.machine ?? j.code ?? "–");
  return (
    <Panel
      title="Conductor jobs and their machine"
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
      <ServerTable name="dg-conductor-jobs" machineCode={DG} />
    </Panel>
  );
}
