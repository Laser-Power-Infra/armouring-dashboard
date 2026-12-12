import { PageLoading, SkFields, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// app/enquiry/new: the dashboard's own enquiries, then the form.
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkTable cols={8} rows={5} />
      <SkFields n={12} />
    </PageLoading>
  );
}
