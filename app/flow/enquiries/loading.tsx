import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} actions={3}>
      <SkPanel><SkTable cols={8} /></SkPanel>
      <SkPanel><SkTable rows={5} cols={6} /></SkPanel>
    </PageLoading>
  );
}
