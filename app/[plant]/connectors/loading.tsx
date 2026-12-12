import { PageLoading, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading actions={2}>
      <SkTable rows={6} cols={6} />
    </PageLoading>
  );
}
