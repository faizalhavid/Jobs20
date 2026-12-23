import { ListSkeleton, PageHeaderSkeleton } from "../components/ui";

export default function Loading() {
  return (
    <main className="page-enter">
      <PageHeaderSkeleton />
      <ListSkeleton rows={5} />
    </main>
  );
}
