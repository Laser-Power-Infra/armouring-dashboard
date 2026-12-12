import { PageLoading, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkTable cols={6} />
    </PageLoading>
  );
}
