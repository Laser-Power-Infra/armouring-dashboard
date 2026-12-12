import { PageLoading, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading actions={1}>
      <SkTiles n={4} />
      <SkTable cols={7} />
    </PageLoading>
  );
}
