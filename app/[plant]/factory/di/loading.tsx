import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkTiles n={4} />
      <SkPanel><SkTable rows={6} cols={7} /></SkPanel>
      <SkPanel><SkTable cols={8} /></SkPanel>
    </PageLoading>
  );
}
