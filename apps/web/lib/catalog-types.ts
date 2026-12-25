import type { CatalogPart } from "@rig/schema";

export interface CatalogOffer {
  retailerId: string;
  priceInr: number;
  mrpInr: number | null;
  stock: "in_stock" | "out_of_stock" | "preorder" | "unknown";
  seenAt: string;
  url: string;
  source: "scrape" | "seed";
}

export interface CatalogRetailerInfo {
  id: string;
  name: string;
  baseUrl: string;
}

export type CatalogSnapshotPart = CatalogPart & {
  brand: string;
  imageUrl?: string | null;
  best: CatalogOffer | null;
  offers: CatalogOffer[];
};

export interface CatalogSnapshot {
  generatedAt: string;
  demo: boolean;
  retailers: Record<string, CatalogRetailerInfo>;
  parts: CatalogSnapshotPart[];
}
