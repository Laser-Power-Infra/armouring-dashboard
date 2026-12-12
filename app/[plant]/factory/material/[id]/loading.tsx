import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading back>
      <SkPanel height={180} />
      <SkPanel><SkTable rows={6} cols={7} toolbar={false} /></SkPanel>
    </PageLoading>
  );
}
