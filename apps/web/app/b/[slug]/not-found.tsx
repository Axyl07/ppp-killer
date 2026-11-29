import Link from "next/link";

export default function SharedBuildNotFound() {
  return (
    <div
      data-layout-check
      className="mx-auto max-w-lg space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 text-center"
    >
      <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--muted)]">
        404 · Shared Build Not Found
      </p>
      <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
        We couldn&apos;t find that build link
      </h1>
      <p className="text-sm text-[var(--muted)]">
        Check the share URL for typos, or start a fresh spec-backed PC build in the system builder.
      </p>
      <div className="flex items-center justify-center gap-3 pt-2">
        <Link
          href="/build"
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
        >
          Open System Builder
        </Link>
        <Link
          href="/builds"
          className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--text)]"
        >
          Browse Featured Builds
        </Link>
      </div>
    </div>
  );
}
