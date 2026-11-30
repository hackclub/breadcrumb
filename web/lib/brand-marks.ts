const monochrome = new Set(["codex", "openai", "grok", "github-desktop", "opencode", "tailscale"]);
export function isMonochromeMark(path: string) {
  return monochrome.has(
    path
      .split("/")
      .at(-1)
      ?.replace(/\.png$/, "") ?? "",
  );
}
