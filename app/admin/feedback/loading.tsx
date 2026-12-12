import { PageLoading, SkPanel } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkPanel lines={3} />
      <SkPanel lines={3} />
      <SkPanel lines={3} />
    </PageLoading>
  );
}
