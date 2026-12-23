import { Skeleton } from "../components/ui";

export default function Loading() {
  return (
    <main className="page-enter stack" style={{ gap: 16 }} aria-busy="true">
      <div className="stats-grid">{[1, 2, 3, 4].map((i) => <div key={i} className="panel"><div className="panel-body"><Skeleton className="skeleton-line" style={{ width: "40%" }} /><Skeleton className="skeleton-line" style={{ width: "60%", marginTop: 12 }} /></div></div>)}</div>
      <div className="panel"><div className="panel-body"><Skeleton className="skeleton-block" /></div></div>
    </main>
  );
}
