import { PageLoading, SkPanel, SkTable } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading actions={1}>
      <SkPanel lines={3} />
      <SkPanel><SkTable cols={8} /></SkPanel>
    </PageLoading>
  );
}
