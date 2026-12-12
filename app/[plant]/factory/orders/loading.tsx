import { PageLoading, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkTable rows={12} cols={10} />
    </PageLoading>
  );
}
