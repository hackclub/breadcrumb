"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LeaderboardPreferences } from "../lib/leaderboards";

async function data(response: Response) {
  const value = await response.json();
  if (!response.ok)
    throw Error(value.detail || value.error || "Could not save coding-agent sharing.");
  return value;
}
export function AgentSharing() {
  const router = useRouter();
  const [preferences, setPreferences] = useState<LeaderboardPreferences | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retryHistory, setRetryHistory] = useState(false);
  const [reload, setReload] = useState(0);
  const historyCursor = useRef("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/v1/leaderboard/preferences", { signal: request.signal, cache: "no-store" })
      .then(data)
      .then(setPreferences)
      .catch(() => {});
    return () => request.abort();
  }, [reload]);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    const refresh = () => setReload((value) => value + 1);
    window.addEventListener("leaderboard-sharing-changed", refresh);
    return () => window.removeEventListener("leaderboard-sharing-changed", refresh);
  }, []);
  async function publishHistory(signal: AbortSignal) {
    setRetryHistory(true);
    setMessage("Adding your synced coding-agent history…");
    do {
      const page = await data(
        await fetch("/api/v1/leaderboard/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "agents", cursor: historyCursor.current }),
          signal,
        }),
      );
      historyCursor.current = page.done ? "" : page.nextCursor;
    } while (historyCursor.current);
    setRetryHistory(false);
  }
  async function retry() {
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    try {
      await publishHistory(request.signal);
      setMessage("Saved.");
      router.refresh();
      window.dispatchEvent(new Event("agent-sharing-changed"));
    } catch {
      if (!request.signal.aborted)
        setMessage("Your sharing settings are saved, but history could not be added.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  async function save(
    key: "shareAgentSpend" | "shareAgentModels" | "shareAgentHarnesses",
    checked: boolean,
  ) {
    if (busy) return;
    const request = new AbortController();
    controller.current = request;
    const before = preferences;
    let saved = false;
    if (before) setPreferences({ ...before, [key]: checked });
    setBusy(true);
    setMessage("Saving…");
    try {
      const next: LeaderboardPreferences = await data(
        await fetch("/api/v1/leaderboard/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ [key]: checked }),
          signal: request.signal,
        }),
      );
      saved = true;
      setPreferences(next);
      // Existing indexed aggregates already contain all model/harness counts.
      const hadSharing =
        preferences &&
        (preferences.shareAgentSpend ||
          preferences.shareAgentModels ||
          preferences.shareAgentHarnesses);
      if (checked && (!hadSharing || retryHistory)) await publishHistory(request.signal);
      if (!next.shareAgentSpend && !next.shareAgentModels && !next.shareAgentHarnesses) {
        setRetryHistory(false);
        historyCursor.current = "";
      }
      setMessage("Saved.");
      router.refresh();
      window.dispatchEvent(new Event("agent-sharing-changed"));
    } catch (error) {
      if (!saved) setPreferences(before);
      if (!request.signal.aborted)
        setMessage(error instanceof Error ? error.message : "Could not save. Please try again.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }
  if (!preferences) return null;
  return (
    <details className="my-5 border-b border-line pb-4 text-[13px]">
      <summary className="w-fit cursor-pointer font-medium">Coding-agent sharing</summary>
      <p className="max-w-[560px] text-[12px] leading-relaxed text-muted">
        Choose what appears on your public profile. Sharing totals also adds you to the coding-agent
        leaderboard. API estimates use standard rates, so they may differ from your bill.
      </p>
      {!preferences.profileReady ? (
        <p className="text-[12px] text-muted">
          Make your profile public to share coding-agent usage.
        </p>
      ) : !preferences.enabled ? (
        <p className="text-[12px] text-muted">
          Turn on “Show me on the leaderboard” on the{" "}
          <a className="underline" href="/leaderboard">
            leaderboard
          </a>{" "}
          to share usage.
        </p>
      ) : null}
      <fieldset
        disabled={busy || !preferences.enabled || !preferences.profileReady}
        className="m-0 grid gap-3 border-0 p-0 disabled:opacity-60"
        aria-busy={busy}
      >
        <legend className="sr-only">Public coding-agent data</legend>
        {(
          [
            ["shareAgentSpend", "Totals", "Estimated API spend and processed tokens"],
            ["shareAgentModels", "Models", "The models you use"],
            ["shareAgentHarnesses", "Harnesses", "Coding agents such as Claude Code and Codex"],
          ] as const
        ).map(([key, label, hint]) => (
          <label key={key} className="m-0 flex w-fit cursor-pointer items-start gap-2.5">
            <input
              className="mt-1 size-[14px] appearance-auto accent-accent"
              type="checkbox"
              checked={preferences[key]}
              onChange={(event) => void save(key, event.currentTarget.checked)}
            />
            <span>
              {label}
              <span className="block text-[11px] text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="mb-0 min-h-4 text-[11px] text-muted" role="status">
        {message ||
          "Projects, prompts and chats stay private. All coding-agent sharing starts off."}
      </p>
      {retryHistory && !busy && (
        <button type="button" className="quiet mt-2 text-[12px]" onClick={() => void retry()}>
          Retry history sync
        </button>
      )}
    </details>
  );
}
