"use client";

import { Check, Code2, Copy, Download, FileText, Printer, X } from "lucide-react";
import { useEffect, useState } from "react";

export function BuildMarkupModal({
  open,
  onClose,
  redditMarkdown,
  plainText,
  onDownloadPng,
  downloadingPng,
  onPrintPdf,
}: {
  open: boolean;
  onClose: () => void;
  redditMarkdown: string;
  plainText: string;
  onDownloadPng: () => void;
  downloadingPng: boolean;
  onPrintPdf: () => void;
}) {
  const [tab, setTab] = useState<"reddit" | "plain">("reddit");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeText = tab === "reddit" ? redditMarkdown : plainText;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="markup-modal-title"
      data-testid="markup-modal"
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <button
        type="button"
        aria-label="Close modal backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-black/70"
      />
      <div className="relative z-10 flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Code2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 id="markup-modal-title" className="text-sm font-semibold text-[var(--text)]">
              Export Build List &amp; Reddit Markup
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            data-testid="close-markup-modal"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-5 py-3">
          <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setTab("reddit");
                setCopied(false);
              }}
              data-testid="markup-tab-reddit"
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors ${
                tab === "reddit"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text)]"
              }`}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reddit Markdown</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("plain");
                setCopied(false);
              }}
              data-testid="markup-tab-plain"
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 font-medium transition-colors ${
                tab === "plain"
                  ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text)]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Plain Text (WhatsApp / Discord)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            data-testid="modal-copy-markup-btn"
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy {tab === "reddit" ? "Reddit Markdown" : "Plain Text"}</span>
              </>
            )}
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5">
          <p className="mb-2 text-xs text-[var(--muted)]">
            {tab === "reddit"
              ? "Paste directly into Reddit Markdown Editor (r/IndianGaming, r/buildapc). Includes live INR prices, store links, wattage, and compatibility notes."
              : "Compact format for WhatsApp, Discord, or Telegram chats."}
          </p>
          <textarea
            readOnly
            value={activeText}
            data-testid="markup-textarea"
            aria-label={tab === "reddit" ? "Reddit Markdown output" : "Plain text output"}
            rows={14}
            onFocus={(e) => e.currentTarget.select()}
            className="font-mono-spec w-full resize-none rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5 text-xs leading-relaxed text-[var(--text)]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-elevated)] px-5 py-3">
          <span className="text-xs text-[var(--muted)]">Need a visual build sheet to share?</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownloadPng}
              disabled={downloadingPng}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{downloadingPng ? "Generating PNG..." : "Download PNG Sheet"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                setTimeout(onPrintPdf, 100);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print / Save PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
