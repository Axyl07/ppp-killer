import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import robotsParser from "robots-parser";
import { fetch as undiciFetch } from "undici";
import { BlockedError, RobotsDisallowedError } from "./types.ts";

export const BOT_USER_AGENT = "RigCraftIN-PriceBot/1.0 (+https://rigcraft.in/about/methodology)";

export interface PoliteHttpOptions {
  minDelayMs?: number;
  jitterMs?: number;
  timeoutMs?: number;
  maxRetries?: number;
  userAgent?: string;
  fixturesDir?: string;
  recordDir?: string;
  /** Optional custom fetch implementation for unit testing PoliteHttp without network calls */
  fetchImpl?: typeof undiciFetch;
  /** Disable actual sleeps in tests */
  disableSleep?: boolean;
}

export interface HttpResponsePayload {
  url: string;
  status: number;
  body: string;
  headers: Record<string, string>;
}

const CHALLENGE_MARKERS = [
  "cf-chl",
  "just a moment...",
  "checking your browser",
  "cdn-cgi/challenge-platform",
  "attention required! | cloudflare",
];

function isChallengeBody(body: string): boolean {
  const lower = body.slice(0, 8192).toLowerCase();
  // Require both a challenge marker and small/interstitial size or explicit cf-chl
  if (lower.includes("cf-chl") || lower.includes("just a moment...")) {
    return true;
  }
  if (lower.includes("attention required! | cloudflare")) {
    return true;
  }
  return body.length < 25_000 && CHALLENGE_MARKERS.some((marker) => lower.includes(marker));
}

export class PoliteHttp {
  private readonly minDelayMs: number;
  private readonly jitterMs: number;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly userAgent: string;
  private readonly fixturesDir?: string;
  private readonly recordDir?: string;
  private readonly fetchImpl: typeof undiciFetch;
  private readonly disableSleep: boolean;

  private readonly robotsCache = new Map<string, ReturnType<typeof robotsParser>>();
  private readonly lastRequestByHost = new Map<string, number>();

  constructor(opts: PoliteHttpOptions = {}) {
    this.minDelayMs = opts.minDelayMs ?? 3000;
    this.jitterMs = opts.jitterMs ?? 2000;
    this.timeoutMs = opts.timeoutMs ?? 20_000;
    this.maxRetries = opts.maxRetries ?? 2;
    this.userAgent = opts.userAgent ?? BOT_USER_AGENT;
    this.fixturesDir = opts.fixturesDir;
    this.recordDir = opts.recordDir;
    this.fetchImpl = opts.fetchImpl ?? undiciFetch;
    this.disableSleep = opts.disableSleep ?? false;
  }

  isFixtureMode(): boolean {
    return Boolean(this.fixturesDir);
  }

  readFixture(storeId: string, filename: string): HttpResponsePayload {
    if (!this.fixturesDir) {
      throw new Error("readFixture called outside fixture mode");
    }
    const full = join(this.fixturesDir, storeId, filename);
    if (!existsSync(full)) {
      throw new Error(`Missing fixture file: ${full}`);
    }
    const body = readFileSync(full, "utf8");
    const isJson = filename.endsWith(".json");
    return {
      url: `fixture://${storeId}/${filename}`,
      status: 200,
      body,
      headers: {
        "content-type": isJson ? "application/json" : "text/html; charset=utf-8",
      },
    };
  }

  private async sleep(ms: number): Promise<void> {
    if (this.disableSleep || ms <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async waitForHostSlot(host: string): Promise<void> {
    const prev = this.lastRequestByHost.get(host);
    if (prev !== undefined) {
      const jitter = this.jitterMs > 0 ? Math.floor(Math.random() * this.jitterMs) : 0;
      const targetWait = this.minDelayMs + jitter;
      const elapsed = Date.now() - prev;
      if (elapsed < targetWait) {
        await this.sleep(targetWait - elapsed);
      }
    }
    this.lastRequestByHost.set(host, Date.now());
  }

  async isAllowedByRobots(url: string): Promise<boolean> {
    const parsed = new URL(url);
    const origin = parsed.origin;
    let parser = this.robotsCache.get(origin);
    if (!parser) {
      const robotsUrl = `${origin}/robots.txt`;
      let robotsBody = "";
      try {
        const res = await this.fetchImpl(robotsUrl, {
          headers: { "user-agent": this.userAgent },
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (res.ok) {
          robotsBody = await res.text();
        }
      } catch {
        // Missing/unreachable robots.txt defaults to allow per RFC 9309
      }
      parser = robotsParser(robotsUrl, robotsBody);
      this.robotsCache.set(origin, parser);
    }
    const allowed = parser.isAllowed(url, this.userAgent);
    return allowed !== false;
  }

  async get(
    url: string,
    opts?: { recordKey?: { storeId: string; filename: string } },
  ): Promise<HttpResponsePayload> {
    if (this.fixturesDir && opts?.recordKey) {
      return this.readFixture(opts.recordKey.storeId, opts.recordKey.filename);
    }

    const allowed = await this.isAllowedByRobots(url);
    if (!allowed) {
      throw new RobotsDisallowedError(url);
    }

    const host = new URL(url).host;

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      await this.waitForHostSlot(host);
      const res = await this.fetchImpl(url, {
        headers: {
          "user-agent": this.userAgent,
          accept: "application/json, text/html;q=0.9, */*;q=0.8",
          "accept-language": "en-IN,en;q=0.9",
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      const body = await res.text();
      const headers: Record<string, string> = {};
      res.headers.forEach((value, key) => {
        headers[key.toLowerCase()] = value;
      });

      if (res.status === 403 || isChallengeBody(body)) {
        throw new BlockedError(
          `Blocked or challenge detected (${res.status}) at ${url}`,
          res.status,
          url,
        );
      }

      if (res.status === 429 || (res.status >= 500 && res.status < 600)) {
        if (attempt === this.maxRetries) {
          if (res.status === 429) {
            throw new BlockedError(`Persistent HTTP 429 rate limit at ${url}`, 429, url);
          }
          throw new Error(`HTTP ${res.status} after ${this.maxRetries + 1} attempts at ${url}`);
        }
        const retryAfter = Number(headers["retry-after"]);
        const backoffMs =
          Number.isFinite(retryAfter) && retryAfter > 0
            ? retryAfter * 1000
            : (attempt + 1) * this.minDelayMs;
        await this.sleep(backoffMs);
        continue;
      }

      if (res.status >= 400) {
        throw new Error(`HTTP ${res.status} fetching ${url}`);
      }

      if (this.recordDir && opts?.recordKey) {
        const dest = join(this.recordDir, opts.recordKey.storeId, opts.recordKey.filename);
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, body, "utf8");
      }

      return { url, status: res.status, body, headers };
    }

    throw new Error(`Exhausted retries for ${url}`);
  }
}
