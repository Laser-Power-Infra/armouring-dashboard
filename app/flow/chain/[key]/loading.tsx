import { PageLoading, SkLines, SkPanel, SkTable } from "@/components/dash/page-loading";
import { flowThemeStyle } from "@/components/flow/theme";

export default function Loading() {
  return (
    <PageLoading style={flowThemeStyle} back actions={2}>
      <SkPanel lines={3} />
      <SkPanel lines={4} />
      <SkPanel><SkTable rows={3} cols={6} toolbar={false} /></SkPanel>
      <SkPanel><SkTable rows={3} cols={6} toolbar={false} /></SkPanel>
      <SkLines n={1} />
      <SkPanel><SkTable rows={5} cols={5} /></SkPanel>
    </PageLoading>
  );
}
