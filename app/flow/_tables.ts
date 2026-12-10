import { tableProps } from "@/components/table/server-table";
import { flowKey, FLOW_TABLES } from "@/lib/tables/defs-flow";

/**
 * Props of a Business Flow table (lib/tables/defs-flow.ts) for <FlowTable>. Company level, so a fixed machine code; the
 * page's view goes as the scope key. `href` links (the plant's order chain) are Kharagpur's.
 */
export const flowProps = (name: keyof typeof FLOW_TABLES, view: Record<string, string | undefined> = {}, filters?: Record<string, string | undefined>) =>
  tableProps({
    name,
    machineCode: "FLOW",
    plant: "kgp",
    scopeKey: flowKey(view),
    initialFilters: filters && Object.fromEntries(Object.entries(filters).flatMap(([k, v]) => (v ? [[k, [v]]] : []))),
  });
