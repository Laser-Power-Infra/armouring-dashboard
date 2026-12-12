import { PageLoading, SkFields, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// app/enquiry/edit/[docket]: the enquiry form, then its item lines.
export default function Loading() {
  return (
    <PageLoading back style={flowThemeStyle}>
      <SkFields n={12} />
      <SkTable cols={6} rows={4} />
    </PageLoading>
  );
}
