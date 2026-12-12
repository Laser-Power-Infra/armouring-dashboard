import { PageLoading, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// app/enquiry/mails: the views, the Today line, then the mails table.
export default function Loading() {
  return (
    <PageLoading actions={1} style={flowThemeStyle}>
      <SkTable cols={8} />
    </PageLoading>
  );
}
