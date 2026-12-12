import { PageLoading, SkPanel, SkLines } from "@/components/dash/page-loading";

export default function Loading() {
  return (
    <PageLoading back>
      <SkPanel height={180} />
      <SkPanel lines={4} />
      <SkPanel lines={4} />
      <SkPanel><SkLines n={4} /></SkPanel>
    </PageLoading>
  );
}
