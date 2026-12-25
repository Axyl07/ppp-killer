"use client";

import type { BuildV1 } from "@rig/schema";
import { Check, Code2, Copy, Download, Edit3, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useBuildStore } from "@/lib/store";

export function SharedBuildActions({
  slug,
  build,
  redditMarkdown,
  plainText,
}: {
  slug: string;
  build: BuildV1;
  redditMarkdown: string;
  plainText: string;
}) {
  const router = useRouter();
  const replaceBuild = useBuildStore((s) => s.replaceBuild);
  const [copiedKind, setCopiedKind] = useState<"md" | "txt" | null>(null);

  const handleEditCopy = () => {
    replaceBuild(build);
    router.push("/build");
  };

  const handleCopy = async (kind: "md" | "txt", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API may be restricted in headless contexts without permissions
    }
    setCopiedKind(kind);
    setTimeout(() => setCopiedKind(null), 2000);
  };

  return (
    <div className="no-print flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleEditCopy}
        data-testid="edit-copy-btn"
        className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
      >
        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Edit a copy</span>
      </button>

      <button
        type="button"
        onClick={() => handleCopy("md", redditMarkdown)}
        data-testid="copy-reddit-md-btn"
        data-export-markdown={redditMarkdown}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        {copiedKind === "md" ? (
          <>
            <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
            <span>Copied Reddit MD</span>
          </>
        ) : (
          <>
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reddit Markdown</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => handleCopy("txt", plainText)}
        data-testid="copy-plain-text-btn"
        data-export-text={plainText}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        {copiedKind === "txt" ? (
          <>
            <Check className="h-3.5 w-3.5 text-[var(--status-ok)]" aria-hidden="true" />
            <span>Copied Text</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Plain Text</span>
          </>
        )}
      </button>

      <a
        href={`/b/${slug}/card.png?format=sheet&download=1`}
        data-testid="download-card-btn"
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Build Sheet PNG</span>
      </a>

      <button
        type="button"
        onClick={() => window.print()}
        data-testid="shared-print-pdf-btn"
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
      >
        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Print / PDF</span>
      </button>
    </div>
  );
}
