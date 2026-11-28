import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = [join(ROOT, "apps/web/app"), join(ROOT, "apps/web/components")];
const ALLOWED_EXTS = new Set([".ts", ".tsx", ".css"]);

// Disallowed visual-clutter CSS utilities per execution-plan.html §14
const DISALLOWED_CSS_PATTERNS = [
  { name: "bg-gradient", regex: /\bbg-gradient-[a-z0-9-]+/g },
  { name: "bg-linear/radial/conic", regex: /\bbg-(?:linear|radial|conic)-/g },
  { name: "css-gradient", regex: /\b(?:linear|radial|conic)-gradient\s*\(/g },
  { name: "backdrop-blur", regex: /\bbackdrop-blur(?:-[a-z0-9[\]]+)?\b/g },
  { name: "backdrop-filter-blur", regex: /backdrop-filter\s*:\s*[^;]*blur\(/g },
];

// Emoji pictographs (excludes ₹ U+20B9, arrows, geometric symbols, checkmarks, etc.)
const EMOJI_REGEX = /\p{Extended_Pictographic}/gu;

function walk(dir, acc = []) {
  try {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full, acc);
      } else if (ALLOWED_EXTS.has(extname(full))) {
        acc.push(full);
      }
    }
  } catch {
    // Directory may not exist yet in early scaffolding
  }
  return acc;
}

const violations = [];
for (const base of SCAN_DIRS) {
  for (const file of walk(base)) {
    const rel = relative(ROOT, file);
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, idx) => {
      for (const pat of DISALLOWED_CSS_PATTERNS) {
        const matches = line.match(pat.regex);
        if (matches) {
          violations.push(`${rel}:${idx + 1}: disallowed CSS (${pat.name}): ${matches.join(", ")}`);
        }
      }
      const emojis = line.match(EMOJI_REGEX);
      if (emojis) {
        violations.push(`${rel}:${idx + 1}: disallowed emoji in UI source: ${emojis.join(" ")}`);
      }
    });
  }
}

if (violations.length > 0) {
  console.error(`Calm-UI grep gate failed:\n${violations.map((v) => `  - ${v}`).join("\n")}`);
  process.exit(1);
}

console.log("Calm-UI grep gate passed (0 gradient/blur/emoji violations).");
