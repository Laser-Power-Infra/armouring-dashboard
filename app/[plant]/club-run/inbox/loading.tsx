import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkPanel lines={8} />
      <SkPanel><SkTable rows={6} cols={7} /></SkPanel>
    </PageLoading>
  );
}
