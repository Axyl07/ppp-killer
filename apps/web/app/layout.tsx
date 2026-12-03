import { APP_NAME } from "@rig/schema";
import type { Metadata } from "next";
import Link from "next/link";
import { FontLoader } from "@/components/layout/font-loader";
import { TopBar } from "@/components/layout/top-bar";
import { isDemoMode } from "@/lib/now";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "https://rigcraft.in"),
  title: {
    default: `${APP_NAME} — Indian PC Builder & Compatibility Engine`,
    template: `%s — ${APP_NAME}`,
  },
  description:
    "Calm, spec-grounded PC part picker for Indian builders: physical & electrical compatibility checks, Indian INR pricing, deterministic recommendations, and UPS sizing.",
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: `${APP_NAME} — Indian PC Builder & Compatibility Engine`,
    description:
      "Spec-backed physical & electrical PC compatibility checking with Indian INR store pricing and real-watt UPS sizing.",
  },
  twitter: {
    card: "summary_large_image",
    title: `${APP_NAME} — Indian PC Builder & Compatibility Engine`,
    description:
      "Spec-backed Indian PC part picker with millimeter clearance checks, live INR pricing, and UPS sizing.",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const demo = isDemoMode();

  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <noscript>
          <link rel="stylesheet" href="/fonts/secondary.css" />
        </noscript>
      </head>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <FontLoader />
        <div className="flex min-h-screen flex-col">
          <TopBar />
          {demo ? (
            <div
              role="note"
              data-testid="demo-ribbon"
              className="border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-1.5 text-center text-xs text-[var(--muted)]"
            >
              Demo prices active — synthetic development dataset enabled. Set DEMO_MODE=0 for live
              scraped Indian store pricing.
            </div>
          ) : null}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-8">{children}</main>
          <footer className="border-t border-[var(--border)] bg-[var(--surface)]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-[var(--muted)]">
              <span>{APP_NAME} · Spec-backed Indian PC builder</span>
              <div className="flex items-center gap-4">
                <Link href="/about/methodology" className="hover:text-[var(--text)]">
                  Methodology
                </Link>
                <Link href="/status" className="hover:text-[var(--text)]">
                  Store Status
                </Link>
                <Link href="/build" className="hover:text-[var(--text)]">
                  Builder
                </Link>
              </div>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}
