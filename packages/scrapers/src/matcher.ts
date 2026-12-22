import type { CatalogPart, PartCategory } from "@rig/schema";
import type { MatchDecision, MatchOverridesMap, RawListing } from "./types.ts";

const EXCLUDE_PATTERN =
  /\b(combo|bundle|refurb(?:ished)?|open[\s-]?box|used|renewed|kit\s+with|prebuilt|gaming\s+pc|desktop\s+pc|pc\s+build|waterblock|riser\s+cable|vertical\s+mount|bracket\s+only)\b/i;

const STOP_WORDS = new Set([
  "the",
  "for",
  "with",
  "and",
  "edition",
  "series",
  "gaming",
  "desktop",
  "processor",
  "graphics",
  "card",
  "motherboard",
  "memory",
  "ram",
  "ssd",
  "nvme",
  "hdd",
  "power",
  "supply",
  "smps",
  "cabinet",
  "case",
  "mid",
  "tower",
  "cooler",
  "liquid",
  "air",
  "cpu",
  "gpu",
  "ups",
  "monitor",
  "display",
  "black",
  "white",
  "rgb",
  "argb",
  "atx",
  "matx",
  "micro",
  "mini",
  "itx",
  "pcie",
  "gen4",
  "gen5",
  "ddr4",
  "ddr5",
  "modular",
  "fully",
  "semi",
  "80",
  "plus",
  "gold",
  "bronze",
  "platinum",
  "titanium",
  "amd",
  "intel",
  "nvidia",
  "geforce",
  "radeon",
  "ryzen",
  "core",
  "ultra",
  "socket",
  "am4",
  "am5",
  "lga1700",
  "lga1851",
  "in",
  "of",
  "to",
  "new",
  "official",
  "warranty",
]);

const BRAND_ALIASES: Record<string, string[]> = {
  amd: ["amd", "ryzen"],
  intel: ["intel", "arc"],
  nvidia: ["nvidia", "geforce"],
  asus: ["asus", "rog", "tuf", "prime"],
  msi: ["msi", "mag", "mpg", "pro"],
  gigabyte: ["gigabyte", "aorus", "windforce", "eagle"],
  asrock: ["asrock"],
  zotac: ["zotac"],
  sapphire: ["sapphire", "pulse", "nitro"],
  inno3d: ["inno3d"],
  galax: ["galax"],
  colorful: ["colorful"],
  corsair: ["corsair", "vengeance"],
  gskill: ["g.skill", "gskill", "flare", "trident", "ripjaws"],
  kingston: ["kingston", "fury"],
  crucial: ["crucial"],
  adata: ["adata", "xpg"],
  teamgroup: ["teamgroup", "t-force", "tforce"],
  wd: ["wd", "western digital", "wd_black", "wd blue"],
  samsung: ["samsung"],
  seagate: ["seagate", "barracuda"],
  deepcool: ["deepcool"],
  noctua: ["noctua"],
  arctic: ["arctic"],
  thermalright: ["thermalright"],
  coolermaster: ["cooler master", "coolermaster", "cm"],
  lianli: ["lian li", "lianli", "lancool"],
  nzxt: ["nzxt"],
  fractal: ["fractal", "fractal design"],
  montech: ["montech"],
  antec: ["antec"],
  antesports: ["ant esports", "antesports"],
  superflower: ["super flower", "superflower"],
  apc: ["apc", "schneider"],
  cyberpower: ["cyberpower"],
  microtek: ["microtek"],
  luminous: ["luminous"],
  lg: ["lg", "ultragear"],
  benq: ["benq", "mobiuz"],
  dell: ["dell", "alienware"],
  aoc: ["aoc"],
  acer: ["acer", "nitro"],
  viewsonic: ["viewsonic"],
};

export function normalizeMpn(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9.+-]+/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^[.+-]+|[.+-]+$/g, ""))
    .filter((t) => t.length >= 2);
}

function significantTokens(input: string): Set<string> {
  const out = new Set<string>();
  for (const tok of tokenize(input)) {
    if (!STOP_WORDS.has(tok)) out.add(tok);
  }
  return out;
}

function titleMatchesBrand(titleLower: string, brandId: string): boolean {
  const aliases = BRAND_ALIASES[brandId] ?? [brandId];
  return aliases.some((alias) => {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(titleLower);
  });
}

function extractGpuChip(text: string): string | null {
  const clean = text.toLowerCase().replace(/\s+/g, " ");
  const patterns = [
    /\b(rtx\s*50[5-9]0\s*(?:ti\s*super|ti|super)?)\b/,
    /\b(rtx\s*40[5-9]0\s*(?:ti\s*super|ti|super)?)\b/,
    /\b(rtx\s*30[5-9]0\s*(?:ti|super)?)\b/,
    /\b(rx\s*90[6-8]0\s*(?:xt|xtx|gre)?)\b/,
    /\b(rx\s*7[6-9]00\s*(?:xt|xtx|gre)?)\b/,
    /\b(rx\s*6[5-9]00\s*(?:xt|xtx)?)\b/,
    /\b(arc\s*[ab]\d{3})\b/,
  ];
  for (const re of patterns) {
    const m = clean.match(re);
    if (m?.[1]) return m[1].replace(/\s+/g, " ").trim();
  }
  return null;
}

function extractVramGb(text: string): number | null {
  const m = text.match(/\b(6|8|10|12|16|20|24|32)\s*gb\b/i);
  return m?.[1] ? Number(m[1]) : null;
}

function extractCpuModel(text: string): string | null {
  const clean = text.toLowerCase();
  // AMD Ryzen model tokens like 5600, 5600x, 5700x3d, 7600, 7600x, 7800x3d, 9800x3d, 9950x
  const amd = clean.match(/\b([3579]\d{3}(?:x3d|xt|x|g|gt|f)?)\b/);
  if (amd?.[1]) return amd[1];
  // Intel Core / Ultra model tokens like 12400f, 13600k, 14600kf, 14700k, 245k, 265k, 285k
  const intelLegacy = clean.match(/\b(1[234]\d{3}(?:ks|kf|k|f)?)\b/);
  if (intelLegacy?.[1]) return intelLegacy[1];
  const intelUltra = clean.match(/\bultra\s+[579]\s+(2\d{2}(?:kf|k|f)?)\b/);
  if (intelUltra?.[1]) return intelUltra[1];
  return null;
}

function extractRamCapacityGb(text: string): number | null {
  const kit = text.match(/\b(\d+)\s*gb\s*\(\s*(\d)\s*[x×]\s*(\d+)\s*gb\s*\)/i);
  if (kit?.[1]) return Number(kit[1]);
  const mul = text.match(/\b([124])\s*[x×]\s*(8|16|24|32|48|64)\s*gb\b/i);
  if (mul?.[1] && mul[2]) return Number(mul[1]) * Number(mul[2]);
  const single = text.match(/\b(8|16|32|48|64|96|128)\s*gb\b/i);
  return single?.[1] ? Number(single[1]) : null;
}

function extractRamType(text: string): "DDR4" | "DDR5" | null {
  const m = text.match(/\b(ddr[45])\b/i);
  return m?.[1] ? (m[1].toUpperCase() as "DDR4" | "DDR5") : null;
}

function extractRamModules(text: string): number | null {
  const kit = text.match(/\b([124])\s*[x×]\s*(?:8|16|24|32|48|64)\s*gb\b/i);
  if (kit?.[1]) return Number(kit[1]);
  if (/\b(?:single\s+stick|1\s*stick|single\s+module)\b/i.test(text)) return 1;
  if (/\b(?:dual\s+kit|2\s*sticks?)\b/i.test(text)) return 2;
  return null;
}

function extractRamCasLatency(text: string): number | null {
  const m = text.match(/\bcl\s*(\d{2})\b/i);
  return m?.[1] ? Number(m[1]) : null;
}

function extractRamSpeed(text: string): number | null {
  const m = text.match(
    /\b(2666|3000|3200|3600|4800|5200|5600|6000|6200|6400|6800|7200)\s*(?:mhz|mt\/s)?\b/i,
  );
  return m?.[1] ? Number(m[1]) : null;
}

function extractStorageCapacityGb(text: string): number | null {
  const tb = text.match(/\b(\d+(?:\.\d+)?)\s*tb\b/i);
  if (tb?.[1]) return Math.round(Number(tb[1]) * 1000);
  const gb = text.match(/\b(250|256|500|512|1000|1024|2000|4000)\s*gb\b/i);
  if (gb?.[1]) {
    const val = Number(gb[1]);
    return val === 1024 ? 1000 : val;
  }
  return null;
}

function extractPsuWattage(text: string): number | null {
  const m = text.match(
    /\b(450|500|550|600|650|750|850|1000|1050|1200|1300|1500|1600)\s*w(?:att)?s?\b/i,
  );
  if (m?.[1]) return Number(m[1]);
  // Handle model codes like RM750e, PN750M, HX1000i, A750GL, VS500L, SF750
  const embedded = text.match(
    /\b(?:rm|hx|sf|pn|pk|pm|vs|cx|tx|ax|cv|a|mwe|gx|v)(450|500|550|600|650|750|850|1000|1200)[a-z0-9]*\b/i,
  );
  return embedded?.[1] ? Number(embedded[1]) : null;
}

function extractUpsVa(text: string): number | null {
  const m = text.match(/\b(600|650|700|800|1000|1100|1200|1500|2000|2200|3000)\s*va\b/i);
  if (m?.[1]) return Number(m[1]);
  const model = text.match(
    /\b(?:bx|br|smc|ut|bu|ls)(600|650|1000|1100|1500|2000|2200)[a-z0-9]*\b/i,
  );
  return model?.[1] ? Number(model[1]) : null;
}

function extractChipset(text: string): string | null {
  const m = text.match(/\b([abxz]\d{3}m?(?:e)?)\b/i);
  return m?.[1] ? m[1].toUpperCase() : null;
}

function extractMonitorSize(text: string): number | null {
  const m = text.match(/\b(23\.8|24|24\.5|27|28|31\.5|32|34)\s*(?:"|inch|in\b)/i);
  return m?.[1] ? Number(m[1]) : null;
}

function passesHardGate(title: string, part: CatalogPart): boolean {
  const titleLower = title.toLowerCase();

  switch (part.category) {
    case "cpu": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingModel = extractCpuModel(title);
      const partModel = extractCpuModel(part.name);
      if (!listingModel || !partModel || listingModel !== partModel) return false;
      return true;
    }

    case "gpu": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingChip = extractGpuChip(title);
      const partChip = extractGpuChip(part.specs.chip ?? part.name);
      if (!listingChip || !partChip || listingChip !== partChip) return false;
      const listingVram = extractVramGb(title);
      if (
        listingVram !== null &&
        part.specs.vram_gb !== null &&
        listingVram !== part.specs.vram_gb
      ) {
        return false;
      }
      return true;
    }

    case "motherboard": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingChipset = extractChipset(title);
      const partChipset = part.specs.chipset?.toUpperCase() ?? extractChipset(part.name);
      if (listingChipset && partChipset) {
        // B650M vs B650 must match base chipset digits (allow B650M to match chipset B650 only if board name also has B650M)
        const baseA = listingChipset.replace(/M$/, "");
        const baseB = partChipset.replace(/M$/, "");
        if (baseA !== baseB) return false;
        const listingHasM = listingChipset.endsWith("M");
        const partNameHasM = /\b[abxz]\d{3}m\b/i.test(part.name);
        if (listingHasM !== partNameHasM) return false;
      } else {
        return false;
      }
      const listingMem = extractRamType(title);
      if (listingMem && part.specs.memory_type && listingMem !== part.specs.memory_type) {
        return false;
      }
      const listingNoWifi = /\b(?:non[\s-]?wi-?fi|no\s+wi-?fi)\b/i.test(title);
      const listingWifi = !listingNoWifi && /\bwi-?fi\b/i.test(title);
      const partWifi = /\bwi-?fi\b/i.test(part.name);
      if (listingWifi !== partWifi) return false;
      // Check board suffix variants like B650M-A vs B650M-B vs B650M-P
      const listingVariant = title.match(/\b([abxz]\d{3}m?-[a-z0-9]+)\b/i)?.[1]?.toUpperCase();
      const partVariant = part.name.match(/\b([abxz]\d{3}m?-[a-z0-9]+)\b/i)?.[1]?.toUpperCase();
      if (listingVariant && partVariant && listingVariant !== partVariant) return false;
      return true;
    }

    case "memory": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingType = extractRamType(title);
      if (listingType && part.specs.type && listingType !== part.specs.type) return false;
      const listingCap = extractRamCapacityGb(title);
      const partCap =
        part.specs.modules && part.specs.module_gb
          ? part.specs.modules * part.specs.module_gb
          : null;
      if (!listingCap || !partCap || listingCap !== partCap) return false;
      const listingModules = extractRamModules(title);
      if (
        listingModules !== null &&
        part.specs.modules !== null &&
        listingModules !== part.specs.modules
      ) {
        return false;
      }
      const listingSpeed = extractRamSpeed(title);
      if (listingSpeed && part.specs.speed_mt_s && listingSpeed !== part.specs.speed_mt_s) {
        return false;
      }
      const listingCl = extractRamCasLatency(title);
      if (
        listingCl !== null &&
        part.specs.cas_latency !== null &&
        listingCl !== part.specs.cas_latency
      ) {
        return false;
      }
      const ramSeriesRe =
        /\b(flare|ripjaws|trident|vengeance|dominator|fury|lancer|delta|vulcan)\b/i;
      const listingSeries = title.match(ramSeriesRe)?.[1]?.toLowerCase();
      const partSeries = `${part.name} ${part.series ?? ""}`.match(ramSeriesRe)?.[1]?.toLowerCase();
      if (listingSeries && partSeries && listingSeries !== partSeries) {
        return false;
      }
      return true;
    }

    case "storage": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingCap = extractStorageCapacityGb(title);
      if (!listingCap || !part.specs.capacity_gb) return false;
      const normPartCap = part.specs.capacity_gb === 1024 ? 1000 : part.specs.capacity_gb;
      if (listingCap !== normPartCap) return false;
      // Require at least one non-generic model token overlap
      const partModelTokens = [...significantTokens(part.name)].filter(
        (t) => !/^\d+(?:gb|tb)$/.test(t) && t !== part.brandId,
      );
      const titleTokens = significantTokens(title);
      return partModelTokens.some((t) => titleTokens.has(t));
    }

    case "psu": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingW = extractPsuWattage(title);
      if (!listingW || !part.specs.wattage_w || listingW !== part.specs.wattage_w) return false;
      return true;
    }

    case "cpu_cooler": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingRad = title.match(/\b(120|240|280|360)\s*(?:mm)?\b/i);
      if (part.specs.type === "aio") {
        if (
          listingRad?.[1] &&
          part.specs.radiator_mm &&
          Number(listingRad[1]) !== part.specs.radiator_mm
        ) {
          return false;
        }
      } else if (/\b(?:aio|liquid\s+cooler|240mm|280mm|360mm)\b/i.test(title)) {
        return false;
      }
      // Require distinctive model token overlap (e.g. ak400, le520, nh-l9a, lf3)
      const partModelTokens = [...significantTokens(part.name)].filter(
        (t) =>
          t !== part.brandId &&
          !/^(?:120|240|280|360)(?:mm)?$|^(?:mm|aio|pro|plus|iii|ii|am5|am4|se)$/.test(t) &&
          /[a-z]/.test(t) &&
          /\d/.test(t),
      );
      const titleTokens = significantTokens(title);
      if (partModelTokens.length > 0 && !partModelTokens.some((t) => titleTokens.has(t))) {
        return false;
      }
      return true;
    }

    case "case": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const partModelTokens = [...significantTokens(part.name)].filter(
        (t) => t !== part.brandId && /\d/.test(t),
      );
      const titleTokens = significantTokens(title);
      if (partModelTokens.length > 0 && !partModelTokens.some((t) => titleTokens.has(t))) {
        return false;
      }
      return true;
    }

    case "ups": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingVa = extractUpsVa(title);
      if (!listingVa || !part.specs.va || listingVa !== part.specs.va) return false;
      return true;
    }

    case "monitor": {
      if (!titleMatchesBrand(titleLower, part.brandId)) return false;
      const listingSize = extractMonitorSize(title);
      if (listingSize && part.specs.size_in && Math.abs(listingSize - part.specs.size_in) > 0.6) {
        return false;
      }
      const partModelTokens = [...significantTokens(part.name)].filter(
        (t) => t !== part.brandId && /[a-z]/.test(t) && /\d/.test(t) && !/^\d+hz$|^\d+p$/.test(t),
      );
      const titleTokens = significantTokens(title);
      if (partModelTokens.length > 0 && !partModelTokens.some((t) => titleTokens.has(t))) {
        return false;
      }
      return true;
    }
  }
}

function jaccardAndBonusScore(title: string, part: CatalogPart): number {
  const a = significantTokens(title);
  const b = significantTokens(part.name);
  if (b.size === 0) return 0;

  let inter = 0;
  for (const tok of b) {
    if (a.has(tok)) inter += 1;
  }

  // Asymmetric coverage matters for verbose Indian retailer titles ("ASUS Dual RX 7600 V2 OC Edition 8GB GDDR6 Graphics Card...")
  const recallOnPart = inter / b.size;
  const union = a.size + b.size - inter;
  const jaccard = union > 0 ? inter / union : 0;

  let score = 0.72 * recallOnPart + 0.28 * jaccard;

  // Bonus for OC flag agreement
  const titleOc = /\boc\b/i.test(title);
  const partOc = /\boc\b/i.test(part.name);
  if (titleOc === partOc) score += 0.06;

  // Bonus for series token presence
  if (part.series) {
    const seriesTokens = significantTokens(part.series);
    if (seriesTokens.size > 0 && [...seriesTokens].every((t) => a.has(t))) {
      score += 0.06;
    }
  }

  // Small penalty if title mentions a conflicting variant tag (e.g. White when part isn't White)
  const titleWhite = /\bwhite\b/i.test(title);
  const partWhite = /\bwhite\b/i.test(part.name);
  if (titleWhite !== partWhite) score -= 0.04;

  // Exact full model containment bonus (all significant tokens of part.name appear in title).
  // CPUs often have a single model token after stop-words (e.g. "5600", "7800x3d", "i5-12400f")
  // and passesHardGate() already enforces exact CPU model + brand match.
  if (inter === b.size && (b.size >= 2 || (part.category === "cpu" && b.size === 1))) {
    score = Math.max(score, 0.93);
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(4))));
}

export class CatalogMatcher {
  private readonly partsByCategory = new Map<PartCategory, CatalogPart[]>();
  private readonly mpnIndex = new Map<string, CatalogPart[]>();
  private readonly partById = new Map<string, CatalogPart>();
  private readonly overrides: MatchOverridesMap;

  constructor(catalog: readonly CatalogPart[], overrides: MatchOverridesMap = {}) {
    this.overrides = overrides;
    for (const part of catalog) {
      this.partById.set(part.id, part);
      const list = this.partsByCategory.get(part.category) ?? [];
      list.push(part);
      this.partsByCategory.set(part.category, list);

      for (const mpn of part.mpns) {
        const norm = normalizeMpn(mpn);
        if (norm.length >= 4) {
          const existing = this.mpnIndex.get(norm) ?? [];
          existing.push(part);
          this.mpnIndex.set(norm, existing);
        }
      }
    }
  }

  match(retailerId: string, listing: RawListing): MatchDecision {
    // Stage 1: Exclude
    if (EXCLUDE_PATTERN.test(listing.title)) {
      return {
        status: "excluded",
        partId: null,
        score: 0,
        stage: "exclude",
        reason: "Title matched exclusion rule (combo/bundle/refurb/prebuilt/accessory)",
      };
    }

    // Stage 2: Override
    const overrideKey = `${retailerId}:${listing.retailerSku}`;
    const overrideVal = this.overrides[overrideKey];
    if (overrideVal) {
      if (overrideVal === "reject") {
        return {
          status: "rejected",
          partId: null,
          score: 0,
          stage: "override",
          reason: `Explicitly rejected in match-overrides.json (${overrideKey})`,
        };
      }
      if (this.partById.has(overrideVal)) {
        return {
          status: "confirmed",
          partId: overrideVal,
          score: 1,
          stage: "override",
          reason: `Confirmed via match-overrides.json (${overrideKey})`,
        };
      }
    }

    // Stage 3: MPN match (explicit mpn field OR alphanumeric token in title matching catalog MPN in same category)
    const candidateMpns: string[] = [];
    if (listing.mpn) {
      const norm = normalizeMpn(listing.mpn);
      if (norm.length >= 4) candidateMpns.push(norm);
    }
    const titleTokens = listing.title.match(/[A-Za-z0-9][A-Za-z0-9-]{4,}/g) ?? [];
    for (const tok of titleTokens) {
      const norm = normalizeMpn(tok);
      if (norm.length >= 5) candidateMpns.push(norm);
    }

    for (const norm of candidateMpns) {
      const hits = this.mpnIndex.get(norm);
      if (!hits || hits.length === 0) continue;
      const sameCat = hits.filter((p) => p.category === listing.categoryHint);
      if (sameCat.length === 1 && sameCat[0]) {
        return {
          status: "auto",
          partId: sameCat[0].id,
          score: 1,
          stage: "mpn",
          reason: `Exact MPN match (${norm})`,
        };
      }
    }

    // Stage 4: Category fingerprint + hard gates + Jaccard/coverage scoring
    const pool = this.partsByCategory.get(listing.categoryHint) ?? [];
    const scored: Array<{ part: CatalogPart; score: number }> = [];

    for (const part of pool) {
      if (!passesHardGate(listing.title, part)) continue;
      const score = jaccardAndBonusScore(listing.title, part);
      scored.push({ part, score });
    }

    if (scored.length === 0) {
      return {
        status: "unmatched",
        partId: null,
        score: 0,
        stage: "none",
        reason: "No candidate passed category hard gates",
      };
    }

    scored.sort((x, y) => {
      if (y.score !== x.score) return y.score - x.score;
      return x.part.id.localeCompare(y.part.id);
    });

    const best = scored[0];
    const second = scored[1];
    if (!best) {
      return {
        status: "unmatched",
        partId: null,
        score: 0,
        stage: "none",
        reason: "No candidate available",
      };
    }

    // Ambiguity guard: top two candidates within 0.03 -> never auto
    if (second && best.score - second.score < 0.03 && best.score >= 0.7) {
      return {
        status: "pending",
        partId: best.part.id,
        score: best.score,
        stage: "fingerprint",
        reason: `Ambiguous top candidates (${best.part.id}=${best.score} vs ${second.part.id}=${second.score})`,
      };
    }

    if (best.score >= 0.9) {
      return {
        status: "auto",
        partId: best.part.id,
        score: best.score,
        stage: "fingerprint",
        reason: `Fingerprint auto-match (score ${best.score})`,
      };
    }

    if (best.score >= 0.7) {
      return {
        status: "pending",
        partId: best.part.id,
        score: best.score,
        stage: "fingerprint",
        reason: `Fingerprint review candidate (score ${best.score})`,
      };
    }

    return {
      status: "unmatched",
      partId: null,
      score: best.score,
      stage: "fingerprint",
      reason: `Best score ${best.score} below 0.70 threshold`,
    };
  }
}
