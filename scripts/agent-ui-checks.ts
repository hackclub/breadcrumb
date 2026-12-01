import { expect, type Page } from "@playwright/test";

export async function checkAgentDetails(page: Page) {
  let requests = 0;
  await page.route("https://openrouter.ai/api/v1/models", async (route) => {
    requests++;
    if (requests === 1) {
      await route.fulfill({ status: 503, json: {} });
      return;
    }
    await route.fulfill({
      json: {
        data: [
          {
            id: "anthropic/claude-sonnet-4.6",
            name: "Anthropic: Claude Sonnet 4.6",
            description: "A coding and reasoning model.",
            context_length: 1000000,
            architecture: { input_modalities: ["text", "image"], output_modalities: ["text"] },
            top_provider: { max_completion_tokens: 128000 },
            supported_parameters: ["tools", "reasoning", "structured_outputs"],
            pricing: {
              prompt: "0.000003",
              completion: "0.000015",
              input_cache_read: "0.0000003",
              overrides: [],
            },
          },
        ],
      },
    });
  });
  await page.getByRole("button", { name: "Claude Code details", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Claude Code", exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Claude Sonnet 4.6", exact: true }).click();
  await expect(dialog.getByText("Could not load model details.", { exact: false })).toBeVisible();
  await dialog.getByRole("button", { name: "Retry model details" }).click();
  await expect(dialog.getByText("1,000,000 tokens", { exact: true })).toBeVisible();
  await expect(dialog.getByText("128,000 tokens", { exact: true })).toBeVisible();
  await expect(dialog.getByText("Tool calling", { exact: true })).toBeVisible();
  await expect(dialog.getByText("$3.00", { exact: true })).toBeVisible();
  await expect(dialog.getByText("$0.30", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("Group by", { exact: true }).selectOption("model");
  await page.getByRole("button", { name: "GPT-5.4 details", exact: true }).click();
  await expect(
    dialog.getByText("This model is not listed on OpenRouter.", { exact: false }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Close details" }).click();
  await expect(dialog).toHaveCount(0);
  expect(requests).toBe(2);
  await expect(page.getByRole("button", { name: "GPT-5.4 details", exact: true })).toBeFocused();
  const costs = await page.locator(".agent-table tbody tr td:last-child").allTextContents();
  const priced = costs
    .filter((value) => value !== "Unpriced")
    .map((value) => Number(value.replace(/[^0-9.]/g, "")));
  expect(priced).toEqual([...priced].sort((a, b) => b - a));
  await expect(
    page.locator(".agent-row").filter({ hasText: "Codex" }).locator("img"),
  ).toHaveAttribute("src", "/app-icons/openai.png");
  const chart = page.getByRole("img", { name: /^Daily .* by coding agent/ });
  await expect(chart.locator("path")).toHaveCount(2);
  const dateCenters = await chart.locator(".usage-chart-date").evaluateAll((labels) =>
    labels.map((label) => {
      const bounds = label.getBoundingClientRect();
      return bounds.x + bounds.width / 2;
    }),
  );
  expect(dateCenters.length).toBeGreaterThanOrEqual(2);
  const gaps = dateCenters.slice(1).map((center, i) => center - dateCenters[i]);
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(1);
  const labelsAligned = await chart.evaluate((svg) => {
    const bounds = svg.getBoundingClientRect();
    const viewBox = (svg as SVGSVGElement).viewBox.baseVal;
    return [...svg.querySelectorAll<SVGTextElement>(".usage-chart-date")].every((label) => {
      const textBounds = label.getBoundingClientRect();
      const datePosition =
        bounds.x + (Number(label.getAttribute("x")) / viewBox.width) * bounds.width;
      return Math.abs(textBounds.x + textBounds.width / 2 - datePosition) < 1;
    });
  });
  expect(labelsAligned).toBe(true);
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("status").filter({ hasText: "Claude Code" })).toBeVisible();
  const tooltip = page.locator(".usage-chart-tooltip");
  await expect(tooltip).toHaveCSS("animation-name", "usage-tooltip-enter");
  await expect(tooltip).toHaveCSS("transition-duration", "0.12s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(tooltip).toHaveCSS("animation-name", "none");
  await expect(tooltip).toHaveCSS("transition-duration", "0s");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const plot = await chart.boundingBox();
  expect(plot).not.toBeNull();
  for (const fraction of [0.1, 0.9]) {
    await chart.hover({ position: { x: Math.max(55, plot!.width * fraction), y: 90 } });
    const tooltip = page.locator(".usage-chart-tooltip");
    await expect(tooltip).toBeVisible();
    const bounds = await tooltip.boundingBox();
    expect(bounds!.width).toBeLessThanOrEqual(201); // Allow subpixel rounding during motion.
    expect(bounds!.x).toBeGreaterThanOrEqual(plot!.x);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(plot!.x + plot!.width + 1);
  }
  await page.mouse.move(plot!.x + 2, plot!.y + 2);
  await expect(page.locator(".usage-chart-tooltip")).toHaveCount(0);
  await page.getByRole("button", { name: "Claude Code", exact: true }).click();
  await expect(chart.locator("path")).toHaveCount(1);
  await page.getByRole("button", { name: "Claude Code", exact: true }).click();
  expect(
    await page
      .locator(".agent-row")
      .first()
      .locator("img")
      .evaluate((node) => ({
        width: node.getBoundingClientRect().width,
        height: node.getBoundingClientRect().height,
      })),
  ).toEqual({ width: 22, height: 22 });
  expect(
    await page.locator(".agent-table").evaluate((node) => node.scrollHeight <= node.clientHeight),
  ).toBe(true);
  expect(
    await page
      .locator(".agent-row")
      .first()
      .locator("..")
      .evaluate((node) => node.scrollHeight <= node.clientHeight),
  ).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
}
