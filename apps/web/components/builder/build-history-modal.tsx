"use client";

import { CATEGORY_LABELS, formatINR } from "@rig/schema";
import { History, RotateCcw, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { ProductThumb } from "@/components/ui/media-badges";
import type { CatalogSnapshotPart } from "@/lib/catalog-types";
import { formatKeySpec } from "@/lib/format-spec";
import type { BuildHistoryEntry } from "@/lib/store";

function formatHistoryTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

const REASON_LABELS: Record<BuildHistoryEntry["reason"], string> = {
  removed: "Removed",
  replaced: "Replaced",
  cleared: "Cleared",
};

export function BuildHistoryModal({
  open,
  onClose,
  history,
  catalogById,
  onRestore,
  onClearHistory,
}: {
  open: boolean;
  onClose: () => void;
  history: readonly BuildHistoryEntry[];
  catalogById: Map<string, CatalogSnapshotPart>;
  onRestore: (entryId: string) => void;
  onClearHistory: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-modal-title"
      data-testid="history-modal"
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close history modal backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-black/70"
      />
      <div className="relative z-10 flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 id="history-modal-title" className="text-sm font-semibold text-[var(--text)]">
              Part Selection History ({history.length})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {history.length > 0 ? (
              <button
                type="button"
                onClick={onClearHistory}
                data-testid="clear-history-btn"
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--muted)] hover:border-[var(--status-err)] hover:text-[var(--status-err)]"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                <span>Clear history</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history modal"
              data-testid="close-history-modal"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {history.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[var(--text)]">No removed parts yet</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Whenever you remove, swap, or clear parts from your build, they appear here so you
                can restore them in one click.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {history.map((entry) => {
                const part = catalogById.get(entry.partId);
                return (
                  <div
                    key={entry.id}
                    data-testid={`history-entry-${entry.partId}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 transition-colors hover:bg-[var(--surface-hover)]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <ProductThumb
                        partId={entry.partId}
                        name={part?.name ?? entry.partId}
                        category={entry.category}
                        imageUrl={part?.imageUrl}
                        size="sm"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono-spec text-[10px] font-medium text-[var(--text-secondary)]">
                            {CATEGORY_LABELS[entry.category]}
                          </span>
                          <span className="rounded bg-[var(--bg)] px-1.5 py-0.5 font-mono-spec text-[10px] text-[var(--muted)]">
                            {REASON_LABELS[entry.reason]}
                          </span>
                          <span className="font-mono-spec text-[10px] text-[var(--muted)]">
                            {formatHistoryTime(entry.removedAt)}
                          </span>
                        </div>
                        <div className="truncate text-sm font-medium text-[var(--text)]">
                          {part ? (
                            <Link
                              href={`/parts/${entry.category}/${part.id}`}
                              onClick={onClose}
                              className="hover:text-[var(--accent)]"
                            >
                              {part.name}
                            </Link>
                          ) : (
                            entry.partId
                          )}
                        </div>
                        {part ? (
                          <div className="font-mono-spec text-[11px] text-[var(--muted)]">
                            {formatKeySpec(part)}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      {part?.best ? (
                        <span className="font-mono-spec text-xs font-semibold tabular-nums text-[var(--text)]">
                          {formatINR(part.best.priceInr)}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => onRestore(entry.id)}
                        data-testid={`restore-history-${entry.partId}`}
                        className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
