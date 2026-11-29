import Link from "next/link";

export const dynamic = "force-dynamic";

export default function MethodologyPage() {
  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--border)] pb-4">
        <p className="font-mono-spec text-xs uppercase tracking-wider text-[var(--accent)]">
          Transparency &amp; Engineering Standards
        </p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
          Data Sources, Compatibility &amp; Scraping Methodology
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
          Every compatibility verdict, watt figure, and INR price shown in RigCraft IN traces back
          to deterministic formulas and verifiable store or manufacturer records.
        </p>
      </div>

      <section
        data-layout-check
        className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h2 className="text-base font-semibold text-[var(--text)]">
          1. Specification Confidence Levels
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Unknown hardware dimensions are stored explicitly as <code>null</code> — never guessed as
          zero or silently ignored.
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--text-secondary)]">
          <li>
            <strong className="text-[var(--text)]">Verified:</strong> Spot-checked against primary
            manufacturer datasheets by a human reviewer.
          </li>
          <li>
            <strong className="text-[var(--text)]">Manufacturer sourced:</strong> Curated directly
            from cited vendor specification pages with full primary clearance fields populated.
          </li>
          <li>
            <strong className="text-[var(--text)]">Community reported:</strong> Partially sourced
            specifications awaiting primary datasheet confirmation.
          </li>
          <li>
            <strong className="text-[var(--text)]">Unverified:</strong> Missing one or more primary
            physical/electrical fields. Primary rules emit an explicit <code>unverified</code>{" "}
            warning instead of a false pass.
          </li>
        </ul>
      </section>

      <section
        data-layout-check
        className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h2 className="text-base font-semibold text-[var(--text)]">
          2. Compatibility, Power &amp; Indian UPS Physics
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          RigCraft IN evaluates 30+ physical and electrical checks in pure TypeScript on every build
          change: socket &amp; BIOS support, DDR4/DDR5 slots &amp; capacity, case motherboard/PSU
          form factors, PSU physical length &amp; HDD cage clearance, front-mounted AIO radiator vs
          GPU length clearance, 12V-2x6 / 8-pin PCIe cabling, and M.2/SATA port sharing.
        </p>
        <p className="text-sm text-[var(--text-secondary)]">
          UPS sizing converts peak DC load to wall AC draw using PSU efficiency (
          <code>dcPeakW / eff</code>) plus connected monitor draw, recommends a UPS rated for at
          least 1.25&times; AC peak, warns on stepped-sine UPS transfer risks with active-PFC power
          supplies, and computes conservative safe-shutdown runtime ranges from battery watt-hours.
        </p>
      </section>

      <section
        data-layout-check
        className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h2 className="text-base font-semibold text-[var(--text)]">
          3. Price Freshness, History Badges &amp; Cart Optimizer
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-[var(--text-secondary)]">
          <li>
            <strong className="text-[var(--text)]">Freshness windows:</strong> Offers seen within{" "}
            <code>36 h</code> are live and eligible for cart optimization; offers between{" "}
            <code>36 h</code> and <code>96 h</code> display muted as Stale; offers older than{" "}
            <code>96 h</code> are hidden.
          </li>
          <li>
            <strong className="text-[var(--text)]">History badges:</strong> 90-Day Low requires at
            least 30 recorded days; All-Time Low requires at least 60 recorded days.
          </li>
          <li>
            <strong className="text-[var(--text)]">Cart optimizer:</strong> Computes deterministic
            Split, Best 2-Store, and Single-Store totals over live in-stock offers. Shipping fees
            and regional courier charges are not included in displayed totals.
          </li>
        </ul>
      </section>

      <section
        data-layout-check
        className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h2 className="text-base font-semibold text-[var(--text)]">4. Polite Scraping Policy</h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Price collection runs once daily via scheduled GitHub Actions using an honest User-Agent (
          <code>RigCraftIN-PriceBot/1.0</code>), strict <code>robots.txt</code> compliance, 1
          concurrent request per store, and &ge; 3 s jittered delays. Any HTTP 403, anti-bot
          challenge, or persistent 429 immediately halts that store with status <code>blocked</code>{" "}
          — never bypassed. Live scraper telemetry is public on{" "}
          <Link href="/status" className="text-[var(--accent)] underline underline-offset-2">
            Store Status
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
