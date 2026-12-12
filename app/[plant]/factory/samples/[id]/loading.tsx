import { PageLoading, SkPanel, SkLines, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading back>
      <SkTiles n={6} />
      <SkPanel lines={5} />
      <SkPanel lines={6} />
      <SkPanel lines={3} />
      <SkPanel><SkLines n={4} /></SkPanel>
    </PageLoading>
  );
}
