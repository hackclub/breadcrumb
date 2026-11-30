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
    [/^mercury-/, "Mercury "],
    [/^hy(?=\d)/, "Hunyuan "],
  ];
  const family = families.find(([pattern]) => pattern.test(name));
  if (!family) return name;
  const [, prefix] = family;
  const snapshot = name.match(/-(\d{4})(\d{2})(\d{2})$/);
  const suffix = name
    .replace(family[0], "")
    .replace(/-\d{8}$/, "")
    .replace(/(\d+)p(\d+)(?=-|$)/g, "$1.$2")
    .replace(/(\d+)-(\d+)(?=-|$)/g, (_, major, minor) =>
      minor.length <= 2 ? `${major}.${minor}` : `${major}-${minor}`,
    )
    .replace(/[:-]free$/, " (Free)")
    .replace(/-/g, " ")
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  return prefix + suffix + (snapshot ? ` (${snapshot[1]}-${snapshot[2]}-${snapshot[3]})` : "");
}
