import { PageHeaderSkeleton, CardsSkeleton } from "../components/ui";

export default function Loading() {
  return (
    <main className="page-enter" aria-busy="true">
      <PageHeaderSkeleton />
      <CardsSkeleton count={6} />
    </main>
  );
}
