import { PageLoading, SkSheet } from "@/components/dash/page-loading";

// The card shell has no page title: the printed card sheet is the page.
export default function Loading() {
  return (
    <PageLoading title={false}>
      <SkSheet />
    </PageLoading>
  );
}
