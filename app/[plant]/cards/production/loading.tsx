import { PageLoading, SkSheet } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading title={false}>
      <SkSheet rows={18} />
    </PageLoading>
  );
}
