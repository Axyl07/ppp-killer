import type { PartCategory } from "@rig/schema";
import type { CatalogSnapshotPart } from "./catalog-types";
import { computeFirstWordLatencyNs } from "./format-spec";

export interface MultiCheckboxFilterDef {
  id: string;
  label: string;
  defaultOpen?: boolean;
  sortOrder?: readonly string[];
  extract: (part: CatalogSnapshotPart) => string[];
}

export interface RangeSliderFilterDef {
  id: string;
  label: string;
  step: number;
  unit: string;
  format: (v: number) => string;
  extract: (part: CatalogSnapshotPart) => number | null;
}

export interface CategoryFilterSchema {
  checkboxGroups: MultiCheckboxFilterDef[];
  rangeSliders: RangeSliderFilterDef[];
}

// ---------------------------------------------------------------------------
// Shared extractors (also reused by format-spec.ts & Quick Facet)
// ---------------------------------------------------------------------------

export function extractStorageInterface(part: CatalogSnapshotPart): string[] {
  if (part.category !== "storage") return [];
  const name = part.name;
  const { interface: iface, form_factor: ff, pcie_gen: gen } = part.specs;

  // Explicit title overrides for specialized PCPartPicker interfaces
  if (/\bmsata\b/i.test(name)) return ["mSATA"];
  if (/\bu\.2\b/i.test(name)) return ["U.2"];
  if (/\bsas\b/i.test(name)) {
    if (/\b12\s*g/i.test(name)) return ["SAS 12.0 Gb/s"];
    if (/\b6\s*g/i.test(name)) return ["SAS 6.0 Gb/s"];
    return ["SAS 12.0 Gb/s"];
  }
  if (/\bm\.?2\s*sata\b/i.test(name) || (iface === "sata" && ff?.startsWith("m2_"))) {
    return ["M.2 SATA"];
  }
  if (/\bpcie\s*(?:aic|add[\s-]?in|card)\b/i.test(name) && !/\bm\.?2\b/i.test(name)) {
    return ["PCIe x4"];
  }

  if (iface === "nvme") {
    const titleGen = /\b(?:gen\s*5|pcie\s*5(?:\.0)?)\b/i.test(name)
      ? 5
      : /\b(?:gen\s*4|pcie\s*4(?:\.0)?)\b/i.test(name)
        ? 4
        : /\b(?:gen\s*3|pcie\s*3(?:\.0)?)\b/i.test(name)
          ? 3
          : /\b(?:gen\s*2|pcie\s*2(?:\.0)?)\b/i.test(name)
            ? 2
            : null;
    const resolvedGen = titleGen ?? gen ?? 4;
    const isX2 = /\bx2\b/i.test(name) && !/\bx4\b/i.test(name);
    if (resolvedGen === 5) return [isX2 ? "M.2 PCIe 5.0 X2" : "M.2 PCIe 5.0 X4"];
    if (resolvedGen === 4) return ["M.2 PCIe 4.0 X4"];
    if (resolvedGen === 3) return [isX2 ? "M.2 PCIe 3.0 X2" : "M.2 PCIe 3.0 X4"];
    return ["M.2 PCIe 2.0 X4"];
  }

  if (iface === "sata") {
    if (/\bsata\s*(?:ii\b|2\b|3\.0\s*gb)/i.test(name)) return ["SATA 3.0 Gb/s"];
    return ["SATA 6.0 Gb/s"];
  }

  return [];
}

export function extractStorageType(part: CatalogSnapshotPart): string[] {
  if (part.category !== "storage") return [];
  const name = part.name;
  if (/\bhybrid|sshd\b/i.test(name)) return ["Hybrid"];
  const rpm = name.match(/\b(5400|5640|5700|5900|7200|10000|15000)\s*rpm\b/i);
  if (rpm?.[1]) return [`${rpm[1]} RPM`];
  if (
    part.specs.form_factor === "3_5" ||
    /\b(hdd|hard\s*drive|hard\s*disk|barracuda|ironwolf|skyhawk|wd\s+purple|wd\s+red\s+plus|exos|toshiba\s+p300)\b/i.test(
      name,
    )
  ) {
    if (/\b(nas|ironwolf|skyhawk|purple|red|surveillance)\b/i.test(name)) return ["5400 RPM"];
    return ["7200 RPM"];
  }
  return ["SSD"];
}

function extractStorageFormFactor(part: CatalogSnapshotPart): string[] {
  if (part.category !== "storage") return [];
  const name = part.name;
  if (/\bmsata\b/i.test(name)) return ["mSATA"];
  if (/\b2230\b/.test(name)) return ["M.2-2230"];
  if (/\b2242\b/.test(name)) return ["M.2-2242"];
  if (/\b2260\b/.test(name)) return ["M.2-2260"];
  if (/\b22110\b/.test(name)) return ["M.2-22110"];
  const map: Record<string, string> = {
    m2_2280: "M.2-2280",
    m2_2230: "M.2-2230",
    m2_22110: "M.2-22110",
    "2_5": '2.5"',
    "3_5": '3.5"',
  };
  return part.specs.form_factor ? [map[part.specs.form_factor] ?? part.specs.form_factor] : [];
}

function extractStorageCapacityBucket(part: CatalogSnapshotPart): string[] {
  if (part.category !== "storage" || !part.specs.capacity_gb) return [];
  const gb = part.specs.capacity_gb;
  if (gb >= 8000) return ["8TB+"];
  if (gb >= 4000) return ["4TB"];
  if (gb >= 2000) return ["2TB"];
  if (gb >= 1000) return ["1TB"];
  if (gb >= 480) return ["500GB"];
  return ["<500GB"];
}

function extractStorageCache(part: CatalogSnapshotPart): string[] {
  if (part.category !== "storage") return [];
  const out: string[] = [];
  if (part.specs.dram_cache === true) out.push("With DRAM Cache");
  else if (part.specs.dram_cache === false) out.push("DRAM-less / HMB");
  const cacheMatch = part.name.match(/\b(64|128|256|512)\s*mb\s*cache\b/i);
  if (cacheMatch?.[1]) out.push(`${cacheMatch[1]} MB Cache`);
  return out;
}

function extractColorFromTitle(name: string): string[] {
  const out: string[] = [];
  if (/\b(white|snow|ice|lunar|polar|aero|silver\s*white|frost|glacial)\b/i.test(name)) {
    out.push("White");
  }
  if (/\b(black|obsidian|stealth|midnight|carbon|shadow|dark)\b/i.test(name)) {
    out.push("Black");
  }
  if (/\b(silver|titanium|gray|grey|gunmetal|metallic|steel)\b/i.test(name)) {
    out.push("Silver / Grey");
  }
  if (/\b(pink|rose|sakura)\b/i.test(name)) {
    out.push("Pink");
  }
  return out;
}

// CPU core/thread inference for auto-ingested live CPUs whose `cores`/`threads` may be null
const CPU_CORE_THREAD_TABLE: Array<[RegExp, [number, number]]> = [
  [/ryzen\s*9\s*(?:9950|7950|5950)/i, [16, 32]],
  [/ryzen\s*9\s*(?:9900|7900|5900)/i, [12, 24]],
  [/ryzen\s*7\s*(?:9800|9700|8700|7800|7700|5800|5700)/i, [8, 16]],
  [/ryzen\s*5\s*(?:9600|8600|8500|8400|7600|7500|5600|5500|4500|3600)/i, [6, 12]],
  [/ryzen\s*3\s*(?:4100|3300|3100)/i, [4, 8]],
  [/ryzen\s*3\s*3200/i, [4, 4]],
  [/core\s*ultra\s*9\s*285/i, [24, 24]],
  [/core\s*ultra\s*7\s*265/i, [20, 20]],
  [/core\s*ultra\s*5\s*245/i, [14, 14]],
  [/core\s*ultra\s*5\s*225/i, [10, 10]],
  [/core\s*i9[\s-]*(?:14900|13900)/i, [24, 32]],
  [/core\s*i9[\s-]*12900/i, [16, 24]],
  [/core\s*i7[\s-]*14700/i, [20, 28]],
  [/core\s*i7[\s-]*13700/i, [16, 24]],
  [/core\s*i7[\s-]*12700/i, [12, 20]],
  [/core\s*i5[\s-]*(?:14600|13600|14500|13500)/i, [14, 20]],
  [/core\s*i5[\s-]*(?:14400|13400|12600)/i, [10, 16]],
  [/core\s*i5[\s-]*12400/i, [6, 12]],
  [/core\s*i3[\s-]*(?:14100|13100|12100)/i, [4, 8]],
];

function inferCpuCoresThreads(part: CatalogSnapshotPart): [number | null, number | null] {
  if (part.category !== "cpu") return [null, null];
  if (part.specs.cores && part.specs.threads) return [part.specs.cores, part.specs.threads];
  for (const [rx, pair] of CPU_CORE_THREAD_TABLE) {
    if (rx.test(part.name)) {
      return [part.specs.cores ?? pair[0], part.specs.threads ?? pair[1]];
    }
  }
  return [part.specs.cores ?? null, part.specs.threads ?? null];
}

function extractCpuSeries(part: CatalogSnapshotPart): string[] {
  if (part.category !== "cpu") return [];
  const name = part.name;
  const ryzen = name.match(/\bryzen\s*([3579])\b/i);
  if (ryzen?.[1]) return [`AMD Ryzen ${ryzen[1]}`];
  const ultra = name.match(/\bcore\s*ultra\s*([579])\b/i);
  if (ultra?.[1]) return [`Intel Core Ultra ${ultra[1]}`];
  const core = name.match(/\bcore\s*(i[3579])\b/i);
  if (core?.[1]) return [`Intel Core ${core[1].toLowerCase()}`];
  if (/\bathlon\b/i.test(name)) return ["AMD Athlon"];
  if (/\bpentium|celeron\b/i.test(name)) return ["Intel Pentium / Celeron"];
  return [];
}

function extractCpuMicroarch(part: CatalogSnapshotPart): string[] {
  if (part.category !== "cpu") return [];
  const fam = (part.specs.family ?? "").toLowerCase();
  const name = part.name.toLowerCase();
  if (fam.includes("9000") || /\bryzen\s*[579]\s*9\d{3}\b/.test(name))
    return ["Zen 5 (Ryzen 9000)"];
  if (fam.includes("8000") || fam.includes("7000") || /\bryzen\s*[579]\s*[78]\d{3}\b/.test(name)) {
    return ["Zen 4 (Ryzen 7000/8000)"];
  }
  if (fam.includes("5000") || /\bryzen\s*[3579]\s*5\d{3}\b/.test(name))
    return ["Zen 3 (Ryzen 5000)"];
  if (fam.includes("4000") || fam.includes("3000") || /\bryzen\s*[3579]\s*[34]\d{3}\b/.test(name)) {
    return ["Zen 2 (Ryzen 3000/4000)"];
  }
  if (fam.includes("ultra") || /\bcore\s*ultra\s*[579]\s*2\d{2}\b/.test(name)) {
    return ["Arrow Lake (Core Ultra 200)"];
  }
  if (fam.includes("14th") || /\bi[3579][\s-]*14\d{3}\b/.test(name)) {
    return ["Raptor Lake Refresh (14th Gen)"];
  }
  if (fam.includes("13th") || /\bi[3579][\s-]*13\d{3}\b/.test(name)) {
    return ["Raptor Lake (13th Gen)"];
  }
  if (fam.includes("12th") || /\bi[3579][\s-]*12\d{3}\b/.test(name)) {
    return ["Alder Lake (12th Gen)"];
  }
  return part.specs.family ? [part.specs.family] : [];
}

function formatMemoryModules(part: CatalogSnapshotPart): string[] {
  if (part.category !== "memory") return [];
  const { modules, module_gb } = part.specs;
  if (!modules || !module_gb) return [];
  return [`${modules} × ${module_gb}GB`];
}

function extractGpuMemoryType(part: CatalogSnapshotPart): string[] {
  if (part.category !== "gpu") return [];
  const name = part.name;
  if (/\bgddr7\b/i.test(name)) return ["GDDR7"];
  if (/\bgddr6x\b/i.test(name)) return ["GDDR6X"];
  if (/\bgddr6\b/i.test(name)) return ["GDDR6"];
  if (/\bgddr5x?\b/i.test(name)) return ["GDDR5"];
  const chip = (part.specs.chip ?? "").toUpperCase();
  if (/^RTX\s*50/.test(chip)) return ["GDDR7"];
  if (/^RTX\s*40(70\s*TI|80|90)/.test(chip)) return ["GDDR6X"];
  if (/^(RTX\s*[34]0|RX\s*[679]|ARC\s*[AB]|GTX\s*16)/.test(chip)) return ["GDDR6"];
  return [];
}

function extractGpuCooling(part: CatalogSnapshotPart): string[] {
  if (part.category !== "gpu") return [];
  const name = part.name;
  if (/\b(liquid|waterforce|aio|lc\b|hybrid)\b/i.test(name)) return ["Liquid / AIO"];
  if (
    /\b(3x|triple|3[\s-]?fan|gaming\s*oc|tuf\s*gaming|rog\s*strix|aorus|suprim|vanguard|ventus\s*3x|windforce\s*max|nitro\+|pulse\s*3|phantom|amp\s*extreme|trinity|solid\s*oc|sg\s*1-click|igame\s*ultra|vulcan)\b/i.test(
      name,
    )
  ) {
    return ["3 Fans"];
  }
  if (
    /\b(2x|dual|twin|2[\s-]?fan|ventus\s*2x|eagle|windforce|fighter|challenger\s*d|pulse|hellhound|shadow\s*2x|inspire\s*2x|infinity\s*2)\b/i.test(
      name,
    )
  ) {
    return ["2 Fans"];
  }
  if (
    /\b(1[\s-]?fan|single\s*fan|itx|low\s*profile|\blp\b|aero\s*itx|challenger\s*itx)\b/i.test(name)
  ) {
    return ["1 Fan / Compact"];
  }
  return [];
}

function extractGpuPower(part: CatalogSnapshotPart): string[] {
  if (part.category !== "gpu") return [];
  const conns = part.specs.power_connectors;
  if (conns && conns.length > 0) {
    return conns.map((c) =>
      c.type === "12V-2x6" ? `${c.count}× 16-pin (12V-2x6)` : `${c.count}× PCIe ${c.type}`,
    );
  }
  if (part.specs.tbp_w !== null && part.specs.tbp_w <= 75) {
    return ["Slot Powered (No Cable)"];
  }
  return [];
}

function extractCaseType(part: CatalogSnapshotPart): string[] {
  if (part.category !== "case") return [];
  const name = part.name;
  const out: string[] = [];
  if (
    /\b(dual[\s-]?chamber|panoramic|fish\s*tank|view|o11|h6\s*flow|h9|nv[579]|king\s*95|c[58])\b/i.test(
      name,
    )
  ) {
    out.push("Dual Chamber / Panoramic");
  }
  if (/\bfull[\s-]?tower\b/i.test(name)) {
    out.push("ATX Full Tower");
  } else if (/\b(mini[\s-]?itx|itx\s*case|sff|nr200|terra|a4[\s-]?h2o)\b/i.test(name)) {
    out.push("Mini ITX Tower");
  } else if (
    /\b(micro[\s-]?atx|m[\s-]?atx|mini[\s-]?tower)\b/i.test(name) &&
    !/\bmid[\s-]?tower\s+atx\b/i.test(name)
  ) {
    out.push("MicroATX Mini Tower");
  } else if (part.specs.mobo_form_factors?.includes("E-ATX")) {
    out.push("ATX Full Tower");
  } else if (part.specs.mobo_form_factors?.includes("ATX")) {
    out.push("ATX Mid Tower");
  } else if (part.specs.mobo_form_factors?.includes("mATX")) {
    out.push("MicroATX Mini Tower");
  } else if (part.specs.mobo_form_factors?.includes("Mini-ITX")) {
    out.push("Mini ITX Tower");
  }
  return out;
}

function extractCaseSidePanel(part: CatalogSnapshotPart): string[] {
  if (part.category !== "case") return [];
  const name = part.name;
  if (/\b(tempered\s*glass|\btg\b|glass\s*panel|panoramic|curved\s*glass)\b/i.test(name)) {
    return ["Tempered Glass"];
  }
  if (/\bacrylic\b/i.test(name)) return ["Acrylic"];
  if (/\bmesh\s*side\b/i.test(name)) return ["Mesh"];
  if (/\bsolid\s*(?:side|panel)\b/i.test(name)) return ["Solid"];
  return [];
}

function extractCaseRadiators(part: CatalogSnapshotPart): string[] {
  if (part.category !== "case") return [];
  const set = new Set<string>();
  const rad = part.specs.radiator_support;
  if (rad) {
    for (const s of [...rad.front, ...rad.top, ...rad.side, ...rad.rear]) {
      set.add(`${s} mm`);
    }
  }
  const m = part.name.match(/\b(120|240|280|360|420)\s*mm\s*(?:rad|aio|liquid)/i);
  if (m?.[1]) set.add(`${m[1]} mm`);
  return [...set];
}

function extractMoboWifi(part: CatalogSnapshotPart): string[] {
  if (part.category !== "motherboard") return [];
  const name = part.name;
  if (/\bwi[\s-]?fi\s*7\b/i.test(name)) return ["Wi-Fi 7"];
  if (/\bwi[\s-]?fi\s*6e\b/i.test(name)) return ["Wi-Fi 6E"];
  if (/\b(wi[\s-]?fi\s*6|\bax\b)\b/i.test(name) && part.specs.wifi) return ["Wi-Fi 6"];
  if (part.specs.wifi === true) return ["Built-in Wi-Fi"];
  if (part.specs.wifi === false) return ["No Wi-Fi"];
  return [];
}

function extractMonitorResolution(part: CatalogSnapshotPart): string[] {
  if (part.category !== "monitor" || !part.specs.resolution) return [];
  const map: Record<string, string> = {
    "1080p": "1080p (1920×1080)",
    "1440p": "1440p (2560×1440)",
    uw1440p: "UWQHD (3440×1440)",
    "4k": "4K (3840×2160)",
  };
  return [map[part.specs.resolution] ?? part.specs.resolution.toUpperCase()];
}

function extractMonitorPanel(part: CatalogSnapshotPart): string[] {
  if (part.category !== "monitor") return [];
  const name = part.name;
  if (/\bqd[\s-]?oled\b/i.test(name)) return ["QD-OLED"];
  if (/\bwoled\b/i.test(name)) return ["WOLED"];
  if (/\bmini[\s-]?led\b/i.test(name)) return ["Mini-LED"];
  if (/\bnano\s*ips\b/i.test(name)) return ["Nano IPS"];
  if (part.specs.panel) return [part.specs.panel.toUpperCase()];
  return [];
}

function extractMonitorSync(part: CatalogSnapshotPart): string[] {
  if (part.category !== "monitor") return [];
  const name = part.name;
  const out: string[] = [];
  if (/\bfree[\s-]?sync\b/i.test(name)) out.push("FreeSync");
  if (/\bg[\s-]?sync\b/i.test(name)) out.push("G-Sync");
  if (out.length === 0 && part.specs.adaptive_sync) out.push("Adaptive Sync");
  return out;
}

function extractMonitorResponseTime(part: CatalogSnapshotPart): string[] {
  if (part.category !== "monitor") return [];
  const m = part.name.match(/\b(\d+(?:\.\d+)?)\s*ms\b/i);
  if (!m?.[1]) return [];
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val > 25) return [];
  if (val <= 0.5) return ["≤ 0.5 ms"];
  if (val <= 1) return ["1 ms"];
  if (val <= 4) return ["2–4 ms"];
  return ["5 ms+"];
}

function extractMonitorHdr(part: CatalogSnapshotPart): string[] {
  if (part.category !== "monitor") return [];
  const name = part.name;
  if (/\btrue\s*black\s*400\b/i.test(name)) return ["HDR True Black 400"];
  if (/\bhdr\s*1000\b/i.test(name)) return ["HDR 1000"];
  if (/\bhdr\s*600\b/i.test(name)) return ["HDR 600"];
  if (/\bhdr\s*400\b/i.test(name)) return ["HDR 400"];
  if (/\bhdr\s*10\+?\b/i.test(name)) return ["HDR10"];
  if (/\bhdr\b/i.test(name)) return ["HDR"];
  return [];
}

function extractMonitorInterfaces(part: CatalogSnapshotPart): string[] {
  if (part.category !== "monitor") return [];
  const name = part.name;
  const out: string[] = [];
  if (/\bhdmi\b/i.test(name)) out.push("HDMI");
  if (/\b(display\s*port|\bdp\b)\b/i.test(name)) out.push("DisplayPort");
  if (/\b(usb[\s-]?c|type[\s-]?c)\b/i.test(name)) out.push("USB Type-C");
  if (/\bvga\b/i.test(name)) out.push("VGA");
  return out;
}

export function getCategoryFilterSchema(category: PartCategory): CategoryFilterSchema {
  switch (category) {
    case "storage":
      return {
        checkboxGroups: [
          {
            id: "sto_iface",
            label: "Interface",
            defaultOpen: true,
            sortOrder: [
              "M.2 PCIe 5.0 X4",
              "M.2 PCIe 5.0 X2",
              "M.2 PCIe 4.0 X4",
              "M.2 PCIe 3.0 X4",
              "M.2 PCIe 3.0 X2",
              "M.2 PCIe 2.0 X4",
              "M.2 SATA",
              "SATA 6.0 Gb/s",
              "SATA 3.0 Gb/s",
              "PCIe x4",
              "mSATA",
              "SAS 12.0 Gb/s",
              "SAS 6.0 Gb/s",
              "U.2",
            ],
            extract: extractStorageInterface,
          },
          {
            id: "sto_type",
            label: "Type",
            defaultOpen: true,
            sortOrder: ["SSD", "7200 RPM", "5900 RPM", "5400 RPM", "Hybrid"],
            extract: extractStorageType,
          },
          {
            id: "sto_cap",
            label: "Capacity",
            defaultOpen: true,
            sortOrder: ["<500GB", "500GB", "1TB", "2TB", "4TB", "8TB+"],
            extract: extractStorageCapacityBucket,
          },
          {
            id: "sto_ff",
            label: "Form Factor",
            defaultOpen: true,
            sortOrder: [
              "M.2-2280",
              "M.2-2230",
              "M.2-2242",
              "M.2-2260",
              "M.2-22110",
              '2.5"',
              '3.5"',
              "mSATA",
            ],
            extract: extractStorageFormFactor,
          },
          {
            id: "sto_nvme",
            label: "NVMe",
            defaultOpen: true,
            sortOrder: ["Yes", "No"],
            extract: (p) =>
              p.category === "storage" && p.specs.interface
                ? [p.specs.interface === "nvme" ? "Yes" : "No"]
                : [],
          },
          {
            id: "sto_cache",
            label: "Cache / DRAM",
            defaultOpen: false,
            extract: extractStorageCache,
          },
        ],
        rangeSliders: [
          {
            id: "sto_cap_slider",
            label: "Capacity",
            step: 250,
            unit: "GB",
            format: (v) =>
              v >= 1000
                ? `${Number.isInteger(v / 1000) ? v / 1000 : (v / 1000).toFixed(1)} TB`
                : `${v} GB`,
            extract: (p) => (p.category === "storage" ? (p.specs.capacity_gb ?? null) : null),
          },
        ],
      };

    case "memory":
      return {
        checkboxGroups: [
          {
            id: "mem_type",
            label: "Memory Type",
            defaultOpen: true,
            sortOrder: ["DDR5", "DDR4"],
            extract: (p) => (p.category === "memory" && p.specs.type ? [p.specs.type] : []),
          },
          {
            id: "mem_size",
            label: "Total Size",
            defaultOpen: true,
            sortOrder: ["8 GB", "16 GB", "24 GB", "32 GB", "48 GB", "64 GB", "96 GB", "128 GB"],
            extract: (p) => {
              if (p.category !== "memory" || !p.specs.modules || !p.specs.module_gb) return [];
              return [`${p.specs.modules * p.specs.module_gb} GB`];
            },
          },
          {
            id: "mem_modules",
            label: "Modules",
            defaultOpen: true,
            extract: formatMemoryModules,
          },
          {
            id: "mem_profile",
            label: "OC Profile",
            defaultOpen: true,
            extract: (p) =>
              p.category === "memory" && p.specs.profile && p.specs.profile !== "none"
                ? [p.specs.profile === "both" ? "XMP / EXPO" : p.specs.profile]
                : [],
          },
          {
            id: "mem_sticks",
            label: "Module Count",
            defaultOpen: false,
            sortOrder: ["1 Stick", "2 Sticks", "4 Sticks"],
            extract: (p) =>
              p.category === "memory" && p.specs.modules
                ? [`${p.specs.modules} ${p.specs.modules === 1 ? "Stick" : "Sticks"}`]
                : [],
          },
          {
            id: "mem_speed_preset",
            label: "Speed Preset",
            defaultOpen: false,
            extract: (p) =>
              p.category === "memory" && p.specs.type && p.specs.speed_mt_s
                ? [`${p.specs.type}-${p.specs.speed_mt_s}`]
                : [],
          },
          {
            id: "mem_color",
            label: "Color",
            defaultOpen: false,
            extract: (p) => (p.category === "memory" ? extractColorFromTitle(p.name) : []),
          },
          {
            id: "mem_rgb",
            label: "Lighting",
            defaultOpen: false,
            extract: (p) =>
              p.category === "memory"
                ? [
                    /\b(a?rgb|lighting|aura|trident\s*z\s*rgb|vengeance\s*rgb)\b/i.test(p.name)
                      ? "RGB"
                      : "Non-RGB",
                  ]
                : [],
          },
        ],
        rangeSliders: [
          {
            id: "mem_speed",
            label: "Speed (MT/s)",
            step: 200,
            unit: "MT/s",
            format: (v) => `${v} MT/s`,
            extract: (p) => (p.category === "memory" ? (p.specs.speed_mt_s ?? null) : null),
          },
          {
            id: "mem_fwl",
            label: "First Word Latency",
            step: 0.5,
            unit: "ns",
            format: (v) => `${Number.isInteger(v) ? v : v.toFixed(1)} ns`,
            extract: (p) => computeFirstWordLatencyNs(p),
          },
          {
            id: "mem_cl",
            label: "CAS Latency",
            step: 1,
            unit: "CL",
            format: (v) => `CL${v}`,
            extract: (p) => (p.category === "memory" ? (p.specs.cas_latency ?? null) : null),
          },
        ],
      };

    case "cpu":
      return {
        checkboxGroups: [
          {
            id: "cpu_series",
            label: "Series",
            defaultOpen: true,
            sortOrder: [
              "AMD Ryzen 9",
              "AMD Ryzen 7",
              "AMD Ryzen 5",
              "AMD Ryzen 3",
              "Intel Core Ultra 9",
              "Intel Core Ultra 7",
              "Intel Core Ultra 5",
              "Intel Core i9",
              "Intel Core i7",
              "Intel Core i5",
              "Intel Core i3",
            ],
            extract: extractCpuSeries,
          },
          {
            id: "cpu_socket",
            label: "Socket",
            defaultOpen: true,
            sortOrder: ["AM5", "AM4", "LGA1851", "LGA1700"],
            extract: (p) => (p.category === "cpu" && p.specs.socket ? [p.specs.socket] : []),
          },
          {
            id: "cpu_arch",
            label: "Microarchitecture",
            defaultOpen: true,
            extract: extractCpuMicroarch,
          },
          {
            id: "cpu_igpu",
            label: "Integrated Graphics",
            defaultOpen: true,
            extract: (p) =>
              p.category === "cpu" && p.specs.igpu !== null
                ? [p.specs.igpu ? "With iGPU" : "No iGPU"]
                : [],
          },
          {
            id: "cpu_cooler_inc",
            label: "Includes Cooler",
            defaultOpen: true,
            sortOrder: ["Yes", "No"],
            extract: (p) =>
              p.category === "cpu" && p.specs.bundled_cooler !== null
                ? [p.specs.bundled_cooler ? "Yes" : "No"]
                : [],
          },
          {
            id: "cpu_mem_type",
            label: "Memory Support",
            defaultOpen: false,
            sortOrder: ["DDR5", "DDR4"],
            extract: (p) =>
              p.category === "cpu" && p.specs.memory_types ? p.specs.memory_types : [],
          },
          {
            id: "cpu_pcie",
            label: "PCIe Generation",
            defaultOpen: false,
            sortOrder: ["PCIe 5.0", "PCIe 4.0", "PCIe 3.0"],
            extract: (p) =>
              p.category === "cpu" && p.specs.pcie_gen ? [`PCIe ${p.specs.pcie_gen}.0`] : [],
          },
          {
            id: "cpu_tier",
            label: "Edition / Features",
            defaultOpen: false,
            extract: (p) => {
              if (p.category !== "cpu") return [];
              const out: string[] = [];
              if (/x3d\b/i.test(p.name)) out.push("3D V-Cache (X3D)");
              if (/\b(?:\d{4,5}k[fs]?|\d{4}x)\b/i.test(p.name)) out.push("Unlocked (K / X)");
              if (out.length === 0) out.push("Standard");
              return out;
            },
          },
        ],
        rangeSliders: [
          {
            id: "cpu_cores",
            label: "Core Count",
            step: 2,
            unit: "cores",
            format: (v) => `${v}C`,
            extract: (p) => inferCpuCoresThreads(p)[0],
          },
          {
            id: "cpu_threads",
            label: "Thread Count",
            step: 4,
            unit: "threads",
            format: (v) => `${v}T`,
            extract: (p) => inferCpuCoresThreads(p)[1],
          },
          {
            id: "cpu_boost",
            label: "Boost Clock",
            step: 0.1,
            unit: "GHz",
            format: (v) => `${v.toFixed(1)} GHz`,
            extract: (p) => (p.category === "cpu" ? (p.specs.boost_ghz ?? null) : null),
          },
          {
            id: "cpu_tdp",
            label: "TDP (W)",
            step: 5,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "cpu" ? (p.specs.tdp_w ?? null) : null),
          },
        ],
      };

    case "motherboard":
      return {
        checkboxGroups: [
          {
            id: "mobo_socket",
            label: "Socket / CPU",
            defaultOpen: true,
            sortOrder: ["AM5", "AM4", "LGA1851", "LGA1700"],
            extract: (p) =>
              p.category === "motherboard" && p.specs.socket ? [p.specs.socket] : [],
          },
          {
            id: "mobo_chipset",
            label: "Chipset",
            defaultOpen: true,
            extract: (p) =>
              p.category === "motherboard" && p.specs.chipset ? [p.specs.chipset] : [],
          },
          {
            id: "mobo_ff",
            label: "Form Factor",
            defaultOpen: true,
            sortOrder: ["ATX", "mATX", "Mini-ITX", "E-ATX"],
            extract: (p) =>
              p.category === "motherboard" && p.specs.form_factor ? [p.specs.form_factor] : [],
          },
          {
            id: "mobo_mem",
            label: "Memory Type",
            defaultOpen: true,
            sortOrder: ["DDR5", "DDR4"],
            extract: (p) =>
              p.category === "motherboard" && p.specs.memory_type ? [p.specs.memory_type] : [],
          },
          {
            id: "mobo_dimm",
            label: "Memory Slots",
            defaultOpen: true,
            sortOrder: ["4 Slots", "2 Slots"],
            extract: (p) =>
              p.category === "motherboard" && p.specs.dimm_slots
                ? [`${p.specs.dimm_slots} Slots`]
                : [],
          },
          {
            id: "mobo_wifi",
            label: "Wireless Networking",
            defaultOpen: true,
            sortOrder: ["Wi-Fi 7", "Wi-Fi 6E", "Wi-Fi 6", "Built-in Wi-Fi", "No Wi-Fi"],
            extract: extractMoboWifi,
          },
          {
            id: "mobo_lan",
            label: "Onboard Ethernet",
            defaultOpen: false,
            sortOrder: ["10 Gb/s", "5 Gb/s", "2.5 Gb/s", "1 Gb/s"],
            extract: (p) => {
              if (p.category !== "motherboard") return [];
              if (/\b10\s*g(?:be|bps|b\/s|b|lan)\b/i.test(p.name)) return ["10 Gb/s"];
              if (/\b5\s*g(?:be|bps|b\/s|b|lan)\b/i.test(p.name)) return ["5 Gb/s"];
              if (/\b2\.5\s*g(?:be|bps|b\/s|b|lan)?\b/i.test(p.name)) return ["2.5 Gb/s"];
              if (/\b(?:1\s*g(?:be|bps|b|lan)|gigabit\s*lan|gbe\s*lan)\b/i.test(p.name))
                return ["1 Gb/s"];
              return [];
            },
          },
          {
            id: "mobo_flashback",
            label: "BIOS Flashback",
            defaultOpen: false,
            sortOrder: ["Yes", "No"],
            extract: (p) =>
              p.category === "motherboard" && p.specs.bios_flashback !== null
                ? [p.specs.bios_flashback ? "Yes" : "No"]
                : [],
          },
          {
            id: "mobo_color",
            label: "Color",
            defaultOpen: false,
            extract: (p) => (p.category === "motherboard" ? extractColorFromTitle(p.name) : []),
          },
          {
            id: "mobo_btf",
            label: "Back-Connect (BTF)",
            defaultOpen: false,
            extract: (p) =>
              p.category === "motherboard" && /\b(btf|project\s*zero|stealth)\b/i.test(p.name)
                ? ["Yes"]
                : [],
          },
        ],
        rangeSliders: [
          {
            id: "mobo_max_mem",
            label: "Memory Max",
            step: 32,
            unit: "GB",
            format: (v) => `${v} GB`,
            extract: (p) => (p.category === "motherboard" ? (p.specs.max_memory_gb ?? null) : null),
          },
          {
            id: "mobo_m2_count",
            label: "M.2 Slots",
            step: 1,
            unit: "slots",
            format: (v) => `${v} M.2`,
            extract: (p) =>
              p.category === "motherboard" && p.specs.m2_slots ? p.specs.m2_slots.length : null,
          },
          {
            id: "mobo_sata",
            label: "SATA 6Gb/s Ports",
            step: 1,
            unit: "ports",
            format: (v) => `${v} SATA`,
            extract: (p) => (p.category === "motherboard" ? (p.specs.sata_ports ?? null) : null),
          },
        ],
      };

    case "gpu":
      return {
        checkboxGroups: [
          {
            id: "gpu_vendor",
            label: "Chipset Vendor",
            defaultOpen: true,
            sortOrder: ["NVIDIA", "AMD", "Intel"],
            extract: (p) => {
              if (p.category !== "gpu" || !p.specs.vendor) return [];
              if (p.specs.vendor === "nvidia") return ["NVIDIA"];
              if (p.specs.vendor === "amd") return ["AMD"];
              return ["Intel"];
            },
          },
          {
            id: "gpu_chip",
            label: "Chipset",
            defaultOpen: true,
            extract: (p) => (p.category === "gpu" && p.specs.chip ? [p.specs.chip] : []),
          },
          {
            id: "gpu_vram",
            label: "Memory (VRAM)",
            defaultOpen: true,
            sortOrder: [
              "32 GB",
              "24 GB",
              "20 GB",
              "16 GB",
              "12 GB",
              "10 GB",
              "8 GB",
              "6 GB",
              "4 GB",
            ],
            extract: (p) =>
              p.category === "gpu" && p.specs.vram_gb ? [`${p.specs.vram_gb} GB`] : [],
          },
          {
            id: "gpu_mem_type",
            label: "Memory Type",
            defaultOpen: true,
            sortOrder: ["GDDR7", "GDDR6X", "GDDR6", "GDDR5"],
            extract: extractGpuMemoryType,
          },
          {
            id: "gpu_cooling",
            label: "Cooling",
            defaultOpen: false,
            sortOrder: ["3 Fans", "2 Fans", "1 Fan / Compact", "Liquid / AIO"],
            extract: extractGpuCooling,
          },
          {
            id: "gpu_power",
            label: "External Power",
            defaultOpen: false,
            extract: extractGpuPower,
          },
          {
            id: "gpu_color",
            label: "Color",
            defaultOpen: false,
            extract: (p) => (p.category === "gpu" ? extractColorFromTitle(p.name) : []),
          },
          {
            id: "gpu_sync",
            label: "Frame Sync",
            defaultOpen: false,
            extract: (p) => {
              if (p.category !== "gpu" || !p.specs.vendor) return [];
              if (p.specs.vendor === "nvidia") return ["G-Sync"];
              if (p.specs.vendor === "amd") return ["FreeSync"];
              return ["Adaptive Sync"];
            },
          },
        ],
        rangeSliders: [
          {
            id: "gpu_vram_slider",
            label: "VRAM (GB)",
            step: 2,
            unit: "GB",
            format: (v) => `${v} GB`,
            extract: (p) => (p.category === "gpu" ? (p.specs.vram_gb ?? null) : null),
          },
          {
            id: "gpu_len",
            label: "Card Length",
            step: 10,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "gpu" ? (p.specs.length_mm ?? null) : null),
          },
          {
            id: "gpu_tbp",
            label: "Board Power (TBP)",
            step: 10,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "gpu" ? (p.specs.tbp_w ?? null) : null),
          },
        ],
      };

    case "cpu_cooler":
      return {
        checkboxGroups: [
          {
            id: "cooler_type",
            label: "Cooler Type",
            defaultOpen: true,
            sortOrder: ["Liquid (AIO)", "Air"],
            extract: (p) =>
              p.category === "cpu_cooler" && p.specs.type
                ? [p.specs.type === "aio" ? "Liquid (AIO)" : "Air"]
                : [],
          },
          {
            id: "cooler_rad",
            label: "Water Cooled / Radiator",
            defaultOpen: true,
            sortOrder: [
              "No (Air)",
              "Yes - 120 mm",
              "Yes - 240 mm",
              "Yes - 280 mm",
              "Yes - 360 mm",
              "Yes - 420 mm",
            ],
            extract: (p) => {
              if (p.category !== "cpu_cooler") return [];
              if (p.specs.type === "air") return ["No (Air)"];
              if (/\b420\s*mm\b/i.test(p.name)) return ["Yes - 420 mm"];
              if (p.specs.radiator_mm) return [`Yes - ${p.specs.radiator_mm} mm`];
              return [];
            },
          },
          {
            id: "cooler_socket",
            label: "CPU Socket",
            defaultOpen: true,
            sortOrder: ["AM5", "AM4", "LGA1851", "LGA1700"],
            extract: (p) => (p.category === "cpu_cooler" && p.specs.sockets ? p.specs.sockets : []),
          },
          {
            id: "cooler_color",
            label: "Color",
            defaultOpen: false,
            extract: (p) => (p.category === "cpu_cooler" ? extractColorFromTitle(p.name) : []),
          },
          {
            id: "cooler_features",
            label: "Display & Lighting",
            defaultOpen: false,
            extract: (p) => {
              if (p.category !== "cpu_cooler") return [];
              const out: string[] = [];
              if (/\b(lcd|oled|digital|screen|display|vision)\b/i.test(p.name)) {
                out.push("LCD / Digital Display");
              }
              if (/\b(a?rgb|lighting|aura)\b/i.test(p.name)) out.push("ARGB / RGB");
              if (out.length === 0) out.push("Non-RGB");
              return out;
            },
          },
        ],
        rangeSliders: [
          {
            id: "cooler_height",
            label: "Air Cooler Height",
            step: 5,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "cpu_cooler" ? (p.specs.height_mm ?? null) : null),
          },
          {
            id: "cooler_tdp",
            label: "Rated TDP",
            step: 10,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "cpu_cooler" ? (p.specs.rated_tdp_w ?? null) : null),
          },
        ],
      };

    case "case":
      return {
        checkboxGroups: [
          {
            id: "case_type",
            label: "Type",
            defaultOpen: true,
            sortOrder: [
              "ATX Mid Tower",
              "ATX Full Tower",
              "MicroATX Mini Tower",
              "Mini ITX Tower",
              "Dual Chamber / Panoramic",
            ],
            extract: extractCaseType,
          },
          {
            id: "case_ff",
            label: "Motherboard Support",
            defaultOpen: true,
            sortOrder: ["ATX", "mATX", "Mini-ITX", "E-ATX"],
            extract: (p) =>
              p.category === "case" && p.specs.mobo_form_factors ? p.specs.mobo_form_factors : [],
          },
          {
            id: "case_panel",
            label: "Side Panel",
            defaultOpen: true,
            sortOrder: ["Tempered Glass", "Mesh", "Acrylic", "Solid"],
            extract: extractCaseSidePanel,
          },
          {
            id: "case_color",
            label: "Color",
            defaultOpen: true,
            extract: (p) => (p.category === "case" ? extractColorFromTitle(p.name) : []),
          },
          {
            id: "case_rad",
            label: "Supported Radiator Sizes",
            defaultOpen: false,
            sortOrder: ["420 mm", "360 mm", "280 mm", "240 mm", "120 mm"],
            extract: extractCaseRadiators,
          },
          {
            id: "case_psu_ff",
            label: "PSU Form Factor",
            defaultOpen: false,
            extract: (p) =>
              p.category === "case" && p.specs.psu_form_factors ? p.specs.psu_form_factors : [],
          },
          {
            id: "case_usbc",
            label: "Front Panel USB",
            defaultOpen: false,
            extract: (p) =>
              p.category === "case" && /\b(type[\s-]?c|usb[\s-]?c)\b/i.test(p.name)
                ? ["USB Type-C"]
                : [],
          },
          {
            id: "case_style",
            label: "Airflow & Style",
            defaultOpen: false,
            extract: (p) => {
              if (p.category !== "case") return [];
              const out: string[] = [];
              if (/\b(mesh|airflow|air\b|flow)\b/i.test(p.name)) out.push("Mesh / Airflow");
              if (/\b(a?rgb)\b/i.test(p.name)) out.push("ARGB / RGB");
              if (/\bwood|walnut|oak\b/i.test(p.name)) out.push("Wood Accent");
              return out;
            },
          },
        ],
        rangeSliders: [
          {
            id: "case_max_gpu",
            label: "Max GPU Length",
            step: 10,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "case" ? (p.specs.max_gpu_length_mm ?? null) : null),
          },
          {
            id: "case_max_cooler",
            label: "Max Cooler Height",
            step: 5,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "case" ? (p.specs.max_cooler_height_mm ?? null) : null),
          },
          {
            id: "case_max_psu",
            label: "Max PSU Length",
            step: 10,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "case" ? (p.specs.max_psu_length_mm ?? null) : null),
          },
          {
            id: "case_fans",
            label: "Included Fans",
            step: 1,
            unit: "fans",
            format: (v) => `${v} fans`,
            extract: (p) => (p.category === "case" ? (p.specs.included_fans ?? null) : null),
          },
        ],
      };

    case "psu":
      return {
        checkboxGroups: [
          {
            id: "psu_eff",
            label: "Efficiency Rating",
            defaultOpen: true,
            sortOrder: [
              "80+ Titanium",
              "80+ Platinum",
              "80+ Gold",
              "80+ Silver",
              "80+ Bronze",
              "80+ White",
            ],
            extract: (p) =>
              p.category === "psu" && p.specs.efficiency && p.specs.efficiency !== "none"
                ? [`80+ ${p.specs.efficiency[0]?.toUpperCase()}${p.specs.efficiency.slice(1)}`]
                : [],
          },
          {
            id: "psu_mod",
            label: "Modularity",
            defaultOpen: true,
            sortOrder: ["Full", "Semi", "Non"],
            extract: (p) =>
              p.category === "psu" && p.specs.modular
                ? [`${p.specs.modular[0]?.toUpperCase()}${p.specs.modular.slice(1)}`]
                : [],
          },
          {
            id: "psu_atx",
            label: "ATX Version",
            defaultOpen: true,
            sortOrder: ["ATX 3.1", "ATX 3.0", "ATX 2.x"],
            extract: (p) =>
              p.category === "psu" && p.specs.atx_version ? [`ATX ${p.specs.atx_version}`] : [],
          },
          {
            id: "psu_ff",
            label: "Type (Form Factor)",
            defaultOpen: true,
            sortOrder: ["ATX", "SFX", "SFX-L"],
            extract: (p) =>
              p.category === "psu" && p.specs.form_factor ? [p.specs.form_factor] : [],
          },
          {
            id: "psu_12v2x6",
            label: "12V-2x6 / 12VHPWR",
            defaultOpen: false,
            sortOrder: ["Yes (PCIe 5.0/5.1)", "No"],
            extract: (p) => {
              if (p.category !== "psu") return [];
              const hasNative =
                (p.specs.connectors?.v12_2x6 ?? 0) > 0 ||
                p.specs.atx_version === "3.1" ||
                p.specs.atx_version === "3.0" ||
                /\b(12v[\s-]?2x6|12vhpwr|pcie\s*5)\b/i.test(p.name);
              return [hasNative ? "Yes (PCIe 5.0/5.1)" : "No"];
            },
          },
          {
            id: "psu_watt_tier",
            label: "Wattage Range",
            defaultOpen: false,
            sortOrder: ["<550 W", "550–650 W", "700–750 W", "800–850 W", "1000 W+"],
            extract: (p) => {
              if (p.category !== "psu" || !p.specs.wattage_w) return [];
              const w = p.specs.wattage_w;
              if (w >= 1000) return ["1000 W+"];
              if (w >= 800) return ["800–850 W"];
              if (w >= 700) return ["700–750 W"];
              if (w >= 550) return ["550–650 W"];
              return ["<550 W"];
            },
          },
          {
            id: "psu_color",
            label: "Color",
            defaultOpen: false,
            extract: (p) => (p.category === "psu" ? extractColorFromTitle(p.name) : []),
          },
        ],
        rangeSliders: [
          {
            id: "psu_watt",
            label: "Wattage",
            step: 50,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "psu" ? (p.specs.wattage_w ?? null) : null),
          },
          {
            id: "psu_len",
            label: "Length",
            step: 5,
            unit: "mm",
            format: (v) => `${v} mm`,
            extract: (p) => (p.category === "psu" ? (p.specs.length_mm ?? null) : null),
          },
        ],
      };

    case "ups":
      return {
        checkboxGroups: [
          {
            id: "ups_wave",
            label: "Waveform",
            defaultOpen: true,
            sortOrder: ["Pure Sine", "Stepped Sine"],
            extract: (p) =>
              p.category === "ups" && p.specs.waveform
                ? [p.specs.waveform === "pure_sine" ? "Pure Sine" : "Stepped Sine"]
                : [],
          },
          {
            id: "ups_topo",
            label: "Topology",
            defaultOpen: true,
            sortOrder: ["Line-Interactive", "Online", "Offline"],
            extract: (p) => {
              if (p.category !== "ups" || !p.specs.topology) return [];
              if (p.specs.topology === "line_interactive") return ["Line-Interactive"];
              if (p.specs.topology === "online") return ["Online"];
              return ["Offline"];
            },
          },
          {
            id: "ups_avr",
            label: "AVR (Voltage Reg.)",
            defaultOpen: false,
            sortOrder: ["Yes", "No"],
            extract: (p) =>
              p.category === "ups" && p.specs.avr !== null ? [p.specs.avr ? "Yes" : "No"] : [],
          },
        ],
        rangeSliders: [
          {
            id: "ups_va",
            label: "Capacity (VA)",
            step: 100,
            unit: "VA",
            format: (v) => `${v} VA`,
            extract: (p) => (p.category === "ups" ? (p.specs.va ?? null) : null),
          },
          {
            id: "ups_watts",
            label: "Capacity (W)",
            step: 50,
            unit: "W",
            format: (v) => `${v} W`,
            extract: (p) => (p.category === "ups" ? (p.specs.watts ?? null) : null),
          },
        ],
      };

    case "monitor":
      return {
        checkboxGroups: [
          {
            id: "mon_res",
            label: "Resolution",
            defaultOpen: true,
            sortOrder: [
              "1080p (1920×1080)",
              "1440p (2560×1440)",
              "UWQHD (3440×1440)",
              "4K (3840×2160)",
            ],
            extract: extractMonitorResolution,
          },
          {
            id: "mon_panel",
            label: "Panel Type",
            defaultOpen: true,
            sortOrder: ["IPS", "Nano IPS", "VA", "OLED", "QD-OLED", "WOLED", "Mini-LED", "TN"],
            extract: extractMonitorPanel,
          },
          {
            id: "mon_curved",
            label: "Curved Screen",
            defaultOpen: true,
            sortOrder: ["Curved", "Flat"],
            extract: (p) =>
              p.category === "monitor"
                ? [/\b(curved|1000r|1500r|1800r)\b/i.test(p.name) ? "Curved" : "Flat"]
                : [],
          },
          {
            id: "mon_sync",
            label: "Frame Sync",
            defaultOpen: true,
            sortOrder: ["FreeSync", "G-Sync", "Adaptive Sync"],
            extract: extractMonitorSync,
          },
          {
            id: "mon_rt",
            label: "Response Time",
            defaultOpen: false,
            sortOrder: ["≤ 0.5 ms", "1 ms", "2–4 ms", "5 ms+"],
            extract: extractMonitorResponseTime,
          },
          {
            id: "mon_aspect",
            label: "Aspect Ratio",
            defaultOpen: false,
            sortOrder: ["16:9", "21:9", "32:9"],
            extract: (p) => {
              if (p.category !== "monitor") return [];
              if (/\b32:9\b|super\s*ultra[\s-]?wide/i.test(p.name)) return ["32:9"];
              if (p.specs.resolution === "uw1440p" || /\b21:9\b|ultra[\s-]?wide/i.test(p.name)) {
                return ["21:9"];
              }
              return ["16:9"];
            },
          },
          {
            id: "mon_hdr",
            label: "HDR Tier",
            defaultOpen: false,
            extract: extractMonitorHdr,
          },
          {
            id: "mon_iface",
            label: "Inputs / Interface",
            defaultOpen: false,
            sortOrder: ["HDMI", "DisplayPort", "USB Type-C", "VGA"],
            extract: extractMonitorInterfaces,
          },
          {
            id: "mon_speakers",
            label: "Built-in Speakers",
            defaultOpen: false,
            extract: (p) =>
              p.category === "monitor" &&
              /\b(speaker|speakers|built[\s-]?in\s*audio)\b/i.test(p.name)
                ? ["Yes"]
                : [],
          },
        ],
        rangeSliders: [
          {
            id: "mon_size",
            label: "Screen Size",
            step: 1,
            unit: '"',
            format: (v) => `${v}"`,
            extract: (p) => (p.category === "monitor" ? (p.specs.size_in ?? null) : null),
          },
          {
            id: "mon_hz",
            label: "Refresh Rate",
            step: 10,
            unit: "Hz",
            format: (v) => `${v} Hz`,
            extract: (p) => (p.category === "monitor" ? (p.specs.refresh_hz ?? null) : null),
          },
        ],
      };
  }
}
