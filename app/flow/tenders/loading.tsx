import { PageLoading, SkLines, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} actions={1}>
      <SkLines n={2} />
      <SkTiles n={6} />
      <SkLines n={1} />
      <SkPanel><SkTable cols={9} /></SkPanel>
    </PageLoading>
  );
}
