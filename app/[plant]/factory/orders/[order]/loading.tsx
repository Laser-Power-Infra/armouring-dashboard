import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading back>
      <SkTiles n={6} />
      <SkPanel><SkTable cols={8} /></SkPanel>
      <SkPanel><SkTable rows={4} cols={6} /></SkPanel>
      <SkPanel lines={3} />
      <SkPanel><SkTable rows={6} cols={7} /></SkPanel>
      <SkPanel><SkTable rows={5} cols={6} /></SkPanel>
      <SkPanel lines={4} />
      <SkPanel lines={3} />
    </PageLoading>
  );
}
