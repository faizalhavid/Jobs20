import { PageHeaderSkeleton, ListSkeleton } from "../components/ui";

export default function Loading() {
  return (
    <main className="page-enter" aria-busy="true">
      <PageHeaderSkeleton />
      <ListSkeleton rows={3} />
    </main>
  );
}
