"use client";

import { APP_NAME } from "@rig/schema";
import { Cpu, Layers, SlidersHorizontal, Wrench } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useBuildStore } from "@/lib/store";
import { ThemeToggle } from "./theme-toggle";

const NAV_LINKS = [
  { href: "/build", label: "Workbench", icon: Wrench },
  { href: "/parts/gpu", label: "Catalog", icon: Cpu },
  { href: "/recommend", label: "Solver", icon: SlidersHorizontal },
  { href: "/builds", label: "Guides", icon: Layers },
] as const;

export function TopBar() {
  const pathname = usePathname();
  const build = useBuildStore((s) => s.build);
  const hydrated = useBuildStore((s) => s.hydrated);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const selectedCount =
    mounted && hydrated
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
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:h-14 sm:flex-nowrap sm:py-0">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2.5 text-sm font-semibold tracking-tight text-[var(--text)]"
        >
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-fg)]">
            <svg
              width="15"
              height="15"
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
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <rect x="5" y="5" width="4" height="10" rx="1" fill="currentColor" />
              <rect x="11" y="5" width="4" height="4" rx="1" fill="currentColor" opacity="0.85" />
              <rect x="11" y="11" width="4" height="4" rx="1" fill="currentColor" opacity="0.45" />
            </svg>
          </span>
          <span className="flex items-baseline gap-1.5">
            <span>{APP_NAME}</span>
            <span className="hidden rounded border border-[var(--border)] bg-[var(--surface-elevated)] px-1.5 py-0.5 font-mono-spec text-[10px] font-medium text-[var(--telemetry)] md:inline">
              INR
            </span>
          </span>
        </Link>

        <div className="order-3 flex w-full min-w-0 items-center gap-1 border-t border-[var(--border)] pt-2 sm:order-2 sm:w-auto sm:flex-1 sm:justify-center sm:border-t-0 sm:pt-0">
          <nav
            aria-label="Primary"
            className="flex w-full max-w-full items-center justify-between gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] p-1 sm:inline-flex sm:w-auto sm:gap-1"
          >
            {NAV_LINKS.map((item) => {
              const active =
                pathname === item.href ||
                (item.href === "/parts/gpu" && pathname.startsWith("/parts"));
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex min-w-0 items-center justify-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                    active
                      ? "bg-[var(--surface)] text-[var(--accent)] shadow-2xs"
                      : "text-[var(--text-secondary)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                  {item.href === "/build" && selectedCount > 0 ? (
                    <span className="shrink-0 rounded bg-[var(--accent)] px-1 py-0.2 font-mono-spec text-[10px] font-bold tabular-nums text-[var(--accent-fg)] sm:px-1.5">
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
            className="hidden items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 font-mono-spec text-[11px] text-[var(--text-secondary)] hover:border-[var(--telemetry)] hover:text-[var(--telemetry)] md:inline-flex"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-ok)]" aria-hidden="true" />
            <span>15 Stores</span>
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
