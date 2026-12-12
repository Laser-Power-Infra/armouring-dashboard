import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading>
      <SkPanel><SkTable cols={7} /></SkPanel>
    </PageLoading>
  );
}
