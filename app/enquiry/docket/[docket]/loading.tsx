import { PageLoading, SkFields, SkPanel } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// The docket page (./page.tsx): editable fields, details, the full enquiry and its items.
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} back actions={1}>
      <SkPanel>
        <SkFields n={8} />
      </SkPanel>
      <SkPanel>
        <SkFields n={16} />
      </SkPanel>
      <SkPanel lines={6} />
    </PageLoading>
  );
}
