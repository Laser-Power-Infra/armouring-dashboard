import { PageLoading, SkTable, SkTiles } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkTiles n={4} />
      <SkTable cols={10} />
    </PageLoading>
  );
}
