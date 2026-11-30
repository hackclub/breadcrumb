import { test } from "node:test";
import assert from "node:assert/strict";
import { findModel, perMillion } from "../lib/model-details";

const models = [
  { id: "anthropic/claude-sonnet-4.6", name: "Sonnet" },
  { id: "openai/gpt-5.4", name: "GPT" },
  { id: "openai/gpt-5.4:free", name: "Free GPT" },
];
test("model details match first-party names and dated snapshots without mixing variants", () => {
  assert.equal(findModel(models, "claude-sonnet-4-6")?.name, "Sonnet");
  assert.equal(findModel(models, "claude-sonnet-4-6-20260217")?.name, "Sonnet");
  assert.equal(findModel(models, "openai/gpt-5.4")?.name, "GPT");
  assert.equal(findModel(models, "openai/gpt-5.4:free")?.name, "Free GPT");
  assert.equal(findModel(models, "gpt-5.4-fast"), null);
  assert.equal(findModel(models, "gpt-5.4-free"), null);
  assert.equal(findModel(models, "other/gpt-5.4"), null);
  assert.equal(findModel([...models, { id: "other/gpt-5.4", name: "Other" }], "gpt-5.4"), null);
});
test("OpenRouter per-token rates convert to per-million rates without treating missing prices as free", () => {
  assert.equal(perMillion("0.000003"), 3);
  assert.equal(perMillion("0"), 0);
  for (const value of [undefined, "", " ", "unknown", "Infinity", "-1"])
    assert.equal(perMillion(value), null);
});
