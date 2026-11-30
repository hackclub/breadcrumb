import { test } from "node:test";
import assert from "node:assert/strict";
import { modelName } from "../lib/model-name";

test("model names are readable while retaining versions and variants", () => {
  for (const [id, expected] of [
    ["claude-haiku-5-5", "Claude Haiku 5.5"],
    ["anthropic/claude-opus-5-5", "Claude Opus 5.5"],
    ["gpt-6.1-sol", "GPT-6.1 Sol"],
    ["gemini-4-neon", "Gemini 4 Neon"],
    ["glm-5.3-flash", "GLM-5.3 Flash"],
    ["deepseek-v4.1-flash-free", "DeepSeek V4.1 Flash (Free)"],
    ["grok-4.7-build-fast", "Grok 4.7 Build Fast"],
    ["claude-haiku-5-5-20261127", "Claude Haiku 5.5 (2026-11-27)"],
    ["custom-model", "custom-model"],
  ])
    assert.equal(modelName(id), expected);
});
