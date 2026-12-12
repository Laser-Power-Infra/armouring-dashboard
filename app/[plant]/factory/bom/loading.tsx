import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkTiles n={4} />
      <SkPanel><SkTable cols={8} /></SkPanel>
      <SkPanel><SkTable rows={5} cols={6} /></SkPanel>
    </PageLoading>
  );
}
