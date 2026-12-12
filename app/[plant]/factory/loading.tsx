import { PageLoading, SkPanel, SkTable, SkTiles, SkLines } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkTiles n={3} />
      <SkPanel lines={2} />
      <SkPanel lines={3} />
      <SkPanel lines={3} />
      <SkPanel lines={3} />
      <SkPanel lines={3} />
      <SkPanel lines={3} />
      <SkPanel><SkTable rows={5} cols={4} /></SkPanel>
      <SkPanel><SkLines n={4} /></SkPanel>
    </PageLoading>
  );
}
