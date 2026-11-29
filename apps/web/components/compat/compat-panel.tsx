"use client";

import { type Issue, serializeConstraint } from "@rig/engine";
import { AlertCircle, AlertTriangle, HelpCircle, Info } from "lucide-react";
import Link from "next/link";

const SEVERITY_ORDER = ["error", "warning", "unverified", "info"] as const;

const SEVERITY_META = {
  error: {
    label: "Incompatibility",
    badgeClass: "bg-[var(--status-err-bg)] text-[var(--status-err)]",
    borderClass: "border-l-[var(--status-err)]",
    icon: AlertCircle,
  },
  warning: {
    label: "Warning",
    badgeClass: "bg-[var(--status-warn-bg)] text-[var(--status-warn)]",
    borderClass: "border-l-[var(--status-warn)]",
    icon: AlertTriangle,
  },
  unverified: {
    label: "Unverified",
    badgeClass: "bg-[var(--surface-elevated)] text-[var(--muted)]",
    borderClass: "border-l-[var(--muted)]",
    icon: HelpCircle,
  },
  info: {
    label: "Note",
    badgeClass: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    borderClass: "border-l-[var(--status-info)]",
    icon: Info,
  },
} as const;

export function CompatPanel({ issues }: { issues: Issue[] }) {
  if (issues.length === 0) return null;

  const sorted = [...issues].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
  );

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warnCount = issues.filter((i) => i.severity === "warning").length;
  const unverifiedCount = issues.filter((i) => i.severity === "unverified").length;
  const infoCount = issues.filter((i) => i.severity === "info").length;

  return (
    <section
      data-testid="compat-panel"
      data-layout-check
      aria-label="Compatibility checks"
      className="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
        <h2 className="text-sm font-semibold text-[var(--text)]">Compatibility Checks</h2>
        <div className="flex flex-wrap items-center gap-2 font-mono-spec text-xs">
          {errorCount > 0 ? (
            <span className="rounded bg-[var(--status-err-bg)] px-2 py-0.5 text-[var(--status-err)]">
              {errorCount} {errorCount === 1 ? "error" : "errors"}
            </span>
          ) : null}
          {warnCount > 0 ? (
            <span className="rounded bg-[var(--status-warn-bg)] px-2 py-0.5 text-[var(--status-warn)]">
              {warnCount} {warnCount === 1 ? "warning" : "warnings"}
            </span>
          ) : null}
          {unverifiedCount > 0 ? (
            <span className="rounded bg-[var(--surface-elevated)] px-2 py-0.5 text-[var(--muted)]">
              {unverifiedCount} unverified
            </span>
          ) : null}
          {infoCount > 0 ? (
            <span className="rounded bg-[var(--status-info-bg)] px-2 py-0.5 text-[var(--status-info)]">
              {infoCount} {infoCount === 1 ? "note" : "notes"}
            </span>
          ) : null}
        </div>
      </div>

      <ul className="space-y-2.5">
        {sorted.map((issue, idx) => {
          const meta = SEVERITY_META[issue.severity];
          const Icon = meta.icon;
          return (
            <li
              key={`${issue.ruleId}-${issue.severity}-${idx}`}
              data-testid={`compat-issue-${issue.ruleId}`}
              data-severity={issue.severity}
              className={`rounded-md border border-[var(--border)] border-l-2 ${meta.borderClass} bg-[var(--bg)] p-3`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Icon
                    className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted)]"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono-spec text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        {issue.ruleId} · {meta.label}
                      </span>
                      <span className="text-sm font-medium text-[var(--text)]">{issue.title}</span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">{issue.detail}</p>
                  </div>
                </div>
              </div>

              {issue.fixes.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-2 pl-6">
                  {issue.fixes.map((fix, fIdx) => {
                    if (fix.kind !== "filter") return null;
                    const encoded = encodeURIComponent(serializeConstraint(fix.constraint));
                    return (
                      <Link
                        key={`${issue.ruleId}-fix-${fIdx}`}
                        href={`/parts/${fix.category}?pick=1&c=${encoded}`}
                        data-testid={`fix-${issue.ruleId}-${fix.category}`}
                        className="inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)]"
                      >
                        {fix.label}
                      </Link>
                    );
                  })}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
