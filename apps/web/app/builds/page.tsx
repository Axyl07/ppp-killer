import Link from "next/link";

export default function BuildsStubPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-[var(--text)]">Featured India Builds</h1>
      <p className="text-sm text-[var(--muted)]">
        Curated ₹50k–₹2L gaming and creator reference builds with live INR totals land in Milestone
        7.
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
