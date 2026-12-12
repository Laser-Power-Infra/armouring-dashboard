import { connection } from "next/server";
import { auth } from "@/auth";
import { can } from "@/lib/access/roles";
import { Panel } from "@/components/ui/panel";
import { ServerTable } from "@/components/table/server-table";
import { dpSettings } from "@/lib/drum-purchase/data";
import { plantOf } from "@/lib/plant-request";
import { DrumShell } from "../_shell";
import { SettingsEditor, VendorRuleForm } from "../_parts";

// Drum purchase masters (guide 6.1, 5B.1): vendors and the delivery-time master (per vendor × item × plant, filled
// gradually: blank = default), the drum BOM, items with ERP stock, the drum per contract + item, and the settings.
export const metadata = { title: "Drum purchase – Masters" };
export const instant = false;

export default async function DrumMastersPage({ params }: { params: Promise<{ plant: string }> }) {
  await connection();
  const plant = await plantOf(params);
  const [session, s] = await Promise.all([auth(), dpSettings()]);
  const user = session?.user;
  const editSettings = !!user && can(user, "edit.settings");
  const code = plant.toUpperCase();
  return (
    <DrumShell plant={plant} title="Drum purchase masters" subtitle="The app holds these now; the sheets were imported once and are not written. A missing delivery time uses the default in the settings, so nothing waits for the master to be complete.">
      <Panel id="vendors" title="Vendors and delivery times">
        {user ? <VendorRuleForm /> : <p className="text-label text-ink-2">Sign in to add or change a vendor row.</p>}
        <div className="mt-6">
          <ServerTable name="dp-vendor-rules" machineCode={code} />
        </div>
      </Panel>
      <Panel id="settings" title="Settings" subtitle="Rules kept as values, not code">
        {editSettings ? (
          <SettingsEditor
            start={{
              readyByCableDays: String(s.readyByCableDays), readyByRaccoonDays: String(s.readyByRaccoonDays), battenCftPerDay: String(s.battenCftPerDay), receiveDays: String(s.receiveDays),
              assemblyKgp: String(s.assemblyDays.kgp), assemblyPp: String(s.assemblyDays.dhulagori), flangeDays: String(s.defaultLead.flange?.days ?? 5), flangePerQty: String(s.defaultLead.flange?.perQty ?? ""),
              graceDays: String(s.graceDays), approvers: s.approvers.join(", "),
            }}
          />
        ) : (
          <p className="text-label text-ink-2">{`Drum ready ${s.readyByCableDays} days before outer sheath (ACSR Raccoon ${s.readyByRaccoonDays}) · outer batten fitting 1 day per ${s.battenCftPerDay} CFT · assembly ${s.assemblyDays.kgp} day(s) Kharagpur, ${s.assemblyDays.dhulagori} Poly Park · flange delivery ${s.defaultLead.flange?.days} days per ${s.defaultLead.flange?.perQty ?? "order"} + ${s.graceDays} days grace`}</p>
        )}
      </Panel>
      <Panel id="bom" title="Drum BOM" subtitle="Per drum code: flanges, tie rods, inner batten CFT, plates. From the wooden drum requirement tab (2025 rows): Sambhu to confirm">
        <ServerTable name="dp-drum-bom" machineCode={code} />
      </Panel>
      <Panel id="items" title="Items and ERP stock" subtitle="Drum material in ERP STOCK_REPORT: KGP sheds = Kharagpur, S1–S10 = Poly Park">
        <ServerTable name="dp-items" machineCode={code} />
      </Panel>
      <Panel id="order-drums" title="Drum per contract + item" subtitle="Samrat–Vinay–Dhiraj sheet: pack length AO, drum code AR, drum AS, outer batten AU (blank = not decided). FINANCIAL CLEARANCE is not read">
        <ServerTable name="dp-order-drums" machineCode={code} />
      </Panel>
    </DrumShell>
  );
}
