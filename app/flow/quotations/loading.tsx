import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} actions={3}>
      <SkTiles n={4} />
      <SkPanel><SkTable cols={8} /></SkPanel>
      <SkPanel><SkTable rows={5} cols={5} /></SkPanel>
    </PageLoading>
  );
}
