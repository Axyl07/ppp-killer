"use client";

import type { PartCategory } from "@rig/schema";
import {
  BatteryCharging,
  Box,
  CircuitBoard,
  Cpu,
  Fan,
  HardDrive,
  MemoryStick,
  Monitor,
  SquareStack,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

const CATEGORY_ICON_MAP = {
  cpu: Cpu,
  cpu_cooler: Fan,
  motherboard: CircuitBoard,
  memory: MemoryStick,
  storage: HardDrive,
  gpu: SquareStack,
  case: Box,
  psu: Zap,
  ups: BatteryCharging,
  monitor: Monitor,
} as const;

const ORB_BLOCKED_IMAGE_HOSTS = new Set(["mdcomputers.in", "www.mdcomputers.in"]);

function isSafeRemoteImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (ORB_BLOCKED_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function ProductThumb({
  partId,
  name,
  category,
  imageUrl,
  size = "md",
}: {
  partId: string;
  name: string;
  category: PartCategory;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const dim = size === "sm" ? 32 : size === "lg" ? 56 : 40;
  const boxCls =
    size === "sm"
      ? "h-8 w-8 rounded"
      : size === "lg"
        ? "h-14 w-14 rounded-lg"
        : "h-10 w-10 rounded-md";
  const iconCls = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-6 w-6" : "h-5 w-5";

  const src = partId.startsWith("auto-")
    ? isSafeRemoteImageUrl(imageUrl)
    : `/images/parts/${partId}.webp`;

  useEffect(() => {
    setFailed(false);
    const img = imgRef.current;
    if (img?.complete) {
      if (img.naturalWidth > 0) {
        setLoaded(true);
      } else {
        setFailed(true);
      }
    } else {
      setLoaded(false);
    }
  }, [src]);

  const Icon = CATEGORY_ICON_MAP[category] ?? Cpu;

  if (failed || !src) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex ${boxCls} shrink-0 items-center justify-center border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--muted)]`}
      >
        <Icon className={iconCls} />
      </span>
    );
  }

  return (
    <span
      className={`relative inline-flex ${boxCls} shrink-0 items-center justify-center overflow-hidden border border-[var(--border)] p-0.5 transition-colors ${
        loaded ? "bg-white" : "bg-[var(--surface-elevated)] text-[var(--muted)]"
      }`}
    >
      {!loaded ? <Icon aria-hidden="true" className={iconCls} /> : null}
      <img
        ref={imgRef}
        src={src}
        alt={name}
        width={dim}
        height={dim}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth > 0) {
            setLoaded(true);
          } else {
            setFailed(true);
          }
        }}
        onError={() => setFailed(true)}
        className={`absolute inset-0.5 h-[calc(100%-4px)] w-[calc(100%-4px)] object-contain transition-opacity ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
      />
    </span>
  );
}

export function RetailerLogo({
  retailerId,
  name,
  size = 18,
}: {
  retailerId: string;
  name: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    const initials = name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("");
    return (
      <span
        aria-hidden="true"
        style={{ width: size, height: size }}
        className="inline-flex shrink-0 items-center justify-center rounded-sm border border-[var(--border)] bg-[var(--surface-elevated)] font-mono-spec text-[9px] font-semibold text-[var(--muted)]"
      >
        {initials || "?"}
      </span>
    );
  }

  return (
    <span
      style={{ width: size, height: size }}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-sm border border-[var(--border)] bg-white p-[1px]"
    >
      <img
        src={`/images/stores/${retailerId}.png`}
        alt={`${name} logo`}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain"
      />
    </span>
  );
}
