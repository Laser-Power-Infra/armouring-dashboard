import { PageLoading, SkPanel, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading actions={2}>
      <SkTiles n={5} />
      <SkPanel><SkTable cols={10} /></SkPanel>
    </PageLoading>
  );
}
