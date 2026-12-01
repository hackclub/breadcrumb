import { chromium, expect } from "@playwright/test";
import { createServer, type AddressInfo } from "node:net";
import { checkAgentDetails } from "./agent-ui-checks";
import { mkdir } from "node:fs/promises";
const socket = createServer();
await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = (socket.address() as AddressInfo).port;
await new Promise<void>((resolve) => socket.close(() => resolve()));
const origin = `http://127.0.0.1:${port}`;
const server = Bun.spawn(["bun", "run", "--cwd", "web", "start", "--port", String(port)], {
  env: {
    ...process.env,
    DATABASE_URL: "postgres://synthetic@127.0.0.1:1/unavailable",
    AUTH_DATABASE_URL: "postgres://synthetic@127.0.0.1:1/unavailable",
    ANALYTICS_BACKEND: "r2",
  },
  stdout: "ignore",
  stderr: "ignore",
});
const browser = await chromium.launch();
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(origin + "/icon.svg")).ok) break;
    } catch {}
    await Bun.sleep(100);
  }
  for (const width of [1280, 320]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
      timezoneId: "America/New_York",
    });
    await context.addCookies([
      {
        name: "better-auth.session_token",
        value: "synthetic-layout",
        domain: "127.0.0.1",
        path: "/",
        httpOnly: true,
      },
    ]);
    const page = await context.newPage();
    await page.addInitScript(() => {
      (window as any).__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as any)
          if (!e.hadRecentInput)
            (window as any).__shifts.push({
              value: e.value,
              sources: e.sources?.map((s: any) => ({
                node: s.node?.outerHTML?.slice(0, 180),
                from: s.previousRect,
                to: s.currentRect,
              })),
            });
      }).observe({ type: "layout-shift", buffered: true });
    });
    let fullRoster = false;
    await page.route("**/api/v1/agents/usage?*", async (route) => {
      await Bun.sleep(900);
      const url = new URL(route.request().url()),
        range = Number(url.searchParams.get("range")),
        // The browser runs in New York. Use midday there on each calendar day, so daylight
        // saving changes and the test machine's own time zone never merge or skip a day.
        [year, month, day] = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" })
          .format(new Date())
          .split("-")
          .map(Number),
        hours = Array.from({ length: range }, (_, d) =>
          (fullRoster
            ? ["claude", "codex", "grok", "opencode", "antigravity"]
            : ["claude", "codex"]
          ).map((provider, i) => ({
            provider,
            model: i ? "gpt-5.4" : "claude-sonnet-4-6",
            project: "Example",
            hour: new Date(Date.UTC(year, month - 1, day - d, 17)).toISOString(),
            input: 10000 * (1 + (d % 7)) * (i + 1),
            cacheRead: 20000,
            cacheWrite: 1000,
            cacheWrite1h: 0,
            output: 1000,
            reasoning: 0,
            events: 1,
            sessions: 1,
          })),
        ).flat();
      await route.fulfill({ json: { hours, timeZone: url.searchParams.get("timeZone") } });
    });
    await page.goto(origin + "/agents", { waitUntil: "domcontentloaded" });
    await expect(page.locator('.agent-usage[aria-busy="true"]')).toBeVisible();
    await expect(page.locator('.agent-usage[aria-busy="false"]')).toBeVisible();
    await expect(page.locator(".agent-row")).toHaveCount(2);
    await expect(
      page.locator(".usage-overview dt").filter({ hasText: "Active days" }),
    ).toBeVisible();
    await expect(page.locator(".usage-overview")).toContainText("7");
    await expect(page.locator(".usage-overview")).toContainText("2 models used");
    await expect(page.locator(".usage-leading-agent img")).toHaveCount(1);
    await expect(page.locator(".usage-chart-legend img")).toHaveCount(2);
    await expect(page.locator(".usage-legend-value")).toHaveCount(2);
    await page.getByRole("button", { name: "Tokens", exact: true }).click();
    await expect(page.locator(".usage-overview > div").first()).toContainText("Processed tokens");
    await expect(page.locator(".agent-table tbody tr").first()).toContainText("GPT-5.4");
    await expect(page.locator(".agent-table th[aria-sort=descending]")).toContainText("Tokens");
    await page.getByRole("button", { name: "Cost", exact: true }).click();
    await page.getByLabel("Range", { exact: true }).selectOption("90");
    await expect(page.locator('.agent-usage[aria-busy="false"]')).toBeVisible();
    await page.getByLabel("Group by").selectOption("day");
    await expect(page.locator(".agent-table tbody tr")).toHaveCount(90);
    await page.waitForTimeout(600);
    const shifts = await page.evaluate(() => (window as any).__shifts),
      cls = shifts.reduce((n: number, e: any) => n + e.value, 0);
    if (cls) console.log(JSON.stringify(shifts));
    expect(cls).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(
      false,
    );
    await checkAgentDetails(page);
    fullRoster = true;
    await page.getByLabel("Range", { exact: true }).selectOption("7");
    await expect(page.locator(".agent-row")).toHaveCount(5);
    await expect(page.locator(".usage-chart-date")).toHaveCount(width >= 760 ? 8 : 4);
    expect(
      await page
        .locator(".agent-row")
        .first()
        .locator("..")
        .evaluate((node) => node.scrollHeight <= node.clientHeight),
    ).toBe(true);
    await expect(
      page.getByRole("button", { name: "Antigravity details", exact: true }),
    ).toBeVisible();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: "GPT-5.4 details", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCSS("transform", "none");
    await page.getByRole("button", { name: "Close details" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByRole("button", { name: "GPT-5.4 details", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog")).toHaveAttribute("data-motion", "false");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("heading", { name: "Coding agents", exact: true }).click();
    await mkdir("test-results/agents", { recursive: true });
    await page.screenshot({ path: `test-results/agents/portal-${width}.png`, fullPage: true });
    console.log(
      `Portal coding agents ${width}px: CLS=0; delayed usage, range changes and private session starts checked.`,
    );
    for (const theme of ["lights-out", "light"]) {
      await page.evaluate((value) => {
        document.documentElement.dataset.theme = value;
      }, theme);
      const chart = page.getByRole("img", { name: /^Daily .* by coding agent/ });
      await chart.focus();
      await page.keyboard.press("ArrowLeft");
      await expect(page.locator(".usage-chart-tooltip")).toHaveCSS("opacity", "1");
      await page
        .locator(".usage-chart")
        .screenshot({ path: `test-results/agents/chart-${theme}-${width}.png` });
      await page.keyboard.press("Escape");
    }
    let releaseNavigation: (() => void) | undefined;
    await page.route(/\/download(?:\?|$)/, async (route) => {
      await new Promise<void>((resolve) => {
        releaseNavigation = resolve;
      });
      await route.continue();
    });
    await page.getByRole("link", { name: "Download Breadcrumb", exact: true }).click();
    await expect(page.locator("#nprogress .bar")).toBeVisible();
    await expect.poll(() => Boolean(releaseNavigation)).toBe(true);
    releaseNavigation!();
    await page.waitForURL(origin + "/download");
    await expect(page.locator("#nprogress")).toHaveCount(0);
    await page.getByRole("link", { name: "Download Breadcrumb", exact: true }).click();
    await expect(page.locator("#nprogress")).toHaveCount(0);
    await page.unroute(/\/download(?:\?|$)/);
    await page.goBack();
    await page.waitForURL(origin + "/agents");
    await expect(page.locator("#nprogress")).toHaveCount(0);
    console.log(
      `Navigation ${width}px: NProgress starts during a delayed route, finishes on arrival, ignores the current page, and clears after Back.`,
    );
    await context.close();
  }
} finally {
  await browser.close();
  server.kill();
}
