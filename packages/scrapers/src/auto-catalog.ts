import { createHash } from "node:crypto";
import type { PartCategory, SpecSource } from "@rig/schema";
import { SPEC_SCHEMAS_BY_CATEGORY } from "@rig/schema";
import { normalizeMpn } from "./matcher.ts";
import type { RawListing } from "./types.ts";

export interface AutoCatalogPartCandidate {
  id: string;
  category: PartCategory;
  brandId: string;
  brandName: string;
  name: string;
  mpns: string[];
  specs: Record<string, unknown>;
  specSources: SpecSource[];
  imageUrl: string | null;
}

const KNOWN_BRANDS: Array<{ id: string; name: string; rx: RegExp }> = [
  { id: "amd", name: "AMD", rx: /\b(amd|ryzen|radeon)\b/i },
  { id: "intel", name: "Intel", rx: /\b(intel|core\s+(?:i[3579]|ultra)|arc\s+[ab]\d{3})\b/i },
  {
    id: "asus",
    name: "ASUS",
    rx: /\b(asus|rog\s+strix|rog\s+maximus|rog\s+crosshair|tuf\s+gaming|proart)\b/i,
  },
  { id: "msi", name: "MSI", rx: /\b(msi|mag\s+|mpg\s+|meg\s+|pro\s+[abxz]\d{3})\b/i },
  { id: "gigabyte", name: "Gigabyte", rx: /\b(gigabyte|aorus)\b/i },
  { id: "asrock", name: "ASRock", rx: /\basrock\b/i },
  { id: "zotac", name: "ZOTAC", rx: /\bzotac\b/i },
  { id: "sapphire", name: "Sapphire", rx: /\bsapphire\b/i },
  { id: "inno3d", name: "INNO3D", rx: /\binno3d\b/i },
  { id: "galax", name: "GALAX", rx: /\bgalax\b/i },
  { id: "colorful", name: "Colorful", rx: /\b(colorful|igame)\b/i },
  { id: "powercolor", name: "PowerColor", rx: /\bpowercolor\b/i },
  { id: "xfx", name: "XFX", rx: /\bxfx\b/i },
  { id: "pny", name: "PNY", rx: /\bpny\b/i },
  { id: "sparkle", name: "Sparkle", rx: /\bsparkle\b/i },
  { id: "corsair", name: "Corsair", rx: /\bcorsair\b/i },
  { id: "gskill", name: "G.Skill", rx: /\b(g\.?\s*skill|trident\s*z|ripjaws|flare\s*x5)\b/i },
  { id: "kingston", name: "Kingston", rx: /\b(kingston|fury\s+beast|fury\s+renegade)\b/i },
  { id: "crucial", name: "Crucial", rx: /\bcrucial\b/i },
  { id: "adata", name: "ADATA XPG", rx: /\b(adata|xpg)\b/i },
  { id: "teamgroup", name: "TeamGroup", rx: /\b(team\s*group|t[\s-]?force|t[\s-]?create)\b/i },
  { id: "patriot", name: "Patriot", rx: /\b(patriot|viper)\b/i },
  { id: "lexar", name: "Lexar", rx: /\blexar\b/i },
  { id: "biwin", name: "Biwin", rx: /\b(biwin|predator\s+(?:vesta|hera|gm\d))\b/i },
  { id: "klevv", name: "KLEVV", rx: /\bklevv\b/i },
  {
    id: "wd",
    name: "Western Digital",
    rx: /\b(wd[\s_]?black|wd[\s_]?blue|wd[\s_]?green|western\s+digital)\b/i,
  },
  { id: "samsung", name: "Samsung", rx: /\bsamsung\b/i },
  { id: "seagate", name: "Seagate", rx: /\b(seagate|barracuda|firecuda|ironwolf)\b/i },
  { id: "kioxia", name: "KIOXIA", rx: /\bkioxia\b/i },
  { id: "sandisk", name: "SanDisk", rx: /\bsandisk\b/i },
  { id: "transcend", name: "Transcend", rx: /\btranscend\b/i },
  { id: "evm", name: "EVM", rx: /\bevm\b/i },
  { id: "deepcool", name: "DeepCool", rx: /\bdeepcool\b/i },
  { id: "noctua", name: "Noctua", rx: /\bnoctua\b/i },
  { id: "arctic", name: "ARCTIC", rx: /\barctic\b/i },
  { id: "thermalright", name: "Thermalright", rx: /\bthermalright\b/i },
  { id: "coolermaster", name: "Cooler Master", rx: /\bcooler\s*master\b/i },
  { id: "lianli", name: "Lian Li", rx: /\blian\s*li\b/i },
  { id: "nzxt", name: "NZXT", rx: /\bnzxt\b/i },
  { id: "fractal", name: "Fractal Design", rx: /\bfractal\b/i },
  { id: "montech", name: "Montech", rx: /\bmontech\b/i },
  { id: "antec", name: "Antec", rx: /\bantec\b/i },
  { id: "antesports", name: "Ant Esports", rx: /\bant\s*esports\b/i },
  { id: "phanteks", name: "Phanteks", rx: /\bphanteks\b/i },
  { id: "thermaltake", name: "Thermaltake", rx: /\bthermaltake\b/i },
  { id: "silverstone", name: "SilverStone", rx: /\bsilverstone\b/i },
  { id: "cougar", name: "Cougar", rx: /\bcougar\b/i },
  { id: "gamdias", name: "GAMDIAS", rx: /\bgamdias\b/i },
  { id: "circle", name: "Circle", rx: /\bcircle\b/i },
  { id: "zebronics", name: "Zebronics", rx: /\bzebronics\b/i },
  { id: "seasonic", name: "Seasonic", rx: /\bseasonic\b/i },
  { id: "superflower", name: "Super Flower", rx: /\bsuper\s*flower\b/i },
  { id: "fsp", name: "FSP", rx: /\bfsp\b/i },
  { id: "bequiet", name: "be quiet!", rx: /\bbe\s*quiet\b/i },
  { id: "apc", name: "APC", rx: /\b(apc|schneider)\b/i },
  { id: "cyberpower", name: "CyberPower", rx: /\bcyber\s*power\b/i },
  { id: "microtek", name: "Microtek", rx: /\bmicrotek\b/i },
  { id: "luminous", name: "Luminous", rx: /\bluminous\b/i },
  { id: "lg", name: "LG", rx: /\b(lg\b|ultragear)\b/i },
  { id: "benq", name: "BenQ", rx: /\b(benq|mobiuz|zowie)\b/i },
  { id: "dell", name: "Dell", rx: /\b(dell|alienware)\b/i },
  { id: "aoc", name: "AOC", rx: /\baoc\b/i },
  { id: "acer", name: "Acer", rx: /\b(acer|nitro\s+v|predator\s+x)\b/i },
  { id: "viewsonic", name: "ViewSonic", rx: /\bviewsonic\b/i },
  { id: "hp", name: "HP", rx: /\bhp\b/i },
  { id: "lenovo", name: "Lenovo", rx: /\blenovo\b/i },
  { id: "nvidia", name: "NVIDIA", rx: /\b(nvidia|geforce)\b/i },
];

const GLOBAL_JUNK_RE =
  /\b(combo|bundle|refurb(?:ished)?|open[\s-]?box|used|renewed|prebuilt|gaming\s+pc|desktop\s+pc|pc\s+build|waterblock|riser\s+cable|vertical\s+mount|bracket|thermal\s+paste|thermal\s+pad|heatsink\s+only|enclosure|docking|adapter|converter|splitter|hub|cable|extension|sleeve|mouse|keyboard|headset|earphone|webcam|chair|desk|mousepad|pendrive|flash\s+drive|memory\s+card|micro\s?sd|sd\s+card|monitor\s+arm|monitor\s+stand|vesa\s+mount|wall\s+mount|power\s+bank|cctv|replacement\s+battery|laptop\s+charger|server\s+rack)\b/i;

function detectBrand(title: string): { id: string; name: string } {
  for (const b of KNOWN_BRANDS) {
    if (b.rx.test(title)) return { id: b.id, name: b.name };
  }
  return { id: "generic", name: "Generic" };
}

function cleanDisplayName(raw: string): string {
  return raw
    .replace(/\s*\|\s*.+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
}

function isUsableMpn(raw: string | undefined): string | null {
  if (!raw) return null;
  const norm = normalizeMpn(raw);
  // Require alphanumeric (both letters and digits) and reasonable length so numeric Shopify IDs aren't treated as MPNs
  if (norm.length < 6 || norm.length > 32) return null;
  if (!/[A-Z]/.test(norm) || !/\d/.test(norm)) return null;
  return norm;
}

function buildCanonicalId(
  category: PartCategory,
  brandId: string,
  title: string,
  mpn: string | null,
): string {
  if (mpn) {
    const clean = mpn.toLowerCase().replace(/[^a-z0-9]/g, "");
    return `auto-${category}-${clean}`.slice(0, 72);
  }
  const normalized = title
    .toLowerCase()
    .replace(
      /\b(desktop|gaming|series|edition|with|and|for|the|processor|graphics|card|motherboard|memory|ram|cabinet|case|power|supply|smps|monitor|cooler|ssd|nvme|internal|drive|black|white|rgb|argb)\b/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const hash = createHash("sha1")
    .update(`${category}:${brandId}:${normalized}`)
    .digest("hex")
    .slice(0, 8);
  const slug = normalized.slice(0, 36).replace(/-+$/g, "") || "item";
  return `auto-${category}-${slug}-${hash}`.slice(0, 72);
}

function parseMemorySpecs(title: string): Record<string, unknown> | null {
  if (
    /\b(so[\s-]?dimm|sodimm|laptop|notebook|ecc|rdimm|lrdimm|registered|server|ddr3|ddr2|ddr1|pulled[\s-]?out)\b/i.test(
      title,
    )
  ) {
    return null;
  }
  const typeMatch = title.match(/\b(DDR[45])\b/i);
  if (!typeMatch?.[1]) return null;
  const type = typeMatch[1].toUpperCase() as "DDR4" | "DDR5";

  // Match kit notation like "2x16GB", "16GBx2", "(2 x 16 GB)", "( 8GB x 2 )"
  let modules: number | null = null;
  let moduleGb: number | null = null;

  const multA = title.match(/\b([124])\s*[x×*]\s*(\d{1,3})\s*gb\b/i);
  const multB = title.match(/\b(\d{1,3})\s*gb\s*[x×*]\s*([124])\b/i);
  if (multA?.[1] && multA[2]) {
    modules = Number(multA[1]);
    moduleGb = Number(multA[2]);
  } else if (multB?.[1] && multB[2]) {
    moduleGb = Number(multB[1]);
    modules = Number(multB[2]);
  } else {
    const cap = title.match(/\b(8|16|24|32|48|64|96|128)\s*gb\b/i);
    if (!cap?.[1]) return null;
    const total = Number(cap[1]);
    if (/\b(dual[\s-]?channel|kit\s+of\s+2|2\s*sticks?)\b/i.test(title) && total >= 16) {
      modules = 2;
      moduleGb = Math.round(total / 2);
    } else {
      modules = 1;
      moduleGb = total;
    }
  }

  if (!modules || !moduleGb || moduleGb < 4 || moduleGb > 64) return null;

  const speedMatch = title.match(/\b([2-9]\d{3})\s*(?:mhz|mt\/s|mt)/i);
  const speedMtS = speedMatch?.[1] ? Number(speedMatch[1]) : type === "DDR5" ? 5600 : 3200;
  const clMatch = title.match(/\bCL\s*(\d{2})\b/i);
  const casLatency = clMatch?.[1] ? Number(clMatch[1]) : null;
  const hasExpo = /\bexpo\b/i.test(title);
  const hasXmp = /\bxmp\b/i.test(title);
  const profile = hasExpo && hasXmp ? "both" : hasExpo ? "EXPO" : hasXmp ? "XMP" : "none";

  return {
    type,
    modules,
    module_gb: moduleGb,
    speed_mt_s: speedMtS >= 2133 && speedMtS <= 9600 ? speedMtS : null,
    cas_latency: casLatency && casLatency >= 10 && casLatency <= 60 ? casLatency : null,
    height_mm: null,
    profile,
  };
}

function parseCpuSpecs(title: string): Record<string, unknown> | null {
  if (/\b(xeon|epyc|threadripper|cooler|motherboard|combo)\b/i.test(title)) return null;

  const ryzen = title.match(/\bryzen\s*[3579]\s*(\d{4}[a-z0-9]*)\b/i);
  const intelCore = title.match(/\bcore\s*i[3579][\s-]*(\d{4,5}[a-z]*)\b/i);
  const intelUltra = title.match(/\bcore\s*ultra\s*[579][\s-]*(\d{3}[a-z]*)\b/i);

  if (ryzen?.[1]) {
    const model = ryzen[1].toUpperCase();
    const gen = Number(model[0]);
    const isAm5 = gen >= 7;
    const isAm4 = gen >= 3 && gen <= 5;
    if (!isAm5 && !isAm4) return null;
    const isF = model.endsWith("F");
    const hasIgpu = isAm5 ? !isF : model.endsWith("G") || model.endsWith("GT");
    return {
      socket: isAm5 ? "AM5" : "AM4",
      family: `Ryzen ${gen}000`,
      cores: null,
      threads: null,
      boost_ghz: null,
      tdp_w: model.includes("X3D") ? 120 : model.endsWith("X") ? 105 : 65,
      peak_w: model.includes("X3D") ? 142 : model.endsWith("X") ? 142 : 88,
      igpu: hasIgpu,
      memory_types: isAm5 ? ["DDR5"] : ["DDR4"],
      max_memory_mt_s: isAm5 ? { DDR5: 5600 } : { DDR4: 3200 },
      pcie_gen: isAm5 ? 5 : 4,
      bundled_cooler: !model.endsWith("X") && !model.includes("X3D"),
      bundled_cooler_class_w: !model.endsWith("X") && !model.includes("X3D") ? 65 : null,
    };
  }

  if (intelCore?.[1]) {
    const model = intelCore[1].toUpperCase();
    const gen = Number(model.slice(0, 2));
    if (gen < 12 || gen > 14) return null;
    const isK = model.includes("K");
    const isF = model.includes("F");
    return {
      socket: "LGA1700",
      family: `Core ${gen}th Gen`,
      cores: null,
      threads: null,
      boost_ghz: null,
      tdp_w: isK ? 125 : 65,
      peak_w: isK ? 220 : 148,
      igpu: !isF,
      memory_types: ["DDR4", "DDR5"],
      max_memory_mt_s: { DDR4: 3200, DDR5: 5600 },
      pcie_gen: 5,
      bundled_cooler: !isK,
      bundled_cooler_class_w: !isK ? 65 : null,
    };
  }

  if (intelUltra?.[1]) {
    const model = intelUltra[1].toUpperCase();
    const isF = model.includes("F");
    return {
      socket: "LGA1851",
      family: "Core Ultra 200",
      cores: null,
      threads: null,
      boost_ghz: null,
      tdp_w: 125,
      peak_w: 220,
      igpu: !isF,
      memory_types: ["DDR5"],
      max_memory_mt_s: { DDR5: 6400 },
      pcie_gen: 5,
      bundled_cooler: false,
      bundled_cooler_class_w: null,
    };
  }

  return null;
}

function parseMotherboardSpecs(title: string): Record<string, unknown> | null {
  const chipMatch = title.match(
    /\b(A520|B450|B550|X570|A620|B650E?|B840|B850|X670E?|X870E?|H610|B660|B760|Z690|Z790|H810|B860|Z890)(M|I)?\b/i,
  );
  if (!chipMatch?.[1]) return null;
  const chipset = chipMatch[1].toUpperCase();
  const suffix = (chipMatch[2] ?? "").toUpperCase();

  let socket: "AM4" | "AM5" | "LGA1700" | "LGA1851";
  let defaultMem: "DDR4" | "DDR5" = "DDR5";
  if (/^(A520|B450|B550|X570)$/.test(chipset)) {
    socket = "AM4";
    defaultMem = "DDR4";
  } else if (/^(A620|B650E?|B840|B850|X670E?|X870E?)$/.test(chipset)) {
    socket = "AM5";
    defaultMem = "DDR5";
  } else if (/^(H610|B660|B760|Z690|Z790)$/.test(chipset)) {
    socket = "LGA1700";
    defaultMem = /\b(d4|ddr4)\b/i.test(title) ? "DDR4" : "DDR5";
  } else {
    socket = "LGA1851";
    defaultMem = "DDR5";
  }

  const memType: "DDR4" | "DDR5" = /\bddr4\b/i.test(title)
    ? "DDR4"
    : /\bddr5\b/i.test(title)
      ? "DDR5"
      : defaultMem;

  const formFactor: "E-ATX" | "ATX" | "mATX" | "Mini-ITX" =
    /\b(mini[\s-]?itx|itx)\b/i.test(title) || suffix === "I"
      ? "Mini-ITX"
      : /\b(e[\s-]?atx|eatx)\b/i.test(title)
        ? "E-ATX"
        : /\b(m[\s-]?atx|micro[\s-]?atx)\b/i.test(title) || suffix === "M"
          ? "mATX"
          : "ATX";

  const dimmSlots = formFactor === "Mini-ITX" ? 2 : 4;
  const wifi = /\b(wi[\s-]?fi|wifi|ax|wifi\s*[67])\b/i.test(title);

  return {
    socket,
    chipset,
    form_factor: formFactor,
    memory_type: memType,
    dimm_slots: dimmSlots,
    max_memory_gb: memType === "DDR5" ? (dimmSlots === 4 ? 192 : 96) : dimmSlots === 4 ? 128 : 64,
    max_memory_mt_s: null,
    m2_slots: [{ lengths: ["2280"], pcie_gen: socket === "AM4" ? 4 : 4 }],
    sata_ports: 4,
    eps_required: "8",
    wifi,
    bt: wifi,
    cpu_support: null,
    bios_flashback: null,
  };
}

const GPU_TBP_ESTIMATE: Array<[RegExp, number]> = [
  [/rtx\s*5090/i, 575],
  [/rtx\s*5080/i, 360],
  [/rtx\s*5070\s*ti/i, 300],
  [/rtx\s*5070/i, 250],
  [/rtx\s*5060\s*ti/i, 180],
  [/rtx\s*5060/i, 145],
  [/rtx\s*4090/i, 450],
  [/rtx\s*4080/i, 320],
  [/rtx\s*4070\s*ti/i, 285],
  [/rtx\s*4070\s*super/i, 220],
  [/rtx\s*4070/i, 200],
  [/rtx\s*4060\s*ti/i, 165],
  [/rtx\s*4060/i, 115],
  [/rtx\s*3060/i, 170],
  [/rtx\s*3050/i, 115],
  [/gtx\s*1660/i, 120],
  [/gtx\s*1650/i, 75],
  [/gtx\s*1050/i, 75],
  [/gt\s*1030/i, 30],
  [/gt\s*730/i, 38],
  [/gt\s*710/i, 19],
  [/rx\s*9070\s*xt/i, 304],
  [/rx\s*9070/i, 220],
  [/rx\s*9060\s*xt/i, 160],
  [/rx\s*7900\s*xtx/i, 355],
  [/rx\s*7900\s*xt/i, 315],
  [/rx\s*7800\s*xt/i, 263],
  [/rx\s*7700\s*xt/i, 245],
  [/rx\s*7600/i, 165],
  [/rx\s*6600/i, 132],
  [/rx\s*6500\s*xt/i, 107],
  [/rx\s*6400/i, 53],
  [/arc\s*b580/i, 190],
  [/arc\s*b570/i, 150],
  [/arc\s*a770/i, 225],
  [/arc\s*a750/i, 225],
  [/arc\s*a580/i, 185],
  [/arc\s*a380/i, 75],
  [/arc\s*a310/i, 50],
];

function parseGpuSpecs(title: string): Record<string, unknown> | null {
  const chipMatch = title.match(
    /\b((?:rtx|gtx)\s*\d{4}(?:\s*(?:ti\s*super|ti|super))?|rx\s*\d{4}(?:\s*(?:xtx|xt|gre))?|arc\s*[ab]\d{3})\b/i,
  );
  if (!chipMatch?.[1]) return null;
  const chip = chipMatch[1].replace(/\s+/g, " ").toUpperCase();
  const vramMatch = title.match(/\b(4|6|8|10|12|16|20|24|32)\s*gb\b/i);
  const vramGb = vramMatch?.[1] ? Number(vramMatch[1]) : null;
  const vendor = chip.startsWith("RX") ? "amd" : chip.startsWith("ARC") ? "intel" : "nvidia";
  const tbpEntry = GPU_TBP_ESTIMATE.find(([rx]) => rx.test(chip));

  return {
    chip,
    vram_gb: vramGb,
    length_mm: null,
    height_mm: null,
    slots: null,
    tbp_w: tbpEntry ? tbpEntry[1] : 180,
    power_connectors: null,
    adapter_8pin_count: null,
    vendor,
    nvenc: vendor === "nvidia",
    cuda: vendor === "nvidia",
    outputs: null,
  };
}

function parseStorageSpecs(title: string): Record<string, unknown> | null {
  if (/\b(external|portable|usb|enclosure|nas\s+bay)\b/i.test(title)) return null;
  const tbMatch = title.match(/\b(\d{1,2})\s*tb\b/i);
  const gbMatch = title.match(/\b(\d{3,4})\s*gb\b/i);
  const capacityGb = tbMatch?.[1]
    ? Number(tbMatch[1]) * 1000
    : gbMatch?.[1]
      ? Number(gbMatch[1])
      : null;
  if (!capacityGb || capacityGb < 120 || capacityGb > 24000) return null;

  const isM2Sata = /\bm\.?2\s*sata\b/i.test(title) || /\bsata\s*m\.?2\b/i.test(title);
  const isNvme = /\b(nvme|pcie|gen\s*[345]|m\.?2)\b/i.test(title) && !isM2Sata;
  const isHdd = /\b(hdd|hard\s*drive|hard\s*disk|7200\s*rpm|5400\s*rpm|barracuda|ironwolf)\b/i.test(
    title,
  );
  const genMatch = title.match(/\b(?:gen\s*|pcie\s*)([345])(?:\.0)?(?:\s*x[24])?\b/i);
  const pcieGen = isNvme ? (genMatch?.[1] ? Number(genMatch[1]) : 4) : null;
  const formFactor =
    isNvme || isM2Sata
      ? /\b2230\b/.test(title)
        ? "m2_2230"
        : /\b22110\b/.test(title)
          ? "m2_22110"
          : "m2_2280"
      : isHdd
        ? "3_5"
        : "2_5";

  return {
    interface: isNvme ? "nvme" : "sata",
    form_factor: formFactor,
    pcie_gen: pcieGen,
    capacity_gb: capacityGb,
    dram_cache: null,
    tbw: null,
  };
}

function parseCoolerSpecs(title: string): Record<string, unknown> | null {
  if (
    /\b(case\s*fan|cabinet\s*fan|fan\s*pack|3[\s-]?pack|triple\s*pack|thermal\s*paste|controller|hub)\b/i.test(
      title,
    )
  ) {
    return null;
  }
  const isAio = /\b(aio|liquid|water\s*cooler|240\s*mm|280\s*mm|360\s*mm)\b/i.test(title);
  const radMatch = title.match(/\b(120|240|280|360)\s*(?:mm)?\b/);
  const radVal = isAio && radMatch?.[1] ? (Number(radMatch[1]) as 120 | 240 | 280 | 360) : null;
  const heightMatch =
    title.match(/\b(?:height|tall|clearance)[\s:]*(\d{2,3})\s*mm\b/i) ??
    title.match(/\b(14[5-9]|15[0-9]|16[0-9]|17[0-5])\s*mm\b/i);
  const heightMm =
    !isAio && heightMatch?.[1] && Number(heightMatch[1]) >= 25 && Number(heightMatch[1]) <= 190
      ? Number(heightMatch[1])
      : null;
  const fanCountMatch = title.match(/\b([1-4])\s*[x×]\s*(?:92|120|140)\s*mm\b/i);
  const fans = fanCountMatch?.[1]
    ? Number(fanCountMatch[1])
    : /\b(dual[\s-]?fan|duo|twin\s*fan)\b/i.test(title)
      ? 2
      : isAio && radVal
        ? radVal === 360
          ? 3
          : radVal >= 240
            ? 2
            : 1
        : /\b(80|90|92|120|135|140)\s*mm\b/i.test(title)
          ? 1
          : null;
  const tdpMatch = title.match(/\b(\d{2,3})\s*w\s*tdp\b/i);
  const ratedTdpW =
    tdpMatch?.[1] && Number(tdpMatch[1]) >= 65 && Number(tdpMatch[1]) <= 400
      ? Number(tdpMatch[1])
      : null;

  return {
    type: isAio ? "aio" : "air",
    sockets: ["AM4", "AM5", "LGA1700", "LGA1851"],
    height_mm: heightMm,
    radiator_mm: isAio ? (radVal ?? 240) : null,
    radiator_thickness_mm: null,
    fan_thickness_mm: null,
    max_ram_height_mm: null,
    rated_tdp_w: ratedTdpW,
    fans,
  };
}

function parseCaseSpecs(title: string): Record<string, unknown> | null {
  if (
    /\b(fan|cable|riser|bracket|filter|strip|controller|psu\s+shroud|tempered\s+glass\s+panel)\b/i.test(
      title,
    )
  ) {
    return null;
  }
  const isItx = /\b(mini[\s-]?itx|itx\s+case|sff)\b/i.test(title);
  const isMatx =
    /\b(micro[\s-]?atx|m[\s-]?atx)\b/i.test(title) &&
    !/\b(?:e[\s-]?atx|mid[\s-]?tower\s+atx|full[\s-]?tower)\b/i.test(title);
  const isEatx = /\b(e[\s-]?atx|eatx|full[\s-]?tower)\b/i.test(title);

  const moboFormFactors: Array<"E-ATX" | "ATX" | "mATX" | "Mini-ITX"> = isItx
    ? ["Mini-ITX"]
    : isMatx
      ? ["mATX", "Mini-ITX"]
      : isEatx
        ? ["E-ATX", "ATX", "mATX", "Mini-ITX"]
        : ["ATX", "mATX", "Mini-ITX"];

  return {
    mobo_form_factors: moboFormFactors,
    psu_form_factors: isItx && /\bsfx\b/i.test(title) ? ["SFX"] : ["ATX"],
    max_gpu_length_mm: null,
    max_gpu_length_front_rad_mm: null,
    max_gpu_slots: null,
    max_gpu_height_mm: null,
    max_cooler_height_mm: null,
    max_psu_length_mm: null,
    max_psu_length_with_cage_mm: null,
    radiator_support: null,
    bays_2_5: null,
    bays_3_5: null,
    included_fans: null,
  };
}

function parsePsuSpecs(title: string): Record<string, unknown> | null {
  if (/\b(ups|cctv|adapter|laptop|cable|extension)\b/i.test(title)) return null;
  const wMatch = title.match(/\b(\d{3,4})\s*w(?:att)?s?\b/i);
  if (!wMatch?.[1]) return null;
  const wattage = Number(wMatch[1]);
  if (wattage < 350 || wattage > 2000) return null;

  const formFactor = /\bsfx[\s-]?l\b/i.test(title)
    ? "SFX-L"
    : /\bsfx\b/i.test(title)
      ? "SFX"
      : "ATX";
  const efficiency = /\btitanium\b/i.test(title)
    ? "titanium"
    : /\bplatinum\b/i.test(title)
      ? "platinum"
      : /\bgold\b/i.test(title)
        ? "gold"
        : /\bsilver\b/i.test(title)
          ? "silver"
          : /\bbronze\b/i.test(title)
            ? "bronze"
            : /\bwhite\b/i.test(title)
              ? "white"
              : null;
  const modular = /\b(full(?:y)?[\s-]?modular)\b/i.test(title)
    ? "full"
    : /\bsemi[\s-]?modular\b/i.test(title)
      ? "semi"
      : /\bnon[\s-]?modular\b/i.test(title)
        ? "non"
        : null;
  const atxVersion = /\b3\.1\b/.test(title)
    ? "3.1"
    : /\b(3\.0|pcie\s*5)\b/i.test(title)
      ? "3.0"
      : "2.x";

  return {
    wattage_w: wattage,
    form_factor: formFactor,
    length_mm: null,
    efficiency,
    modular,
    atx_version: atxVersion,
    connectors: null,
    active_pfc: true,
  };
}

function parseMonitorSpecs(title: string): Record<string, unknown> | null {
  if (/\b(arm|stand|mount|cable|hood|light\s*bar|screen\s*protector)\b/i.test(title)) return null;
  const sizeMatch = title.match(/\b(2[1-9]|3[0-9]|4[0-9]|5[0-7])(?:\.\d)?\s*(?:"|inch|in\b)/i);
  const sizeIn = sizeMatch?.[1] ? Number(sizeMatch[1]) : null;
  const res = /\b(4k|uhd|3840\s*x\s*2160|2160p)\b/i.test(title)
    ? "4k"
    : /\b(uwqhd|3440\s*x\s*1440|ultrawide)\b/i.test(title)
      ? "uw1440p"
      : /\b(1440p|qhd|wqhd|2k|2560\s*x\s*1440)\b/i.test(title)
        ? "1440p"
        : "1080p";
  const hzMatch = title.match(/\b(\d{2,3})\s*hz\b/i);
  const refreshHz = hzMatch?.[1] ? Number(hzMatch[1]) : null;
  const panel = /\boled\b/i.test(title)
    ? "oled"
    : /\bips\b/i.test(title)
      ? "ips"
      : /\bva\b/i.test(title)
        ? "va"
        : /\btn\b/i.test(title)
          ? "tn"
          : null;

  return {
    size_in: sizeIn,
    resolution: res,
    refresh_hz: refreshHz && refreshHz >= 60 && refreshHz <= 540 ? refreshHz : null,
    panel,
    max_w: sizeIn && sizeIn >= 32 ? 55 : sizeIn && sizeIn >= 27 ? 40 : 28,
    typical_w: null,
    adaptive_sync: /\b(freesync|g[\s-]?sync|adaptive[\s-]?sync)\b/i.test(title),
  };
}

function parseUpsSpecs(title: string): Record<string, unknown> | null {
  if (
    /\b(battery\s+only|replacement\s+battery|without\s+battery|trolley|inverter\s+battery)\b/i.test(
      title,
    )
  ) {
    return null;
  }
  const vaMatch = title.match(/\b(\d{3,4})\s*va\b/i);
  const kvaMatch = title.match(/\b(\d(?:\.\d)?)\s*kva\b/i);
  const va = vaMatch?.[1]
    ? Number(vaMatch[1])
    : kvaMatch?.[1]
      ? Math.round(Number(kvaMatch[1]) * 1000)
      : null;
  if (!va || va < 500 || va > 5000) return null;

  const wMatch = title.match(/\b(\d{3,4})\s*w(?:att)?s?\b/i);
  const watts = wMatch?.[1] ? Number(wMatch[1]) : Math.round(va * 0.6);
  const isPureSine = /\b(pure\s*sine|smart[\s-]?ups|on[\s-]?line)\b/i.test(title);

  return {
    va,
    watts: watts > 0 ? watts : Math.round(va * 0.6),
    topology: /\bon[\s-]?line\b/i.test(title) ? "online" : "line_interactive",
    waveform: isPureSine ? "pure_sine" : "stepped_sine",
    battery: null,
    outlets: null,
    avr: true,
  };
}

export function buildAutoCatalogCandidate(
  listing: RawListing,
  now: Date,
): AutoCatalogPartCandidate | null {
  if (!listing.priceInr || listing.priceInr < 300 || listing.priceInr > 1_000_000) {
    return null;
  }
  if (GLOBAL_JUNK_RE.test(listing.title)) return null;

  const category = listing.categoryHint;
  let rawSpecs: Record<string, unknown> | null = null;

  switch (category) {
    case "memory":
      rawSpecs = parseMemorySpecs(listing.title);
      break;
    case "cpu":
      rawSpecs = parseCpuSpecs(listing.title);
      break;
    case "motherboard":
      rawSpecs = parseMotherboardSpecs(listing.title);
      break;
    case "gpu":
      rawSpecs = parseGpuSpecs(listing.title);
      break;
    case "storage":
      rawSpecs = parseStorageSpecs(listing.title);
      break;
    case "cpu_cooler":
      rawSpecs = parseCoolerSpecs(listing.title);
      break;
    case "case":
      rawSpecs = parseCaseSpecs(listing.title);
      break;
    case "psu":
      rawSpecs = parsePsuSpecs(listing.title);
      break;
    case "monitor":
      rawSpecs = parseMonitorSpecs(listing.title);
      break;
    case "ups":
      rawSpecs = parseUpsSpecs(listing.title);
      break;
  }

  if (!rawSpecs) return null;

  const parsed = SPEC_SCHEMAS_BY_CATEGORY[category].safeParse(rawSpecs);
  if (!parsed.success) return null;

  const brand = detectBrand(listing.title);
  const mpn = isUsableMpn(listing.mpn);
  const id = buildCanonicalId(category, brand.id, listing.title, mpn);
  const name = cleanDisplayName(listing.title);
  const day = now.toISOString().slice(0, 10);

  return {
    id,
    category,
    brandId: brand.id,
    brandName: brand.name,
    name,
    mpns: mpn ? [mpn] : [],
    specs: parsed.data as Record<string, unknown>,
    specSources: [{ url: listing.url, kind: "retailer", retrievedAt: day }],
    imageUrl: listing.imageUrl ?? null,
  };
}
