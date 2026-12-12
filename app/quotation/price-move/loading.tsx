import { PageLoading, SkFields, SkLines, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

// The price-move page: price and rules lines, the forms, then the quotations table.
export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle}>
      <SkLines n={3} />
      <SkFields n={6} />
      <SkTable cols={10} />
    </PageLoading>
  );
}
