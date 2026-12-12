import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkPanel lines={3} />
      <SkPanel><SkTable cols={6} /></SkPanel>
    </PageLoading>
  );
}
