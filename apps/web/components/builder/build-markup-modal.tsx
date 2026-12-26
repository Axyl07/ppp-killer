"use client";

import {
  Check,
  Code2,
  Copy,
  Download,
  FileCode,
  FileSpreadsheet,
  FileText,
  Hash,
  Printer,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";

export type MarkupTab = "reddit" | "plain" | "bbcode" | "html" | "csv";

const MARKUP_TABS: Array<{
  id: MarkupTab;
  label: string;
  hint: string;
  icon: typeof Code2;
}> = [
  {
    id: "reddit",
    label: "Reddit",
    hint: "Paste into Reddit Markdown Editor (r/IndianGaming, r/buildapc). Includes store links, INR prices, wattage, UPS, and compatibility notes.",
    icon: Code2,
  },
  {
    id: "plain",
    label: "Plain Text",
    hint: "Clean compact list suited for WhatsApp, Discord, or Telegram messages.",
    icon: FileText,
  },
  {
    id: "bbcode",
    label: "BBCode",
    hint: "Forum markup for TechEnclave, Digit, and hardware discussion boards.",
    icon: Hash,
  },
  {
    id: "html",
    label: "HTML",
    hint: "Semantic HTML table ready for blogs, documentation, or Notion embeds.",
    icon: FileCode,
  },
  {
    id: "csv",
    label: "CSV",
    hint: "Spreadsheet-ready CSV for Microsoft Excel or Google Sheets.",
    icon: FileSpreadsheet,
  },
];

export function BuildMarkupModal({
  open,
  initialTab = "reddit",
  onClose,
  exports,
  onDownloadPng,
  downloadingPng,
  onPrintPdf,
}: {
  open: boolean;
  initialTab?: MarkupTab;
  onClose: () => void;
  exports: Record<MarkupTab, string>;
  onDownloadPng: () => void;
  downloadingPng: boolean;
  onPrintPdf: () => void;
}) {
  const [tab, setTab] = useState<MarkupTab>(initialTab);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setCopied(false);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const activeText = exports[tab];
  const activeMeta = MARKUP_TABS.find((t) => t.id === tab) ?? MARKUP_TABS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeText);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadCsv = () => {
    const blob = new Blob([exports.csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "rigcraft-build.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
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
              Export Build Markup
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
          <div className="inline-flex flex-wrap rounded-md border border-[var(--border)] bg-[var(--bg)] p-0.5 text-xs">
            {MARKUP_TABS.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setCopied(false);
                  }}
                  data-testid={`markup-tab-${item.id}`}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-medium transition-colors ${
                    tab === item.id
                      ? "bg-[var(--accent)] text-[var(--accent-fg)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {tab === "csv" ? (
              <button
                type="button"
                onClick={handleDownloadCsv}
                data-testid="download-csv-btn"
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save .csv</span>
              </button>
            ) : null}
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
                  <span>Copy {activeMeta?.label}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5">
          <p className="mb-2 text-xs text-[var(--muted)]">{activeMeta?.hint}</p>
          <textarea
            readOnly
            value={activeText}
            data-testid="markup-textarea"
            aria-label={`${activeMeta?.label ?? "Markup"} output`}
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
