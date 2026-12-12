import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading actions={2}>
      <SkTiles n={7} />
      <SkPanel height={120} />
      <SkPanel lines={6} />
      <SkPanel height={280} />
      <SkPanel><SkTable cols={8} /></SkPanel>
    </PageLoading>
  );
}
