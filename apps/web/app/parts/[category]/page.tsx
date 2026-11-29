import { isPartCategory } from "@rig/schema";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PartPickerClient } from "@/components/picker/part-picker-client";

export default async function PartsCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  if (!isPartCategory(category)) {
    notFound();
  }

  return (
    <Suspense
      fallback={<div className="py-12 text-sm text-[var(--muted)]">Loading parts catalog...</div>}
    >
      <PartPickerClient category={category} />
    </Suspense>
  );
}
