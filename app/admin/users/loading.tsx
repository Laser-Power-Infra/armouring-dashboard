import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkTable cols={7} />
      <SkPanel lines={6} />
    </PageLoading>
  );
}
