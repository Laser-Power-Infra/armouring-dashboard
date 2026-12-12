import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading back>
      <SkTiles n={6} />
      <SkPanel lines={4} />
      <SkPanel><SkTable rows={4} cols={6} toolbar={false} /></SkPanel>
      <SkPanel lines={2} />
      <SkPanel><SkTable rows={5} cols={8} /></SkPanel>
      <SkPanel><SkTable rows={4} cols={5} /></SkPanel>
      <SkPanel><SkTable rows={4} cols={5} /></SkPanel>
      <SkPanel><SkTable rows={5} cols={7} /></SkPanel>
    </PageLoading>
  );
}
