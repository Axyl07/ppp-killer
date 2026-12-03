# RigCraft IN

**Spec-grounded PC part picker, compatibility engine, deterministic recommender, and Indian INR price tracker.**

RigCraft IN is a calm, fast, dark-first PC hardware studio tailored for Indian builders — featuring millimeter-accurate physical & electrical compatibility checks, Indian `₹` tabular pricing with split/best-2/single-store cart optimization, real-watt Indian UPS sizing, shareable build links with 1200×630 PNG cards, and a zero-login-wall experience built to run on 100% free-tier infrastructure.

---

## Architecture

```mermaid
flowchart LR
  subgraph Data["Git-Versioned Curated Catalog"]
    C["data/catalog/*.json (170 parts)"]
    F["data/featured/*.json (8 India builds)"]
  end

  subgraph Core["Pure TypeScript Domain Packages"]
    S["@rig/schema\nZod specs · INR format · Build codec · Share slug · Exports"]
    E["@rig/engine\nC01–U05 rules · Radiator solver · Power & UPS physics"]
    P["@rig/pricing\nFreshness 36h/96h · 90d/ATL stats · 3-mode cart optimizer"]
    R["@rig/recommender\n7 workload profiles · Constraint solver · Upgrade pass"]
  end

  subgraph Pipeline["Scheduled GitHub Actions Pipeline (Daily 02:47 IST)"]
    SC["@rig/scrapers\nPoliteHttp · PrimeABGB · MDComputers · Vedant\n4-stage CatalogMatcher · Health gate"]
  end

  subgraph Storage["PostgreSQL (Local PG18 / Neon Free Tier)"]
    DB["@rig/db\nparts · listings · change-point observations · daily rollup · shared_builds"]
  end

  subgraph Web["Next.js 16 App Router (Vercel Free Tier)"]
    UI["/build · /parts/[category]/[partId] · /recommend · /builds · /b/[slug] · /status"]
    API["/api/catalog (CDN cached) · /api/share · /b/[slug]/card.png · /api/revalidate"]
  end

  C --> DB
  SC --> DB
  SC -->|POST /api/revalidate| API
  DB --> API
  API --> UI
  S --> E & P & R & Web
  E --> R & Web
  P --> R & Web
  F --> Web
```

---

## Screenshots

| System Builder (Dark)                                                                                        | Build Recommender (Light)                                                                                            |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| ![System Builder](apps/web/e2e/visual/routes.visual.spec.ts-snapshots/build-desktop-dark-chromium-linux.png) | ![Build Recommender](apps/web/e2e/visual/routes.visual.spec.ts-snapshots/recommend-desktop-light-chromium-linux.png) |

| Shared Build `/b/[slug]` (Dark)                                                                                   | Part Detail & Price History (Dark)                                                                              |
| ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| ![Shared Build](apps/web/e2e/visual/routes.visual.spec.ts-snapshots/shared-build-desktop-dark-chromium-linux.png) | ![Part Detail](apps/web/e2e/visual/routes.visual.spec.ts-snapshots/part-detail-desktop-dark-chromium-linux.png) |

---

## Key Capabilities

- **Tri-State Compatibility Engine (`@rig/engine`):** Rules `C01–U05` across CPU/socket/BIOS, DDR4/DDR5 slots & capacity, case/motherboard/PSU form-factor & length clearances, GPU length with radiator-placement solver (`top → front → side → rear`), ATX 3.x / 12V-2x6 power connectors, M.2/SATA port sharing, and Indian UPS VA/watt/waveform sizing. Missing primary specs emit explicit `unverified` checks — never silent passes.
- **Deterministic Build Recommender (`@rig/recommender`):** Solves across 7 workload profiles (`1080p`, `1440p`, `4K`, `Video Editing`, `3D & Motion`, `Dev & Local AI`, `Office`) with hard VRAM/NVIDIA/RAM/storage/iGPU constraints, per-step engine verification, `Δscore/Δ₹` upgrade pass, and quantitative explanations.
- **Indian Pricing & Cart Optimizer (`@rig/pricing`):** Exact `36h` live / `96h` stale freshness windows, `90d` and all-time-low badges, responsive SVG step history charts (`30d / 90d / All`), and deterministic `split`, `best_two`, and `single_store` cart optimization.
- **Polite Scrapers & Matcher (`@rig/scrapers`):** Respects `robots.txt` via `PoliteHttp` (PrimeABGB WooCommerce Store API, MDComputers OpenCart, Vedant Computers OpenCart), 4-stage `CatalogMatcher` evaluated at **100.00% precision / 98.17% recall / 0 hard-gate violations** across 530 golden rows, health-gated transactional change-point ingestion.
- **Sharing & Exports (`@rig/schema` + Satori):** Deterministic 10-char base62 slugs (`/b/[slug]`), Reddit Markdown & plain-text exporters, and Node `ImageResponse` `1200×630` PNG cards with bundled Inter TTF fonts rendering `₹` cleanly.

---

## Local Setup

Requirements: **Node.js ≥ 22**, **pnpm 10**, and local PostgreSQL binaries (`initdb`, `pg_ctl`, `psql` — no Docker required).

```bash
# 1. Install dependencies
pnpm install

# 2. Start project-local PostgreSQL cluster (port 54329, .data/pg)
pnpm db:local

# 3. Apply migrations & seed the 170-part Indian catalog + 120-day demo history
pnpm db:migrate
pnpm db:seed

# 4. Run development server (http://localhost:3000)
DEMO_MODE=1 pnpm dev
```

### Verification Commands

```bash
pnpm verify          # Full gate: lint + calm-check + typecheck + unit tests/coverage + data:validate + match:eval + ratchet + build + bundle:check + db:size + E2E
pnpm verify:fast     # Inner loop: lint + typecheck + unit tests
pnpm e2e:visual      # 44 Playwright visual regression baselines (11 routes × 2 viewports × 2 themes)
pnpm scrape --all --fixtures --dry-run
node scripts/lighthouse-audit.mjs
```

---

## Free-Tier Infrastructure Notes

- **Compute & CDN (Vercel Hobby):** Catalog reads hit tagged `unstable_cache` + edge `Cache-Control: public, s-maxage=3600, stale-while-revalidate=86400`; `/build` first-load JS stays around ~63 KB gz (cap 250 KB gz); `/api/catalog` stays well under 250 KB gz.
- **Database (Neon Free Tier):** Change-point price observations + daily rollups keep database size around ~13 MB (cap 50 MB). Set `DATABASE_URL` to Neon's pooled URL and `DEMO_MODE=0` in production, then run `pnpm db:purge-seed`.
- **Scheduled Ingestion (GitHub Actions):** Daily scrape (`17 21 * * *` = 02:47 IST, 45m timeout) writes directly to Postgres and calls `POST /api/revalidate` with `REVALIDATE_SECRET`; monthly `heartbeat.yml` prevents GitHub Actions cron suspension.

See [`docs/decisions.html`](docs/decisions.html), [`docs/store-recon.html`](docs/store-recon.html), and [`docs/reports/`](docs/reports/m9.html) for full architecture records and milestone verification reports.
