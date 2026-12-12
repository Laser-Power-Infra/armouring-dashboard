import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading back>
      <SkPanel><SkTable rows={8} cols={5} /></SkPanel>
      <SkPanel><SkTable rows={8} cols={5} /></SkPanel>
    </PageLoading>
  );
}
