import { DetailSkeleton } from "../../components/ui";

export default function Loading() {
  return (
    <main className="page-enter" aria-busy="true">
      <DetailSkeleton />
    </main>
  );
}
