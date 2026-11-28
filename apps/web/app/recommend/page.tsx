import Link from "next/link";

export default function RecommendStubPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-[var(--text)]">Build Recommender</h1>
      <p className="text-sm text-[var(--muted)]">
        The deterministic budget and workload constraint solver lands in Milestone 7.
      </p>
      <Link
        href="/build"
        className="inline-block rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
      >
        Open System Builder
      </Link>
    </div>
  );
}
