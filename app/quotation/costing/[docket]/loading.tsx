import { PageLoading, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// The draft costing page: header with the run button, then its shared tables (revisions, items, notes, RM detail).
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} actions={1} back>
      <SkTable cols={7} />
      <SkTable cols={15} />
    </PageLoading>
  );
}
