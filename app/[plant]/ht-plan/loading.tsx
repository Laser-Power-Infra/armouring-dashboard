import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading actions={1}>
      <SkPanel><SkTable cols={10} /></SkPanel>
    </PageLoading>
  );
}
