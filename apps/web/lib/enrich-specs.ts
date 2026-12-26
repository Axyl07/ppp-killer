import type { PartCategory } from "@rig/schema";

/**
 * Extracts missing hardware specifications from a product's title when the
 * stored spec field is `null` or empty. Never overrides an existing non-null spec.
 */
export function extractCoolerFanMmFromTitle(title: string): number | null {
  const match = title.match(/\b(80|90|92|120|135|140)\s*mm\b/i);
  return match?.[1] ? Number(match[1]) : null;
}

export function extractCoolerRadiatorMmFromTitle(title: string): 120 | 240 | 280 | 360 | null {
  const match = title.match(/\b(120|240|280|360)\s*mm\b/i);
  if (!match?.[1]) return null;
  const val = Number(match[1]);
  if (val === 120 || val === 240 || val === 280 || val === 360) return val;
  return null;
}

export function extractCoolerHeightMmFromTitle(title: string): number | null {
  // Explicit tower height mention (e.g. "155mm height", "height 158mm", or 145–175mm tower size)
  const explicit = title.match(/\b(?:height|tall|clearance)[\s:]*(\d{2,3})\s*mm\b/i);
  if (explicit?.[1]) {
    const val = Number(explicit[1]);
    if (val >= 25 && val <= 190) return val;
  }
  const reverse = title.match(/\b(\d{2,3})\s*mm\s*(?:height|tall)\b/i);
  if (reverse?.[1]) {
    const val = Number(reverse[1]);
    if (val >= 25 && val <= 190) return val;
  }
  // Common air-tower height numbers that aren't standard fan/radiator diameters
  const generic = title.match(/\b(14[5-9]|15[0-9]|16[0-9]|17[0-5])\s*mm\b/i);
  if (generic?.[1]) {
    return Number(generic[1]);
  }
  return null;
}

export function enrichSpecsFromTitle(
  category: PartCategory,
  title: string,
  rawSpecs: unknown,
): Record<string, unknown> {
  if (!rawSpecs || typeof rawSpecs !== "object") {
    return {};
  }
  const specs = { ...(rawSpecs as Record<string, unknown>) };

  switch (category) {
    case "cpu_cooler": {
      if (specs.type === "aio") {
        if (specs.radiator_mm == null) {
          const rad = extractCoolerRadiatorMmFromTitle(title);
          if (rad) specs.radiator_mm = rad;
        }
      } else {
        if (specs.height_mm == null) {
          const height = extractCoolerHeightMmFromTitle(title);
          if (height) specs.height_mm = height;
        }
      }

      if (specs.fans == null) {
        const fanCountMatch = title.match(/\b([1-4])\s*[x×]\s*(?:92|120|140)\s*mm\b/i);
        const duoMatch = /\b(dual[\s-]?fan|duo|2\s*[x×]\s*p12|twin\s*fan)\b/i.test(title);
        const fanMm = extractCoolerFanMmFromTitle(title);
        if (fanCountMatch?.[1]) {
          specs.fans = Number(fanCountMatch[1]);
        } else if (duoMatch) {
          specs.fans = 2;
        } else if (specs.type === "aio" && typeof specs.radiator_mm === "number") {
          specs.fans =
            specs.radiator_mm === 360
              ? 3
              : specs.radiator_mm === 240 || specs.radiator_mm === 280
                ? 2
                : 1;
        } else if (fanMm) {
          specs.fans = 1;
        }
      }

      if (specs.rated_tdp_w == null) {
        const tdpMatch = title.match(/\b(\d{2,3})\s*w\s*tdp\b/i);
        if (tdpMatch?.[1]) {
          const tdp = Number(tdpMatch[1]);
          if (tdp >= 65 && tdp <= 400) specs.rated_tdp_w = tdp;
        }
      }
      break;
    }

    case "case": {
      if (specs.included_fans == null) {
        const fanMatch = title.match(
          /\b([1-9])\s*(?:x\s*)?(?:pre[\s-]?installed\s*)?(?:a?rgb|frgb|led|pwm|120mm|140mm)?\s*fans?\b/i,
        );
        if (fanMatch?.[1]) {
          const count = Number(fanMatch[1]);
          if (count >= 1 && count <= 10) specs.included_fans = count;
        }
      }
      if (specs.max_gpu_length_mm == null) {
        const gpuLen = title.match(/\bgpu\s*(?:up\s*to|max|length|clearance)?\s*(\d{3})\s*mm\b/i);
        if (gpuLen?.[1]) {
          const len = Number(gpuLen[1]);
          if (len >= 200 && len <= 500) specs.max_gpu_length_mm = len;
        }
      }
      break;
    }

    case "psu": {
      if (specs.wattage_w == null) {
        const wMatch = title.match(/\b(\d{3,4})\s*w(?:att)?s?\b/i);
        if (wMatch?.[1]) {
          const w = Number(wMatch[1]);
          if (w >= 350 && w <= 2000) specs.wattage_w = w;
        }
      }
      if (specs.efficiency == null) {
        if (/\btitanium\b/i.test(title)) specs.efficiency = "titanium";
        else if (/\bplatinum\b/i.test(title)) specs.efficiency = "platinum";
        else if (/\bgold\b/i.test(title)) specs.efficiency = "gold";
        else if (/\bsilver\b/i.test(title)) specs.efficiency = "silver";
        else if (/\bbronze\b/i.test(title)) specs.efficiency = "bronze";
        else if (/\b80\s*\+\s*white\b/i.test(title)) specs.efficiency = "white";
      }
      if (specs.modular == null) {
        if (/\bfull(?:y)?[\s-]?modular\b/i.test(title)) specs.modular = "full";
        else if (/\bsemi[\s-]?modular\b/i.test(title)) specs.modular = "semi";
        else if (/\bnon[\s-]?modular\b/i.test(title)) specs.modular = "non";
      }
      break;
    }

    case "memory": {
      if (specs.cas_latency == null) {
        const cl = title.match(/\b(?:cl|c)\s*(\d{2})\b/i);
        if (cl?.[1]) {
          const val = Number(cl[1]);
          if (val >= 14 && val <= 48) specs.cas_latency = val;
        }
      }
      if (specs.speed_mt_s == null) {
        const spd = title.match(/\b(\d{4})\s*(?:mhz|mt\/s)\b/i);
        if (spd?.[1]) {
          const val = Number(spd[1]);
          if (val >= 2133 && val <= 9600) specs.speed_mt_s = val;
        }
      }
      break;
    }

    case "monitor": {
      if (specs.size_in == null) {
        const sz = title.match(/\b(2[1-9]|3[0-9]|4[0-9]|5[0-7])(?:\.\d)?\s*(?:"|inch|in\b)/i);
        if (sz?.[1]) specs.size_in = Number(sz[1]);
      }
      if (specs.refresh_hz == null) {
        const hz = title.match(/\b(\d{2,3})\s*hz\b/i);
        if (hz?.[1]) {
          const val = Number(hz[1]);
          if (val >= 60 && val <= 540) specs.refresh_hz = val;
        }
      }
      if (specs.panel == null) {
        if (/\boled\b/i.test(title)) specs.panel = "oled";
        else if (/\bips\b/i.test(title)) specs.panel = "ips";
        else if (/\bva\b/i.test(title)) specs.panel = "va";
        else if (/\btn\b/i.test(title)) specs.panel = "tn";
      }
      break;
    }

    case "gpu": {
      if (specs.vram_gb == null) {
        const vram = title.match(/\b(4|6|8|10|12|16|20|24|32)\s*gb\b/i);
        if (vram?.[1]) specs.vram_gb = Number(vram[1]);
      }
      break;
    }

    default:
      break;
  }

  return specs;
}
