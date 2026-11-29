import type { Issue, ResolvedBuild } from "../types.ts";

export function checkFormFactorRules(build: ResolvedBuild): Issue[] {
  const issues: Issue[] = [];
  const { motherboard, case: pcCase, psu, storage } = build;
  if (!pcCase) return issues;

  // F01 (primary): Case <-> Motherboard form factor
  if (motherboard) {
    if (motherboard.specs.form_factor === null || pcCase.specs.mobo_form_factors === null) {
      issues.push({
        ruleId: "F01",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["motherboard", "case"],
        title: "Case motherboard form-factor support unverified",
        detail: "Motherboard form factor or case form-factor support list is missing.",
        fixes: [],
      });
    } else if (!pcCase.specs.mobo_form_factors.includes(motherboard.specs.form_factor)) {
      issues.push({
        ruleId: "F01",
        ruleClass: "primary",
        severity: "error",
        slots: ["motherboard", "case"],
        title: `${motherboard.specs.form_factor} motherboard does not fit ${pcCase.name}`,
        detail: `${pcCase.name} supports ${pcCase.specs.mobo_form_factors.join(", ")}, not ${motherboard.specs.form_factor}.`,
        fixes: [
          {
            kind: "filter",
            category: "case",
            label: `Show cases supporting ${motherboard.specs.form_factor}`,
            constraint: {
              field: "mobo_form_factors",
              op: "includes",
              value: motherboard.specs.form_factor,
            },
          },
          {
            kind: "filter",
            category: "motherboard",
            label: `Show ${pcCase.specs.mobo_form_factors.join("/")} motherboards`,
            constraint: { field: "form_factor", op: "in", value: pcCase.specs.mobo_form_factors },
          },
        ],
      });
    }
  }

  // F02 (primary): Case <-> PSU form factor
  if (psu) {
    if (psu.specs.form_factor === null || pcCase.specs.psu_form_factors === null) {
      issues.push({
        ruleId: "F02",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["psu", "case"],
        title: "PSU form-factor compatibility unverified",
        detail: "PSU form factor or case supported PSU form factors are missing.",
        fixes: [],
      });
    } else if (!pcCase.specs.psu_form_factors.includes(psu.specs.form_factor)) {
      const isSfxInAtx =
        (psu.specs.form_factor === "SFX" || psu.specs.form_factor === "SFX-L") &&
        pcCase.specs.psu_form_factors.includes("ATX");

      if (isSfxInAtx) {
        issues.push({
          ruleId: "F02",
          ruleClass: "primary",
          severity: "info",
          slots: ["psu", "case"],
          title: `${psu.specs.form_factor} PSU in ATX case needs adapter bracket`,
          detail: `${psu.name} (${psu.specs.form_factor}) can mount in ${pcCase.name} (ATX) using an SFX-to-ATX bracket (verify if included in box).`,
          fixes: [],
        });
      } else {
        issues.push({
          ruleId: "F02",
          ruleClass: "primary",
          severity: "error",
          slots: ["psu", "case"],
          title: `${psu.specs.form_factor} PSU does not fit ${pcCase.name}`,
          detail: `${pcCase.name} supports ${pcCase.specs.psu_form_factors.join(", ")} power supplies only; ${psu.name} is ${psu.specs.form_factor}.`,
          fixes: [
            {
              kind: "filter",
              category: "psu",
              label: `Show ${pcCase.specs.psu_form_factors.join("/")} PSUs`,
              constraint: { field: "form_factor", op: "in", value: pcCase.specs.psu_form_factors },
            },
            {
              kind: "filter",
              category: "case",
              label: `Show cases supporting ${psu.specs.form_factor} PSUs`,
              constraint: {
                field: "psu_form_factors",
                op: "includes",
                value: psu.specs.form_factor,
              },
            },
          ],
        });
      }
    }

    // F03 (primary): Case <-> PSU physical length (mm) + HDD cage interaction
    const psuLen = psu.specs.length_mm;
    const maxPsuLen = pcCase.specs.max_psu_length_mm;
    const maxPsuCageLen = pcCase.specs.max_psu_length_with_cage_mm;

    if (psuLen === null || maxPsuLen === null) {
      issues.push({
        ruleId: "F03",
        ruleClass: "primary",
        severity: "unverified",
        slots: ["psu", "case"],
        title: "Case PSU length clearance unverified",
        detail: `Physical length specification is missing (${psuLen === null ? `${psu.name} length` : `${pcCase.name} max PSU length`}). Verify manufacturer clearance before buying.`,
        fixes: [],
      });
    } else if (psuLen > maxPsuLen) {
      issues.push({
        ruleId: "F03",
        ruleClass: "primary",
        severity: "error",
        slots: ["psu", "case"],
        title: `PSU exceeds case length limit`,
        detail: `Max PSU length ${maxPsuLen} mm · selected ${psuLen} mm (${psu.name} in ${pcCase.name}).`,
        values: { required: psuLen, available: maxPsuLen, unit: "mm" },
        fixes: [
          {
            kind: "filter",
            category: "psu",
            label: `Show PSUs <= ${maxPsuLen} mm`,
            constraint: { field: "length_mm", op: "lte", value: maxPsuLen },
          },
          {
            kind: "filter",
            category: "case",
            label: `Show cases supporting >= ${psuLen} mm PSU`,
            constraint: { field: "max_psu_length_mm", op: "gte", value: psuLen },
          },
        ],
      });
    } else {
      if (maxPsuCageLen !== null && psuLen > maxPsuCageLen) {
        const has35Drive = storage.some((s) => s.part.specs.form_factor === "3_5");
        issues.push({
          ruleId: "F03",
          ruleClass: "primary",
          severity: has35Drive ? "warning" : "info",
          slots: has35Drive ? ["psu", "case", "storage"] : ["psu", "case"],
          title: has35Drive
            ? "PSU length conflicts with 3.5-inch HDD cage"
            : "PSU requires shifting or removing HDD cage",
          detail: has35Drive
            ? `${pcCase.name} allows ${maxPsuCageLen} mm with the HDD cage installed (${maxPsuLen} mm without). Removing the cage for the ${psuLen} mm PSU conflicts with your selected 3.5-inch drive.`
            : `${psu.name} (${psuLen} mm) exceeds the ${maxPsuCageLen} mm with-cage clearance of ${pcCase.name}; remove or relocate the HDD cage.`,
          values: { required: psuLen, available: maxPsuCageLen, unit: "mm" },
          fixes: [],
        });
      }

      // F04 (secondary): tight PSU cable clearance (< 10 mm)
      const margin = maxPsuLen - psuLen;
      if (margin < 10) {
        issues.push({
          ruleId: "F04",
          ruleClass: "secondary",
          severity: "info",
          slots: ["psu", "case"],
          title: `Tight PSU cable clearance (${margin} mm margin)`,
          detail: `${psu.name} (${psuLen} mm) leaves only ${margin} mm inside ${pcCase.name} (${maxPsuLen} mm max), which may make cable routing tight.`,
          values: { required: psuLen, available: maxPsuLen, unit: "mm" },
          fixes: [],
        });
      }
    }
  }

  return issues;
}
