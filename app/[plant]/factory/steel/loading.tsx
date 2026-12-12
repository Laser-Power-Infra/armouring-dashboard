import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkPanel lines={5} height={220} />
      <SkPanel><SkTable cols={8} /></SkPanel>
    </PageLoading>
  );
}
