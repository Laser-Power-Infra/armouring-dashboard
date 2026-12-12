import { PageLoading, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// The desk page (app/enquiry/_desk.tsx): title and summary, then its one shared table, in the Business Flow colours.
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkTable cols={8} />
    </PageLoading>
  );
}
