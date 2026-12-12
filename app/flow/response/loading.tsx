import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} actions={1}>
      <SkTiles n={4} />
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <SkPanel><SkTable rows={6} cols={4} /></SkPanel>
        <SkPanel><SkTable rows={6} cols={5} /></SkPanel>
      </div>
      <SkPanel><SkTable rows={6} cols={5} /></SkPanel>
      <SkPanel><SkTable cols={7} /></SkPanel>
    </PageLoading>
  );
}
