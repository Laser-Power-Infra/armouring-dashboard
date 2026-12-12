import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} actions={2}>
      <SkTiles n={4} />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <SkPanel><SkTable rows={6} cols={4} /></SkPanel>
        <SkPanel><SkTable rows={6} cols={4} /></SkPanel>
      </div>
      <SkPanel><SkTable rows={5} cols={6} /></SkPanel>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <SkPanel><SkTable rows={5} cols={4} /></SkPanel>
        <SkPanel><SkTable rows={5} cols={4} /></SkPanel>
      </div>
      <SkPanel><SkTable cols={7} /></SkPanel>
    </PageLoading>
  );
}
