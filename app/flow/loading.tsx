import { PageLoading, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} actions={1}>
      <SkTiles n={4} />
      <SkTiles n={6} />
      <SkTiles n={4} />
    </PageLoading>
  );
}
