import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export const INDIAN_PRICE_REGEX = /^₹(\d{1,2}(,\d{2})*,\d{3}|\d{1,3})$/;
export const FROZEN_NOW = process.env.APP_NOW ?? "2026-11-01T12:00:00+05:30";

export interface ErrorCollector {
  consoleErrors: string[];
  pageErrors: string[];
  failedRequests: string[];
  assertClean: () => void;
}

export function attachErrorListeners(page: Page): ErrorCollector {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });
  page.on("requestfailed", (req) => {
    const errText = req.failure()?.errorText ?? "failed";
    if (errText === "net::ERR_ABORTED") return;
    failedRequests.push(`${req.method()} ${req.url()} (${errText})`);
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().includes("/nonexistent-")) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    consoleErrors,
    pageErrors,
    failedRequests,
    assertClean() {
      expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join("; ")}`).toEqual([]);
      expect(pageErrors, `Unexpected page errors: ${pageErrors.join("; ")}`).toEqual([]);
      expect(failedRequests, `Unexpected failed requests: ${failedRequests.join("; ")}`).toEqual(
        [],
      );
    },
  };
}

export async function installFrozenClock(page: Page): Promise<void> {
  await page.clock.setFixedTime(new Date(FROZEN_NOW));
}

export async function assertCalmLayout(page: Page): Promise<void> {
  const result = await page.evaluate((pricePatternSource) => {
    const priceRegex = new RegExp(pricePatternSource);
    const overflow = document.documentElement.scrollWidth > window.innerWidth;

    const rects: Array<{
      label: string;
      left: number;
      right: number;
      top: number;
      bottom: number;
    }> = [];
    const elements = document.querySelectorAll('[data-testid="build-row"], [data-layout-check]');
    for (const el of elements) {
      const closedDetails = el.closest("details:not([open])");
      if (closedDetails && !el.closest("summary")) continue;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      rects.push({
        label: el.getAttribute("data-slot") ?? el.getAttribute("data-testid") ?? el.tagName,
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      });
    }

    const overlaps: string[] = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i];
        const b = rects[j];
        if (!a || !b) continue;
        // Strict intersection with > 1px tolerance to ignore shared 1px borders
        const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (xOverlap > 1 && yOverlap > 1) {
          overlaps.push(`${a.label} overlaps ${b.label}`);
        }
      }
    }

    const clipped: string[] = [];
    for (const el of document.querySelectorAll("[data-clip-check]")) {
      const htmlEl = el as HTMLElement;
      if (htmlEl.scrollWidth > htmlEl.clientWidth + 1) {
        clipped.push(htmlEl.textContent?.trim() ?? "clipped");
      }
    }

    const badPrices: string[] = [];
    for (const el of document.querySelectorAll("[data-price]")) {
      const text = (el.textContent ?? "").trim();
      if (!priceRegex.test(text)) {
        badPrices.push(`invalid format: "${text}"`);
      }
      const fvn = window.getComputedStyle(el).fontVariantNumeric;
      if (!fvn.includes("tabular-nums")) {
        badPrices.push(`missing tabular-nums on "${text}" (got "${fvn}")`);
      }
    }

    return {
      overflow,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      overlaps,
      clipped,
      badPrices,
    };
  }, INDIAN_PRICE_REGEX.source);

  expect(
    result.overflow,
    `Horizontal overflow: scrollWidth=${result.scrollWidth} > innerWidth=${result.innerWidth}`,
  ).toBe(false);
  expect(result.overlaps, `Element overlaps: ${result.overlaps.join("; ")}`).toEqual([]);
  expect(result.clipped, `Clipped elements: ${result.clipped.join("; ")}`).toEqual([]);
  expect(result.badPrices, `Price formatting violations: ${result.badPrices.join("; ")}`).toEqual(
    [],
  );
}

export async function assertAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    severe,
    `Accessibility violations:\n${severe.map((v) => `${v.id} (${v.impact}): ${v.help}`).join("\n")}`,
  ).toEqual([]);
}
