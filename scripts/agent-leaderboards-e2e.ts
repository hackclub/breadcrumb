// Public SSR, real sharing changes and responsive ranking against disposable fixtures.
import { chromium, expect } from "@playwright/test";
import { createServer, type AddressInfo } from "node:net";
import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { profileUIFixture } from "../web/scripts/support/profile-ui-fixture";
import type { Profile } from "../web/lib/profiles";
import type { AgentSnapshot } from "../web/lib/agents";
const connection = process.env.PROFILE_TEST_DATABASE_URL;
if (!connection) throw Error("PROFILE_TEST_DATABASE_URL is required");
const socket = createServer();
await new Promise<void>((resolve) => socket.listen(0, "127.0.0.1", resolve));
const port = (socket.address() as AddressInfo).port;
await new Promise<void>((resolve) => socket.close(() => resolve()));
const base = `http://127.0.0.1:${port}`,
  secret = randomUUID() + randomUUID();
const fixture = await profileUIFixture(connection, base, secret);
const tag = randomUUID().replaceAll("-", "").slice(0, 8);
const owner = `profile_ui_agents_${tag}`,
  name = `agents_${tag}`;
const profile: Profile = {
  username: name,
  displayName: "Ada",
  bio: "Building things with coding agents.",
  visibility: "public",
  shareApps: false,
  apps: [],
  avatarMode: "none",
  avatarURL: null,
  githubUrl: "",
  websiteUrl: "",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};
const snapshot = (input: number): AgentSnapshot => ({
  source: "a".repeat(32),
  hour: new Date(Math.floor(Date.now() / 3600000) * 3600000).toISOString(),
  revision: 1,
  rows: [
    {
      provider: "codex",
      model: "claude-haiku-4-5",
      project: "private-project",
      input,
      cacheRead: 0,
      cacheWrite: 0,
      cacheWrite1h: 0,
      output: 0,
      reasoning: 0,
      events: 1,
      sessions: 1,
    },
    {
      provider: "opencode",
      model: "unlisted-test-model",
      project: "private-project",
      input: 20000000,
      cacheRead: 0,
      cacheWrite: 0,
      cacheWrite1h: 0,
      output: 0,
      reasoning: 0,
      events: 1,
      sessions: 1,
    },
    ...[
      "deepseek-v4-flash-0731",
      "deepseek-v4-pro-0813",
      "deepseek-v4.1-flash-free",
      "hy4-preview",
      "mercury-2.5-preview",
      "qwen3p8-max",
    ].map((model) => ({
      provider: "opencode",
      model,
      project: "private-project",
      input: 1,
      cacheRead: 0,
      cacheWrite: 0,
      cacheWrite1h: 0,
      output: 0,
      reasoning: 0,
      events: 1,
      sessions: 1,
    })),
  ],
});
await fixture.save(owner, profile);
await fixture.shareAgents(owner, [snapshot(12500000)]);
await fixture.save(owner + "_2", { ...profile, username: name + "_2", displayName: "Grace" });
await fixture.shareAgents(owner + "_2", [snapshot(3000000)], { shareAgentSpend: true });
const server = Bun.spawn(["bun", "run", "--cwd", "web", "start", "--port", String(port)], {
  stdout: "ignore",
  stderr: "inherit",
  env: {
    ...process.env,
    DATABASE_URL: connection,
    AUTH_DATABASE_URL: connection,
    BETTER_AUTH_SECRET: secret,
    PUBLIC_URL: base,
    ALLOWED_EMAILS: "",
    R2_BUCKET: "fixture",
    R2_ENDPOINT: "http://127.0.0.1:9",
    R2_ACCESS_KEY_ID: "fixture",
    R2_SECRET_ACCESS_KEY: "fixture",
    LOOPS_API_KEY: "",
  },
});
const browser = await chromium.launch();
try {
  await mkdir("test-results/agent-leaderboards", { recursive: true });
  for (let i = 0; i < 150; i++) {
    try {
      if ((await fetch(base + "/icon.svg")).ok) break;
    } catch {}
    if (i === 149) throw Error("Server failed to start");
    await Bun.sleep(100);
  }
  for (const width of [1280, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } }),
      page = await context.newPage();
    let catalogRequests = 0;
    await context.route("https://openrouter.ai/api/v1/models", async (route) => {
      catalogRequests++;
      if (catalogRequests === 1) {
        await route.fulfill({ status: 503, body: "Unavailable" });
        return;
      }
      await route.fulfill({
        json: {
          data: [
            {
              id: "anthropic/claude-haiku-4.5",
              name: "Claude Haiku 4.5",
              description: "A compact model for everyday coding tasks.",
              context_length: 200000,
              top_provider: { max_completion_tokens: 64000 },
              architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
              pricing: { prompt: "0.000001", completion: "0.000005", input_cache_read: "0" },
              supported_parameters: ["tools", "reasoning"],
            },
          ],
        },
      });
    });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base + "/leaderboard");
    await page.getByRole("button", { name: "Coding agents", exact: true }).click();
    const list = page.getByRole("list", { name: "People ranked by estimated API spend" });
    await expect(list.getByRole("link").first()).toContainText("Ada");
    await expect(list).toContainText("$12.50");
    await expect(list.getByRole("link").nth(1)).toContainText("Grace");
    for (const range of ["Last 30 days", "All time", "Last 7 days"]) {
      await page.getByRole("button", { name: range, exact: true }).click();
      await expect(list).toContainText("$12.50");
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: `test-results/agent-leaderboards/leaderboard-${width}.png`,
      fullPage: true,
    });
    await page.goto(base + "/@" + name);
    const stats = page.getByRole("region", { name: "Coding agents", exact: true });
    await expect(stats).toContainText("$12.50");
    await expect(stats).toContainText("Claude Haiku 4.5");
    await expect(stats).toContainText("Codex");
    await expect(stats.locator('img[src="/app-icons/openai.png"]')).toBeVisible();
    await expect(stats).toContainText("DeepSeek V4 Flash 0731");
    await expect(stats).toContainText("Qwen 3.8 Max");
    await expect(stats.locator('img[src="/app-icons/deepseek.png"]')).toHaveCount(3);
    const columns = stats.locator(".profile-agent-breakdowns > div");
    const harnessBounds = await columns.nth(0).boundingBox();
    const modelBounds = await columns.nth(1).boundingBox();
    if (width >= 760) {
      expect(modelBounds!.x).toBeGreaterThan(harnessBounds!.x + harnessBounds!.width);
      expect(Math.abs(modelBounds!.y - harnessBounds!.y)).toBeLessThan(1);
    } else {
      expect(modelBounds!.y).toBeGreaterThan(harnessBounds!.y + harnessBounds!.height);
    }
    const metric = stats.getByRole("group", { name: "Coding-agent usage metric" });
    await metric.getByRole("button", { name: "Tokens", exact: true }).click();
    await expect(metric.getByRole("button", { name: "Tokens", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(columns.nth(0).getByRole("listitem").first()).toContainText("OpenCode");
    await expect(columns.nth(0).getByRole("listitem").first()).toContainText("20,000,006");
    await expect(columns.nth(1).getByRole("listitem").first()).toContainText("unlisted-test-model");
    await expect(columns.nth(1).getByRole("listitem").first()).toContainText("20,000,000");
    await expect(
      columns.nth(1).getByRole("listitem").filter({ hasText: "Claude Haiku 4.5" }),
    ).toContainText("12,500,000");
    await metric.getByRole("button", { name: "API estimate", exact: true }).click();
    await expect(columns.nth(0).getByRole("listitem").first()).toContainText("Codex");
    const model = stats.getByRole("button", { name: "Claude Haiku 4.5", exact: true });
    if (width >= 760) await model.hover();
    else await model.click();
    const details = stats.getByRole("region", {
      name: "Claude Haiku 4.5 model details",
      exact: true,
    });
    await expect(details).toContainText("Could not load model details from OpenRouter.");
    await details.getByRole("button", { name: "Retry model details" }).click();
    await expect(details).toContainText("A compact model for everyday coding tasks.");
    await expect(details).toContainText("200,000 tokens");
    await expect(details).toContainText("64,000 tokens");
    await expect(details).toContainText("Tool calling, Reasoning");
    await expect(details).toContainText("$5.00");
    await expect(details.getByRole("link", { name: "View on OpenRouter" })).toHaveAttribute(
      "href",
      "https://openrouter.ai/anthropic/claude-haiku-4.5",
    );
    const bounds = await details.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: `test-results/agent-leaderboards/model-details-${width}.png`,
      fullPage: false,
    });
    await page.keyboard.press("Escape");
    await expect(details).toHaveCount(0);
    await stats.getByRole("button", { name: "unlisted-test-model", exact: true }).focus();
    await expect(
      stats.getByRole("region", { name: "unlisted-test-model model details", exact: true }),
    ).toContainText("This model is not listed on OpenRouter.");
    expect(catalogRequests).toBe(2);
    await page.keyboard.press("Escape");
    await expect(page.locator("body")).not.toContainText("private-project");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: `test-results/agent-leaderboards/profile-${width}.png`,
      fullPage: true,
    });
    expect(errors).toEqual([]);
    await context.close();
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 1100 } });
  await context.addCookies(await fixture.cookies(owner));
  const page = await context.newPage();
  await page.goto(base + "/@" + name);
  await page.getByRole("button", { name: "Edit profile", exact: true }).click();
  await page.getByText("Coding-agent sharing", { exact: true }).click();
  const models = page.getByRole("checkbox", { name: "Models The models you use", exact: true });
  await expect(models).toBeChecked();
  await models.uncheck();
  await expect(models).toBeEnabled();
  const publicContext = await browser.newContext(),
    publicPage = await publicContext.newPage();
  await publicPage.goto(base + "/@" + name);
  await expect(
    publicPage.getByRole("region", { name: "Coding agents", exact: true }),
  ).toContainText("$12.50");
  await expect(publicPage.getByRole("heading", { name: "Models", exact: true })).toHaveCount(0);
  const totals = page.getByRole("checkbox", {
    name: "Totals Estimated API spend and processed tokens",
    exact: true,
  });
  await totals.uncheck();
  await expect(totals).toBeEnabled();
  await publicPage.reload();
  await expect(
    publicPage.getByRole("region", { name: "Coding agents", exact: true }),
  ).toContainText("Codex");
  await expect(
    publicPage.getByRole("region", { name: "Coding agents", exact: true }),
  ).not.toContainText("$");
  await expect(publicPage.getByRole("group", { name: "Coding-agent usage metric" })).toHaveCount(0);
  await expect(
    publicPage.getByRole("region", { name: "Coding agents", exact: true }),
  ).not.toContainText("20,000,006");
  const response = await fetch(base + "/api/v1/leaderboard?kind=agents");
  expect(
    (await response.json()).entries.some((entry: { username: string }) => entry.username === name),
  ).toBe(false);
  const harnesses = page.getByRole("checkbox", {
    name: "Harnesses Coding agents such as Claude Code and Codex",
    exact: true,
  });
  await harnesses.uncheck();
  await expect(harnesses).toBeEnabled();
  await publicPage.reload();
  await expect(publicPage.getByRole("region", { name: "Coding agents", exact: true })).toHaveCount(
    0,
  );
  await publicContext.close();
  await context.close();
  console.log(
    "Coding-agent UI passed at desktop/mobile widths: spend rankings, ranges, public profile, pretty names, ChatGPT mark and immediate per-field privacy withdrawal.",
  );
} finally {
  await browser.close();
  server.kill();
  await server.exited;
  await fixture.close();
}
