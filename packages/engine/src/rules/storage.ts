import type { Issue, ResolvedBuild } from "../types.ts";

function m2LengthCode(formFactor: string | null): "2230" | "2280" | "22110" | null {
  if (formFactor === "m2_2230") return "2230";
  if (formFactor === "m2_2280") return "2280";
  if (formFactor === "m2_22110") return "22110";
  return null;
}

export function checkStorageRules(build: ResolvedBuild): Issue[] {
  const issues: Issue[] = [];
  const { motherboard, case: pcCase, storage } = build;
  if (storage.length === 0) return issues;

  const missingStoragePrimary = storage.some(
    (s) => s.part.specs.interface === null || s.part.specs.form_factor === null,
  );

  // Expand storage items by qty
  const nvmeDrives: Array<{
    name: string;
    length: "2230" | "2280" | "22110" | null;
    gen: number | null;
  }> = [];
  let sataCount = 0;
  let bays25Needed = 0;
  let bays35Needed = 0;

  for (const entry of storage) {
    const { interface: iface, form_factor: ff, pcie_gen: gen } = entry.part.specs;
    for (let i = 0; i < entry.qty; i += 1) {
      if (iface === "nvme") {
        nvmeDrives.push({ name: entry.part.name, length: m2LengthCode(ff), gen });
      } else if (iface === "sata") {
        sataCount += 1;
        if (ff === "2_5") bays25Needed += 1;
        if (ff === "3_5") bays35Needed += 1;
      }
    }
  }

  if (motherboard) {
    // S01 (primary): NVMe drives vs M.2 slots (length match)
    const disabledSataPorts = new Set<number>();

    if (nvmeDrives.length > 0) {
      if (missingStoragePrimary || motherboard.specs.m2_slots === null) {
        issues.push({
          ruleId: "S01",
          ruleClass: "primary",
          severity: "unverified",
          slots: ["storage", "motherboard"],
          title: "M.2 slot compatibility unverified",
          detail: "Motherboard M.2 slot specs or SSD form factor is missing.",
          fixes: [],
        });
      } else {
        // Assign drives to highest-PCIe-gen compatible free slots first
        const availableSlots = motherboard.specs.m2_slots
          .map((slot, idx) => ({ ...slot, idx }))
          .sort((a, b) => b.pcie_gen - a.pcie_gen);
        const usedIndices = new Set<number>();
        let unplaced = 0;
        let gen5Downgraded = false;

        for (const drive of nvmeDrives) {
          const matchSlot = availableSlots.find(
            (slot) =>
              !usedIndices.has(slot.idx) &&
              (drive.length === null || slot.lengths.includes(drive.length)),
          );
          if (!matchSlot) {
            unplaced += 1;
          } else {
            usedIndices.add(matchSlot.idx);
            if (matchSlot.disables_sata) {
              for (const port of matchSlot.disables_sata) disabledSataPorts.add(port);
            }
            if (drive.gen !== null && drive.gen > matchSlot.pcie_gen) {
              gen5Downgraded = true;
            }
          }
        }

        if (unplaced > 0) {
          issues.push({
            ruleId: "S01",
            ruleClass: "primary",
            severity: "error",
            slots: ["storage", "motherboard"],
            title: `Not enough M.2 slots (${nvmeDrives.length} NVMe drives for ${motherboard.specs.m2_slots.length} slots)`,
            detail: `${motherboard.name} cannot accommodate ${unplaced} of the selected NVMe SSDs (check M.2 slot count and physical length).`,
            values: {
              required: nvmeDrives.length,
              available: motherboard.specs.m2_slots.length,
              unit: "count",
            },
            fixes: [
              {
                kind: "filter",
                category: "motherboard",
                label: "Show motherboards with more M.2 slots",
                constraint: { field: "m2_slots", op: "gte", value: nvmeDrives.length },
              },
            ],
          });
        }

        // S03 (secondary): Used M.2 slot disables SATA ports
        if (disabledSataPorts.size > 0) {
          const sortedPorts = [...disabledSataPorts].sort((a, b) => a - b);
          issues.push({
            ruleId: "S03",
            ruleClass: "secondary",
            severity: "info",
            slots: ["storage", "motherboard"],
            title: `M.2 slot shares lanes with SATA port${sortedPorts.length > 1 ? "s" : ""} ${sortedPorts.join(", ")}`,
            detail: `Populating all selected M.2 slots on ${motherboard.name} disables SATA port(s) ${sortedPorts.join(", ")}.`,
            fixes: [],
          });
        }

        // S05 (secondary): Gen5 SSD in Gen4 (or older) slot
        if (gen5Downgraded) {
          issues.push({
            ruleId: "S05",
            ruleClass: "secondary",
            severity: "info",
            slots: ["storage", "motherboard"],
            title: "NVMe SSD will run at lower PCIe generation",
            detail: `A selected PCIe Gen5 SSD will operate at Gen4/Gen3 speed in the available M.2 slot on ${motherboard.name}.`,
            fixes: [],
          });
        }
      }
    }

    // S02 (primary): SATA devices vs usable SATA ports
    if (sataCount > 0) {
      if (motherboard.specs.sata_ports === null) {
        issues.push({
          ruleId: "S02",
          ruleClass: "primary",
          severity: "unverified",
          slots: ["storage", "motherboard"],
          title: "Motherboard SATA port count unverified",
          detail: `${motherboard.name} has no documented SATA port count.`,
          fixes: [],
        });
      } else {
        const usableSata = Math.max(0, motherboard.specs.sata_ports - disabledSataPorts.size);
        if (sataCount > usableSata) {
          issues.push({
            ruleId: "S02",
            ruleClass: "primary",
            severity: "error",
            slots: ["storage", "motherboard"],
            title: `Insufficient SATA ports (${sataCount} drives > ${usableSata} usable ports)`,
            detail: `${motherboard.name} has ${usableSata} usable SATA ports (${motherboard.specs.sata_ports} total minus ${disabledSataPorts.size} shared with M.2).`,
            values: { required: sataCount, available: usableSata, unit: "count" },
            fixes: [],
          });
        }
      }
    }
  }

  // S04 (secondary): Case 2.5" / 3.5" drive bays (3.5" bays accept 2.5" drives)
  if (pcCase && (bays25Needed > 0 || bays35Needed > 0)) {
    const b25 = pcCase.specs.bays_2_5;
    const b35 = pcCase.specs.bays_3_5;
    if (b25 !== null && b35 !== null) {
      if (bays35Needed > b35) {
        issues.push({
          ruleId: "S04",
          ruleClass: "secondary",
          severity: "error",
          slots: ["storage", "case"],
          title: `Insufficient 3.5-inch drive bays (${bays35Needed} needed > ${b35} available)`,
          detail: `${pcCase.name} only provides ${b35} 3.5-inch drive bay${b35 === 1 ? "" : "s"}.`,
          values: { required: bays35Needed, available: b35, unit: "count" },
          fixes: [
            {
              kind: "filter",
              category: "case",
              label: `Show cases with ${bays35Needed}+ 3.5-inch bays`,
              constraint: { field: "bays_3_5", op: "gte", value: bays35Needed },
            },
          ],
        });
      } else {
        const remaining35 = b35 - bays35Needed;
        const totalFor25 = b25 + remaining35;
        if (bays25Needed > totalFor25) {
          issues.push({
            ruleId: "S04",
            ruleClass: "secondary",
            severity: "error",
            slots: ["storage", "case"],
            title: `Insufficient 2.5-inch drive bays (${bays25Needed} needed > ${totalFor25} available)`,
            detail: `${pcCase.name} has ${b25} dedicated 2.5-inch bays and ${remaining35} free 3.5-inch bays remaining.`,
            values: { required: bays25Needed, available: totalFor25, unit: "count" },
            fixes: [],
          });
        }
      }
    }
  }

  return issues;
}
