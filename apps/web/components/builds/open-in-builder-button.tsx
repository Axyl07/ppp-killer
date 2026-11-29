"use client";

import type { BuildV1 } from "@rig/schema";
import { ArrowRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useBuildStore } from "@/lib/store";

export function OpenInBuilderButton({
  build,
  label = "Open in builder",
  variant = "primary",
  testId = "open-in-builder-btn",
}: {
  build: BuildV1;
  label?: string;
  variant?: "primary" | "secondary";
  testId?: string;
}) {
  const router = useRouter();
  const replaceBuild = useBuildStore((s) => s.replaceBuild);

  const handleClick = () => {
    replaceBuild(build);
    router.push("/build");
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      data-testid={testId}
      className={
        variant === "primary"
          ? "inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)]"
          : "inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
      }
    >
      <span>{label}</span>
      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
