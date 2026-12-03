import Link from "next/link";

export default function GlobalNotFoundPage() {
  return (
    <div
      data-layout-check
      className="mx-auto max-w-lg space-y-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-6 text-center"
    >
      <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--muted)]">
        404 · Page Not Found
      </p>
      <h1 className="text-xl font-semibold tracking-tight text-[var(--text)]">
        That page doesn&apos;t exist
      </h1>
      <p className="text-sm text-[var(--muted)]">
        The component, build, or route you requested could not be found in the RigCraft IN catalog.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        <Link
          href="/build"
          className="rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-fg)]"
        >
          Open System Builder
        </Link>
        <Link
          href="/recommend"
          className="rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--text)]"
        >
          Launch Recommender
        </Link>
      </div>
    </div>
  );
}
