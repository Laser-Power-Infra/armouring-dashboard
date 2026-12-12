import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading actions={1}>
      <div className="grid gap-4 md:grid-cols-2">
        <SkPanel lines={2} />
        <SkPanel lines={2} />
        <SkPanel lines={3} />
        <SkPanel lines={2} />
      </div>
      <SkTable rows={6} cols={5} />
      <SkPanel lines={8} />
    </PageLoading>
  );
}
