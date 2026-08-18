import "server-only";

import { serverEnv } from "@/lib/env";
import { createLogger, errorToPlain } from "@/lib/logger";

const log = createLogger("playwright");

export interface PlaywrightResult {
  url: string;
  html?: string;
  text?: string;
  error?: string;
}

export interface PlaywrightFetchOptions {
  /** CSS selector to wait for before capturing. */
  waitForSelector?: string;
  waitMs?: number;
  /** Selectors to click in order — used for variant/option pickers. */
  clickSequence?: string[];
  timeoutMs?: number;
  /** Scroll to the bottom repeatedly to trigger lazy loading. */
  autoScroll?: boolean;
}

/**
 * Level 6 fallback, used only when Firecrawl cannot retrieve public content that
 * a normal visitor can see — typically because the product only renders after a
 * client-side navigation or an option has to be selected.
 *
 * This deliberately does nothing to circumvent access controls: no CAPTCHA
 * solving, no auth bypass, no rotating identities. A page that a logged-out
 * visitor cannot reach is reported as unsupported instead.
 */
export async function fetchWithPlaywright(
  url: string,
  options: PlaywrightFetchOptions = {},
): Promise<PlaywrightResult> {
  if (!serverEnv.playwrightEnabled) {
    return { url, error: "Playwright fallback is disabled (PLAYWRIGHT_FALLBACK_ENABLED)" };
  }

  let browser: Awaited<ReturnType<typeof launch>> | undefined;
  try {
    browser = await launch();
    const context = await browser.newContext({
      locale: "he-IL",
      timezoneId: "Asia/Jerusalem",
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(options.timeoutMs ?? 45_000);

    await page.goto(url, { waitUntil: "domcontentloaded" });

    if (options.waitForSelector) {
      await page.waitForSelector(options.waitForSelector, { timeout: options.timeoutMs ?? 45_000 });
    }
    if (options.autoScroll) {
      await autoScroll(page);
    }
    for (const selector of options.clickSequence ?? []) {
      const target = page.locator(selector).first();
      if (await target.count()) {
        await target.click({ timeout: 10_000 }).catch(() => undefined);
        await page.waitForTimeout(1500);
      }
    }
    if (options.waitMs) await page.waitForTimeout(options.waitMs);

    const html = await page.content();
    const text = await page.evaluate(() => document.body?.innerText ?? "");

    await context.close();
    return { url, html, text };
  } catch (error) {
    log.warn("playwright fallback failed", { url, ...errorToPlain(error) });
    return { url, error: errorToPlain(error).message };
  } finally {
    await browser?.close().catch(() => undefined);
  }
}

async function launch() {
  // Imported lazily so that a deployment without Playwright installed still
  // builds and runs — the fallback simply stays unavailable.
  const { chromium } = await import("playwright");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  return chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });
}

type PageLike = {
  evaluate: <T>(fn: () => T | Promise<T>) => Promise<T>;
  waitForTimeout: (ms: number) => Promise<void>;
};

async function autoScroll(page: PageLike): Promise<void> {
  for (let i = 0; i < 8; i++) {
    const atBottom = await page.evaluate(() => {
      window.scrollBy(0, window.innerHeight);
      return window.scrollY + window.innerHeight >= document.body.scrollHeight - 50;
    });
    await page.waitForTimeout(700);
    if (atBottom) break;
  }
}
