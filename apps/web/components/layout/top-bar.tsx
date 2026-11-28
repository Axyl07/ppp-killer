"use client";

import { APP_NAME } from "@rig/schema";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeToggle } from "./theme-toggle";

const NAV_LINKS = [
  { href: "/build", label: "Build" },
  { href: "/parts/gpu", label: "Parts" },
  { href: "/recommend", label: "Recommend" },
  { href: "/builds", label: "Builds" },
] as const;

export function TopBar() {
  const pathname = usePathname();

  return (
    <header className="border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:h-14 sm:flex-nowrap sm:py-0">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text)]"
        >
          <svg
            width="20"
            height="20"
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
              strokeWidth="1.5"
            />
            <rect x="5" y="5" width="4" height="10" rx="1" fill="var(--accent)" />
            <rect x="11" y="5" width="4" height="4" rx="1" fill="var(--text)" />
            <rect x="11" y="11" width="4" height="4" rx="1" fill="var(--muted)" />
          </svg>
          <span>{APP_NAME}</span>
        </Link>

        <div className="order-3 flex w-full items-center gap-1 border-t border-[var(--border)] pt-2 sm:order-2 sm:w-auto sm:flex-1 sm:border-t-0 sm:pt-0 sm:pl-4">
          <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
            {NAV_LINKS.map((item) => {
              const active =
                pathname === item.href ||
                (item.href === "/parts/gpu" && pathname.startsWith("/parts"));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium sm:py-1.5 sm:text-sm ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="order-2 flex shrink-0 items-center gap-2 sm:order-3">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
