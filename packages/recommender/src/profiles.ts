import type { Workload } from "./types.ts";

export type MonitorClass = "gaming_1080p" | "gaming_1440p" | "gaming_4k" | "creator" | "office";

export interface WorkloadProfile {
  id: Workload;
  label: string;
  shortDescription: string;
  cpuMetric: "gaming" | "st" | "mt";
  gpuMetric: "raster_1080" | "raster_1440" | "raster_4k" | null;
  weights: {
    gpu: number;
    cpu: number;
    ram: number;
    storage: number;
    vram: number;
    efficiency: number;
  };
  minVramGb: number;
  nvidiaMode: "any" | "preferred" | "required";
  allowNoGpu: boolean;
  noGpuOnlyBelowInr: number | null;
  minRamGb: number;
  targetRamGbLowBudget: number;
  ramTargetThresholdInr: number | null;
  targetRamGb: number;
  maxRamGb: number;
  minStorageGb: number;
  scratchDriveMinBudgetInr: number | null;
  monitorClass: MonitorClass;
}

export const WORKLOAD_PROFILES: Record<Workload, WorkloadProfile> = {
  gaming_1080p: {
    id: "gaming_1080p",
    label: "1080p Gaming",
    shortDescription: "High-refresh 1080p esports & AAA gaming",
    cpuMetric: "gaming",
    gpuMetric: "raster_1080",
    weights: { gpu: 0.65, cpu: 0.3, ram: 0.05, storage: 0, vram: 0, efficiency: 0 },
    minVramGb: 8,
    nvidiaMode: "any",
    allowNoGpu: false,
    noGpuOnlyBelowInr: null,
    minRamGb: 16,
    targetRamGbLowBudget: 16,
    ramTargetThresholdInr: 65_000,
    targetRamGb: 32,
    maxRamGb: 32,
    minStorageGb: 1000,
    scratchDriveMinBudgetInr: null,
    monitorClass: "gaming_1080p",
  },
  gaming_1440p: {
    id: "gaming_1440p",
    label: "1440p Gaming",
    shortDescription: "High-refresh QHD gaming with 12 GB+ VRAM",
    cpuMetric: "gaming",
    gpuMetric: "raster_1440",
    weights: { gpu: 0.7, cpu: 0.25, ram: 0.05, storage: 0, vram: 0, efficiency: 0 },
    minVramGb: 12,
    nvidiaMode: "any",
    allowNoGpu: false,
    noGpuOnlyBelowInr: null,
    minRamGb: 32,
    targetRamGbLowBudget: 32,
    ramTargetThresholdInr: null,
    targetRamGb: 32,
    maxRamGb: 32,
    minStorageGb: 1000,
    scratchDriveMinBudgetInr: null,
    monitorClass: "gaming_1440p",
  },
  gaming_4k: {
    id: "gaming_4k",
    label: "4K Gaming",
    shortDescription: "Ultra-HD 4K gaming with 16 GB+ VRAM and 2 TB NVMe",
    cpuMetric: "gaming",
    gpuMetric: "raster_4k",
    weights: { gpu: 0.75, cpu: 0.2, ram: 0.05, storage: 0, vram: 0, efficiency: 0 },
    minVramGb: 16,
    nvidiaMode: "any",
    allowNoGpu: false,
    noGpuOnlyBelowInr: null,
    minRamGb: 32,
    targetRamGbLowBudget: 32,
    ramTargetThresholdInr: null,
    targetRamGb: 32,
    maxRamGb: 32,
    minStorageGb: 2000,
    scratchDriveMinBudgetInr: null,
    monitorClass: "gaming_4k",
  },
  video_editing: {
    id: "video_editing",
    label: "Video Editing",
    shortDescription: "DaVinci Resolve / Premiere Pro multi-core & NVENC workstation",
    cpuMetric: "mt",
    gpuMetric: "raster_1440",
    weights: { gpu: 0.25, cpu: 0.4, ram: 0.2, storage: 0.15, vram: 0, efficiency: 0 },
    minVramGb: 8,
    nvidiaMode: "preferred",
    allowNoGpu: false,
    noGpuOnlyBelowInr: null,
    minRamGb: 32,
    targetRamGbLowBudget: 32,
    ramTargetThresholdInr: null,
    targetRamGb: 64,
    maxRamGb: 64,
    minStorageGb: 1000,
    scratchDriveMinBudgetInr: 100_000,
    monitorClass: "creator",
  },
  motion_3d: {
    id: "motion_3d",
    label: "3D & Motion Graphics",
    shortDescription: "Blender / CUDA rendering with NVIDIA 12 GB+ VRAM",
    cpuMetric: "mt",
    gpuMetric: "raster_1440",
    weights: { gpu: 0.45, cpu: 0.3, ram: 0.15, storage: 0, vram: 0.1, efficiency: 0 },
    minVramGb: 12,
    nvidiaMode: "required",
    allowNoGpu: false,
    noGpuOnlyBelowInr: null,
    minRamGb: 32,
    targetRamGbLowBudget: 32,
    ramTargetThresholdInr: null,
    targetRamGb: 64,
    maxRamGb: 64,
    minStorageGb: 2000,
    scratchDriveMinBudgetInr: null,
    monitorClass: "creator",
  },
  dev_ai: {
    id: "dev_ai",
    label: "Dev & Local AI",
    shortDescription: "CUDA local LLM / ML training with high VRAM & RAM",
    cpuMetric: "mt",
    gpuMetric: "raster_1440",
    weights: { gpu: 0.15, cpu: 0.2, ram: 0.2, storage: 0, vram: 0.45, efficiency: 0 },
    minVramGb: 12,
    nvidiaMode: "required",
    allowNoGpu: false,
    noGpuOnlyBelowInr: null,
    minRamGb: 32,
    targetRamGbLowBudget: 32,
    ramTargetThresholdInr: null,
    targetRamGb: 64,
    maxRamGb: 64,
    minStorageGb: 2000,
    scratchDriveMinBudgetInr: null,
    monitorClass: "creator",
  },
  office: {
    id: "office",
    label: "Office & Productivity",
    shortDescription: "Quiet, snappy everyday productivity & study build",
    cpuMetric: "st",
    gpuMetric: null,
    weights: { gpu: 0, cpu: 0.5, ram: 0, storage: 0, vram: 0, efficiency: 0.5 },
    minVramGb: 0,
    nvidiaMode: "any",
    allowNoGpu: true,
    noGpuOnlyBelowInr: 60_000,
    minRamGb: 16,
    targetRamGbLowBudget: 16,
    ramTargetThresholdInr: null,
    targetRamGb: 16,
    maxRamGb: 32,
    minStorageGb: 500,
    scratchDriveMinBudgetInr: null,
    monitorClass: "office",
  },
};

export function getTargetRamGb(profile: WorkloadProfile, budgetInr: number): number {
  if (profile.ramTargetThresholdInr !== null && budgetInr < profile.ramTargetThresholdInr) {
    return profile.targetRamGbLowBudget;
  }
  return profile.targetRamGb;
}
