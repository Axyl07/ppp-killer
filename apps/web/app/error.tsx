"use client";

import Link from "next/link";

export default function RouteErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div
      data-layout-check
      className="mx-auto max-w-lg space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 text-center"
    >
      <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--status-err)]">
        500 · Unexpected Error
      </p>
      <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
        Something went wrong while loading this page
      </h1>
      <p className="text-sm text-[var(--muted)]">
        Your local PC build in browser storage is safe. Retry the request or return to the system
        builder.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
        >
          Try again
        </button>
        <Link
          href="/build"
          className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--text)]"
        >
          Back to Builder
        </Link>
      </div>
    </div>
  );
}
