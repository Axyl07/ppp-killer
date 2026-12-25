"use client";

import { APP_NAME } from "@rig/schema";
import { Cpu, Layers, SlidersHorizontal, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useBuildStore } from "@/lib/store";
import { ThemeToggle } from "./theme-toggle";

const NAV_LINKS = [
  { href: "/build", label: "Builder", icon: Wrench },
  { href: "/parts/gpu", label: "Parts", icon: Cpu },
  { href: "/recommend", label: "Recommend", icon: SlidersHorizontal },
  { href: "/builds", label: "Builds", icon: Layers },
] as const;

export function TopBar() {
  const pathname = usePathname();
  const build = useBuildStore((s) => s.build);
  const hydrated = useBuildStore((s) => s.hydrated);

  const selectedCount = hydrated
    ? (build.items.cpu ? 1 : 0) +
      (build.items.cpu_cooler ? 1 : 0) +
      (build.items.motherboard ? 1 : 0) +
      (build.items.memory.length > 0 ? 1 : 0) +
      (build.items.storage.length > 0 ? 1 : 0) +
      (build.items.gpu ? 1 : 0) +
      (build.items.case ? 1 : 0) +
      (build.items.psu ? 1 : 0)
    : 0;

  return (
    <header className="border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:h-14 sm:flex-nowrap sm:py-0">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-tight text-[var(--text)]"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)]">
            <svg
              width="16"
              height="16"
              viewBox="0 0 20 20"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                x="1.5"
                y="1.5"
                width="17"
                height="17"
                rx="3"
                stroke="var(--accent)"
                strokeWidth="1.6"
              />
              <rect x="5" y="5" width="4" height="10" rx="1" fill="var(--accent)" />
              <rect x="11" y="5" width="4" height="4" rx="1" fill="var(--text)" />
              <rect x="11" y="11" width="4" height="4" rx="1" fill="var(--muted)" />
            </svg>
          </span>
          <span className="flex items-baseline gap-1.5">
            <span>{APP_NAME}</span>
            <span className="hidden rounded bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono-spec text-[10px] font-medium text-[var(--muted)] md:inline">
              IN
            </span>
          </span>
        </Link>

        <div className="order-3 flex w-full items-center gap-1 border-t border-[var(--border)] pt-2 sm:order-2 sm:w-auto sm:flex-1 sm:border-t-0 sm:pt-0 sm:pl-4">
          <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-1.5">
            {NAV_LINKS.map((item) => {
              const active =
                pathname === item.href ||
                (item.href === "/parts/gpu" && pathname.startsWith("/parts"));
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.href === "/build" && selectedCount > 0 ? (
                    <span className="rounded bg-[var(--accent)] px-1.5 py-0.2 font-mono-spec text-[10px] font-semibold tabular-nums text-[var(--accent-fg)]">
                      {selectedCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="order-2 flex shrink-0 items-center gap-2 sm:order-3">
          <Link
            href="/status"
            className="hidden rounded-md border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 font-mono-spec text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] md:inline-flex"
          >
            14 Stores
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
