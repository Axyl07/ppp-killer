import { Suspense } from "react";
import { BuilderClient } from "@/components/builder/builder-client";

export default function BuildPage() {
  return (
    <Suspense
      fallback={<div className="py-12 text-sm text-[var(--muted)]">Loading System Builder...</div>}
    >
      <BuilderClient />
    </Suspense>
  );
}
