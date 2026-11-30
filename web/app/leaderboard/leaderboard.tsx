"use client";
import { useEffect, useRef, useState } from "react";
import { AppIcon } from "../app-icon";
import { appSeed, type AppEntry } from "../../lib/apps";
import { AgentSharing } from "../agent-sharing";
import { duration } from "../../lib/insights";

type Entry = {
  rank: number;
  username: string;
  displayName: string;
  avatarURL?: string;
  seconds: number;
  cost?: number;
  apps?: { name: string; id?: string; seconds: number }[];
};
type Page = { entries: Entry[]; nextCursor: string; updatedAt?: string };
type Preferences = { enabled: boolean; shareApps: boolean; profileReady?: boolean };
const ranges = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "all", label: "All time" },
];
const pageSize = 10;
async function responseData(response: Response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Error(body.detail || body.error || "Could not load this right now. Please try again.");
  return body;
}
// Below 620px rows grow and the apps drop under the name; see the `narrow` variant in tailwind.css.
const pulse = "bg-raised animate-skeleton motion-reduce:animate-none";
const avatar =
  "relative flex-[0_0_36px] overflow-hidden rounded-[50%] border border-line bg-raised text-[12px] text-muted narrow:basis-[30px]";
const row =
  "grid grid-cols-[26px_minmax(0,1.2fr)_minmax(0,1fr)_90px] items-center gap-3.5 narrow:grid-cols-[20px_minmax(0,1fr)_70px] narrow:gap-2";
const sharingText = "m-0 text-secondary";
const link = "text-ink underline underline-offset-[3px]";
const quiet = "bg-transparent text-muted hover:bg-surface hover:text-ink";
const pageButton = `${quiet} px-2 py-[7px] text-[11px]`;
const person = "flex min-w-0 items-center gap-[11px] narrow:gap-2";
const names = "grid min-w-0 gap-[3px]";
const privateApps = "text-[11px] text-subtle";
// The child selectors outrank the icon's own size and margin classes.
const appChip =
  "inline-flex min-w-0 items-center gap-[5px] text-[11px] text-muted narrow:text-[10px] [&>:first-child]:m-0 [&>:first-child]:size-5 [&>:first-child]:flex-[0_0_20px] narrow:[&>:first-child]:size-4 narrow:[&>:first-child]:basis-4";
/** A loading bar; `width` keeps each one the size of the text it stands in for. */
function Placeholder({ width = "w-20" }: { width?: string }) {
  return (
    <span
      className={`inline-block h-2.5 max-w-full rounded-[3px] ${pulse} ${width}`}
      aria-hidden="true"
    />
  );
}
function Avatar({ entry }: { entry: Entry }) {
  const [failed, setFailed] = useState("");
  const source = entry.avatarURL;
  const safe = source && /^\/api\/profiles?(?:\/[a-z0-9_]+)?\/avatar(?:\?|$)/.test(source);
  return (
    <span
      className={`${avatar} inline-grid size-9 place-items-center narrow:size-[30px]`}
      aria-hidden="true"
    >
      {entry.displayName?.slice(0, 1).toUpperCase() || entry.username.slice(0, 1).toUpperCase()}
      {safe && source !== failed && (
        <img
          className="absolute inset-0 size-full object-cover"
          src={source}
          alt=""
          width="36"
          height="36"
          onError={() => setFailed(source)}
        />
      )}
    </span>
  );
}

export function Leaderboard() {
  const [kind, setKind] = useState("time");
  const [range, setRange] = useState("7");
  const [cursors, setCursors] = useState([""]);
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [catalog, setCatalog] = useState<AppEntry[]>(appSeed);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [preferenceState, setPreferenceState] = useState<
    "loading" | "ready" | "signed-out" | "error"
  >("loading");
  const [saving, setSaving] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const refreshController = useRef<AbortController | null>(null);
  const refreshCursor = useRef("");
  const [notice, setNotice] = useState("");
  const previous = useRef({ kind, range, cursor: "" });
  const cursor = cursors.at(-1) || "";

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/apps", { signal: controller.signal })
      .then(responseData)
      .then((value) => {
        if (Array.isArray(value.apps)) setCatalog(value.apps);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/leaderboard/preferences", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) {
          setPreferenceState("signed-out");
          return;
        }
        const value = await responseData(response);
        setPreferences(value);
        setPreferenceState("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreferenceState("error");
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const changed =
      previous.current.kind !== kind ||
      previous.current.range !== range ||
      previous.current.cursor !== cursor;
    previous.current = { kind, range, cursor };
    if (changed) {
      setLoading(true);
      setPage(null);
    }
    const query = new URLSearchParams({ kind, range, limit: String(pageSize) });
    if (cursor) query.set("cursor", cursor);
    fetch(`/api/v1/leaderboard?${query}`, { cache: "no-store", signal: controller.signal })
      .then(responseData)
      .then((value: Page) => {
        if (!controller.signal.aborted) {
          setPage(value);
          setError("");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load the leaderboard. Please try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [kind, range, cursor, refresh]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setRefresh((value) => value + 1);
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const refresh = () => setRefresh((value) => value + 1);
    window.addEventListener("agent-sharing-changed", refresh);
    return () => window.removeEventListener("agent-sharing-changed", refresh);
  }, []);
  useEffect(() => () => refreshController.current?.abort(), []);
  /** Rebuilds shared time from the start; "Try again" resumes where a failed run stopped. */
  async function refreshSharedTime(resume = false) {
    refreshController.current?.abort();
    if (!resume) refreshCursor.current = "";
    const controller = new AbortController();
    refreshController.current = controller;
    setIndexing(true);
    setRefreshFailed(false);
    setNotice("Adding your past time…");
    try {
      for (let count = 0; count < 500; count++) {
        const value = await responseData(
          await fetch("/api/v1/leaderboard/refresh", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ cursor: refreshCursor.current }),
            signal: controller.signal,
          }),
        );
        if (controller.signal.aborted) return;
        const next = value.nextCursor || "";
        if (value.done || !next || next === refreshCursor.current) {
          refreshCursor.current = "";
          setNotice("Up to date.");
          setRefresh((value) => value + 1);
          return;
        }
        refreshCursor.current = next;
      }
      throw Error("Too many pages");
    } catch {
      if (!controller.signal.aborted) {
        setRefreshFailed(true);
        setNotice("Could not add your past time.");
      }
    } finally {
      if (refreshController.current === controller) setIndexing(false);
    }
  }
  async function save(next: Preferences) {
    if (saving) return;
    const before = preferences;
    setPreferences(next);
    setSaving(true);
    setNotice("Saving…");
    if (!next.enabled) {
      refreshController.current?.abort();
      setIndexing(false);
      setRefreshFailed(false);
    }
    try {
      const value = await responseData(
        await fetch("/api/v1/leaderboard/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: next.enabled, shareApps: next.shareApps }),
        }),
      );
      setPreferences(value);
      window.dispatchEvent(new Event("leaderboard-sharing-changed"));
      setNotice(value.enabled ? "Saved." : "You're hidden from the leaderboard.");
      setRefresh((value) => value + 1);
      if (value.enabled && (!preferences?.enabled || (value.shareApps && !preferences?.shareApps)))
        void refreshSharedTime();
    } catch (caught) {
      setPreferences(before);
      // Show the server's reason when it gave one, such as a missing public profile.
      const reason = caught instanceof Error ? caught.message : "";
      setNotice(
        reason && !reason.startsWith("Could not load")
          ? reason
          : "Could not save. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  const tableRow =
    kind === "agents"
      ? "grid grid-cols-[26px_minmax(0,1fr)_120px] items-center gap-3.5 narrow:grid-cols-[20px_minmax(0,1fr)_80px] narrow:gap-2"
      : row;
  return (
    <div className="pt-16 pb-12 narrow:pt-9">
      <div className="mb-8">
        <h1 className="mt-0 mb-3 text-[48px] leading-[1.04] font-semibold tracking-[-0.03em] narrow:text-[28px]">
          Keep good company.
        </h1>
        <p className="m-0 max-w-[480px] text-[16px] text-secondary">
          Explore the community’s shared activity and coding-agent usage.
        </p>
      </div>
      <section
        className="flex min-h-[60px] flex-wrap items-center gap-x-6 gap-y-2.5 border-y border-line py-3 text-[13px] narrow:min-h-[96px]"
        aria-label="Your leaderboard sharing"
        aria-busy={preferenceState === "loading" || saving}
      >
        {preferenceState === "loading" ? (
          <div
            className="flex min-w-0 flex-wrap gap-x-6 gap-y-2.5"
            aria-label="Loading sharing preferences"
          >
            <Placeholder width="w-[170px]" />
            <Placeholder width="w-[170px]" />
          </div>
        ) : preferenceState === "signed-out" ? (
          <p className={sharingText}>
            <a className={link} href="/">
              Sign in
            </a>{" "}
            to join the leaderboard.
          </p>
        ) : preferenceState === "error" ? (
          <p className={sharingText}>Sharing settings are unavailable right now.</p>
        ) : preferences?.profileReady === false ? (
          <p className={sharingText}>
            <a className={link} href="/profile">
              Make a public profile
            </a>{" "}
            to join the leaderboard.
          </p>
        ) : (
          preferences && (
            <>
              <label className="m-0 flex cursor-pointer items-center gap-[9px]">
                <input
                  className="peer m-0 size-[14px] flex-[0_0_14px] appearance-auto p-0 accent-accent"
                  type="checkbox"
                  checked={preferences.enabled}
                  disabled={saving}
                  onChange={(event) =>
                    void save({ ...preferences, enabled: event.currentTarget.checked })
                  }
                />
                <span className="peer-disabled:text-subtle">Show me on the leaderboard</span>
              </label>
              <label className="m-0 flex cursor-pointer items-center gap-[9px]">
                <input
                  className="peer m-0 size-[14px] flex-[0_0_14px] appearance-auto p-0 accent-accent"
                  type="checkbox"
                  checked={preferences.shareApps}
                  disabled={saving || !preferences.enabled}
                  onChange={(event) =>
                    void save({ ...preferences, shareApps: event.currentTarget.checked })
                  }
                />
                <span className="peer-disabled:text-subtle">Include my top apps</span>
              </label>
            </>
          )
        )}
        <p className="m-0 ml-auto text-[12px] text-muted narrow:ml-0" role="status">
          {notice}
          {refreshFailed && !indexing && (
            <button
              className={`${quiet} m-0 ml-2 px-2 py-0.5 text-[12px]`}
              onClick={() => void refreshSharedTime(true)}
            >
              Try again
            </button>
          )}
        </p>
      </section>
      <AgentSharing />
      <div className="mt-7 flex gap-5 border-b border-line" aria-label="Leaderboard category">
        {[
          { value: "time", label: "Activity" },
          { value: "agents", label: "Coding agents" },
        ].map((tab) => (
          <button
            key={tab.value}
            className="rounded-none border-b-2 border-transparent bg-transparent px-0 py-3 text-[14px] text-muted aria-pressed:border-ink aria-pressed:text-ink"
            aria-pressed={kind === tab.value}
            onClick={() => {
              if (kind === tab.value) return;
              setKind(tab.value);
              setCursors([""]);
              setLoading(true);
              setPage(null);
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <section className="relative pt-8" aria-label="Community leaderboard" aria-busy={loading}>
        <div className="mb-3.5 flex items-center justify-between gap-4 narrow:flex-col narrow:items-start narrow:gap-3">
          <h2 className="m-0 text-[18px] font-semibold">
            {kind === "agents" ? "Estimated API spend" : "Time together"}
          </h2>
          <div
            className="flex gap-0.5 rounded-[6px] bg-surface p-[3px] narrow:w-full"
            aria-label="Leaderboard time range"
          >
            {ranges.map((item) => (
              <button
                className="rounded-[4px] bg-transparent px-2.5 py-[7px] text-[11px] whitespace-nowrap text-muted hover:text-ink aria-pressed:bg-[var(--selected)] aria-pressed:text-ink narrow:flex-1 narrow:px-1.5"
                key={item.value}
                aria-pressed={range === item.value}
                onClick={() => {
                  if (range === item.value) return;
                  setLoading(true);
                  setPage(null);
                  setRange(item.value);
                  setCursors([""]);
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-0 mb-[26px] min-h-[34px] text-[11px] text-subtle">
          {kind === "agents"
            ? "Ranked by estimated API spend in USD, highest first. Standard API rates may differ from actual bills. Only shared totals are included."
            : "Estimated observed time, with overlapping activity counted once. This is not a measure of productive work."}
        </p>
        <div
          className={`${tableRow} border-b border-line pb-2.5 text-[10px] text-subtle`}
          aria-hidden="true"
        >
          <span>#</span>
          <span>Person</span>
          {kind === "time" && <span className="narrow:hidden">Most-used apps</span>}
          <span className="text-right">{kind === "agents" ? "API estimate" : "Observed time"}</span>
        </div>
        <ol
          className="m-0 list-none p-0"
          aria-label={
            kind === "agents"
              ? "People ranked by estimated API spend"
              : "People ranked by shared observed time"
          }
          aria-hidden={loading || undefined}
        >
          {Array.from(
            {
              length:
                kind === "agents" && !loading ? Math.max(page?.entries.length ?? 0, 1) : pageSize,
            },
            (_, index) => {
              const entry = loading ? undefined : page?.entries[index];
              return (
                <li
                  className={`${tableRow} h-[78px] min-w-0 border-b border-line narrow:relative narrow:h-[94px] ${kind === "time" ? "narrow:pb-6" : ""} ${!loading && !entry ? "invisible" : ""}`}
                  key={entry?.username || index}
                  aria-hidden={!entry || undefined}
                >
                  <span className="text-[12px] text-subtle tabular-nums">
                    {entry ? entry.rank : <Placeholder width="w-[14px]" />}
                  </span>
                  {entry ? (
                    <a
                      className={`group ${person}`}
                      href={`/@${encodeURIComponent(entry.username)}`}
                    >
                      <Avatar entry={entry} />
                      <span className={names}>
                        <strong className="truncate text-[13px] font-medium underline-offset-[3px] group-hover:underline narrow:text-[12px]">
                          {entry.displayName || entry.username}
                        </strong>
                        <small className="truncate text-[11px] text-muted">@{entry.username}</small>
                      </span>
                    </a>
                  ) : (
                    <div className={person}>
                      {/* 36px tall but only 30px wide below 620px, as before. */}
                      <span
                        className={`${avatar} ${pulse} inline-block h-9 w-9 max-w-full`}
                        aria-hidden="true"
                      />
                      <span className={names}>
                        <Placeholder width="w-[110px]" />
                        <Placeholder width="w-[70px]" />
                      </span>
                    </div>
                  )}
                  {kind === "time" && (
                    <div className="flex min-w-0 items-center gap-2 narrow:absolute narrow:right-0 narrow:bottom-3 narrow:left-[66px] narrow:h-[18px]">
                      {!entry ? (
                        <Placeholder />
                      ) : entry.apps === undefined ? (
                        <span className={privateApps}>App usage private</span>
                      ) : entry.apps.length ? (
                        entry.apps.slice(0, 3).map((app, index) => (
                          <span
                            className={appChip}
                            key={app.id || app.name}
                            title={`${app.name} · ${duration(app.seconds)}`}
                          >
                            <AppIcon apps={catalog} name={app.name} id={app.id} />
                            <span className={`max-w-[68px] truncate ${index ? "hidden" : ""}`}>
                              {app.name}
                            </span>
                          </span>
                        ))
                      ) : (
                        <span className={privateApps}>No app usage yet</span>
                      )}
                    </div>
                  )}
                  <strong className="text-right text-[13px] font-medium whitespace-nowrap tabular-nums narrow:col-3 narrow:row-1 narrow:text-[12px]">
                    {entry ? (
                      kind === "agents" ? (
                        new Intl.NumberFormat("en-US", {
                          style: "currency",
                          currency: "USD",
                        }).format(entry.cost ?? 0)
                      ) : (
                        duration(entry.seconds)
                      )
                    ) : (
                      <Placeholder width="w-14" />
                    )}
                  </strong>
                </li>
              );
            },
          )}
        </ol>
        <div
          className="pointer-events-none absolute top-[170px] right-0 left-0 px-5 text-center text-[12px] text-muted narrow:top-[206px]"
          role="status"
        >
          {!loading && !error && !page?.entries.length
            ? kind === "agents"
              ? "No shared coding-agent spend yet. Turn on totals in Coding-agent sharing to join."
              : "A quiet start. Be the first to share a little momentum."
            : ""}
        </div>
        <div className="flex min-h-16 items-center justify-between gap-3 narrow:items-start narrow:pt-4">
          <span className="max-w-[65%] text-[10px] text-subtle narrow:max-w-[52%]" role="status">
            {error ||
              (loading
                ? "Loading shared activity…"
                : page?.updatedAt
                  ? "Updates as activity syncs"
                  : "Private profiles and hidden time are excluded")}
          </span>
          {error && (
            <button className={pageButton} onClick={() => setRefresh((value) => value + 1)}>
              Try again
            </button>
          )}
          <div className="ml-auto flex shrink-0 gap-1">
            <button
              className={pageButton}
              disabled={loading || cursors.length < 2}
              onClick={() => {
                setLoading(true);
                setPage(null);
                setCursors((values) => values.slice(0, -1));
              }}
            >
              Previous
            </button>
            <button
              className={pageButton}
              disabled={loading || !page?.nextCursor}
              onClick={() => {
                if (page?.nextCursor) {
                  setLoading(true);
                  setPage(null);
                  setCursors((values) => [...values, page.nextCursor]);
                }
              }}
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
