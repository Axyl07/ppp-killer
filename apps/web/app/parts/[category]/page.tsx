import { CATEGORY_LABELS, PART_CATEGORIES, type PartCategory } from "@rig/schema";
import Link from "next/link";
import { notFound } from "next/navigation";

export default async function PartsCategoryStubPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!(PART_CATEGORIES as readonly string[]).includes(category)) {
    notFound();
  }
  const label = CATEGORY_LABELS[category as PartCategory];

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold text-[var(--text)]">{label} Catalog</h1>
      <p className="text-sm text-[var(--muted)]">
        Spec-filtered part browser and picker arrive in Milestone 3 once the curated catalog (M1)
        and compatibility engine (M2) are complete.
      </p>
      <Link
        href="/build"
        className="inline-block rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
      >
        Back to System Builder
      </Link>
    </div>
  );
}
