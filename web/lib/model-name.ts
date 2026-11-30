/** Presentation only: pricing, lookups and grouping always retain the original model ID. */
export function modelName(id: string) {
  const name = id.split("/").at(-1) ?? id;
  const families: [RegExp, string][] = [
    [/^claude-/, "Claude "],
    [/^gpt-/, "GPT-"],
    [/^gemini-/, "Gemini "],
    [/^deepseek-/, "DeepSeek "],
    [/^glm-/, "GLM-"],
    [/^grok-/, "Grok "],
    [/^qwen-?/, "Qwen "],
  ];
  const family = families.find(([pattern]) => pattern.test(name));
  if (!family) return name;
  const [, prefix] = family;
  const snapshot = name.match(/-(\d{4})(\d{2})(\d{2})$/);
  const suffix = name
    .replace(family[0], "")
    .replace(/-\d{8}$/, "")
    .replace(/(\d+)-(\d+)/g, "$1.$2")
    .replace(/[:-]free$/, " (Free)")
    .replace(/-/g, " ")
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  return prefix + suffix + (snapshot ? ` (${snapshot[1]}-${snapshot[2]}-${snapshot[3]})` : "");
}
