import { PageLoading, SkLines, SkPanel } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkLines n={1} />
      <div className="grid gap-4 lg:grid-cols-2">
        <SkPanel lines={3} />
        <SkPanel lines={3} />
        <SkPanel lines={3} />
        <SkPanel lines={3} />
      </div>
    </PageLoading>
  );
}
