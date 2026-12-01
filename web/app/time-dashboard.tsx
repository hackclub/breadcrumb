"use client";
import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import {
  duration,
  calendarClock,
  REFERENCE,
  type Breakdown,
  type InsightDay,
} from "../lib/insights";
import { appSeed, findApp, mergeApps, type AppEntry } from "../lib/apps";
import { AppIcon } from "./app-icon";
import { AppIconCoverage } from "./app-icon-coverage";
import { activityName, activityDescription } from "../lib/activities";
import { ActivityIcon } from "./activity-icon";
import { buildTime, streak, weekly, STREAK_SECONDS } from "../lib/momentum";

// Footnotes: the portal's small print on the web, the dashboard window's muted text on desktop.
const note = (local: boolean, web = "mt-6 text-[11px] leading-[1.75] text-subtle") =>
  local ? "text-[12px] leading-[1.6] text-muted" : web;
const dialogText = "muted text-[13px] leading-[1.6] text-muted";
const panelNote = "mt-6 text-[10px] leading-[1.75] text-subtle";
const panel = "mb-[18px] min-w-0 rounded-[18px] bg-surface p-6 max-[620px]:p-4";
const heading = "flex items-center justify-between gap-3 max-[620px]:flex-wrap";
const headingTitle = "m-0 text-[18px] font-semibold";
const headingNote = "text-[11px] text-subtle";
const headingButton = "px-[7px] py-[3px] text-[11px]";
const tab = `bg-transparent text-muted hover:bg-transparent aria-pressed:bg-raised aria-pressed:text-ink ${headingButton}`;
const stat =
  "flex min-w-0 flex-col gap-1.5 border-l border-line px-[22px] first:border-none first:pl-0 max-[900px]:odd:border-none max-[900px]:odd:pl-0 max-[620px]:px-3";
const statLabel = "text-[11px] text-muted";
const statValue =
  "flex h-[46px] items-center overflow-hidden text-[40px] leading-[1.2] font-semibold tracking-[-0.02em] whitespace-nowrap tabular-nums max-[620px]:text-[29px]";
const statNote = "block h-[17px] overflow-hidden text-[11px] text-muted";
const metricSkeleton = "h-[30px] w-28";
const timeSkeleton = "h-2.5 w-[42px]";
const hourLabel = "pb-1.5 text-[10px] text-subtle";
const hourRanking = "flex h-[390px] min-h-0 flex-col";
const hourHeading = "my-[18px] shrink-0 text-[11px] font-medium text-muted";
const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const timeRanges = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "all", label: "All time" },
];
function TimeRange({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    root.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  return (
    <div
      className="relative ml-auto shrink-0"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
        if (!open || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const items = [
          ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
        ];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }}
    >
      <button
        ref={trigger}
        className={`flex w-[136px] items-center justify-between gap-3.5 rounded-full border border-frame bg-transparent px-3.5 py-2 text-[12px] text-ink hover:bg-transparent max-[620px]:w-[110px] max-[620px]:p-1.5 max-[620px]:text-[11px] ${focusRing}`}
        aria-label="Time range"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (!open && ["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }
        }}
      >
        {timeRanges.find((item) => item.value === value)?.label}
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">
          <path
            d="m4 6 4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div
          className="absolute top-[calc(100%_+_6px)] right-0 z-20 w-[164px] rounded-[8px] border border-line bg-surface p-1 shadow-[0_8px_24px_#0003]"
          id={id}
          role="menu"
          aria-label="Time range"
        >
          {timeRanges.map((item) => (
            <button
              key={item.value}
              className={`flex w-full justify-between rounded-[4px] border-0 bg-transparent px-2.5 py-[9px] text-left text-[12px] text-ink hover:bg-raised focus-visible:bg-raised ${focusRing}`}
              role="menuitemradio"
              aria-checked={value === item.value}
              tabIndex={-1}
              onClick={() => {
                onChange(item.value);
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              <span>{item.label}</span>
              <span aria-hidden="true">{value === item.value ? "✓" : ""}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function combined(
  days: Pick<InsightDay, "seconds" | "apps" | "activities" | "projects">[],
  key: "apps" | "activities" | "projects",
  catalog: AppEntry[] = appSeed,
): Breakdown {
  const totals = new Map<string, Breakdown[number]>();
  for (const day of days)
    for (const item of day[key] ?? [
      { name: key === "projects" ? "Unassigned" : "Not indexed yet", seconds: day.seconds },
    ]) {
      const name = key === "activities" ? activityName(item.name) : item.name;
      const id = item.id || name;
      totals.set(id, { ...item, name, seconds: (totals.get(id)?.seconds ?? 0) + item.seconds });
    }
  const rows = [...totals.values()];
  return key === "apps" ? mergeApps(rows, catalog) : rows.sort((a, b) => b.seconds - a.seconds);
}
function Skeleton({ className = "" }: { className?: string }) {
  return <span className={`skeleton ${className}`} aria-hidden="true" />;
}
function Ranking({
  rows,
  total,
  apps,
  project = false,
  loading = false,
  onSelect,
}: {
  onSelect?: (name: string) => void;
  rows: Breakdown;
  total: number;
  apps?: AppEntry[];
  project?: boolean;
  loading?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const count = expanded ? Math.max(6, rows.length) : 6;
  const more = !loading && rows.length > 6;
  return (
    <div className="flex min-h-0 flex-1 flex-col in-[dialog]:flex-initial">
      <div
        className="relative min-h-0 flex-1 overflow-auto in-[dialog]:max-h-[280px] in-[dialog]:flex-initial"
        aria-hidden={loading || undefined}
      >
        {/* Each DOM row is a fixed rank slot, so live reordering never moves its box. */}
        {Array.from({ length: count }, (_, index) => {
          const row = loading ? undefined : rows[index];
          const Row = row && onSelect ? "button" : "div";
          return (
            <Row
              title={row && onSelect ? activityDescription(row.name) : undefined}
              onClick={row && onSelect ? () => onSelect(row.name) : undefined}
              aria-label={row && onSelect ? `Explore ${row.name}` : undefined}
              className={`mb-[17px] grid grid-cols-[minmax(0,1fr)_70px_32px] grid-rows-[22px_3px] items-center gap-[9px] text-[12px] ${!loading && !row ? "invisible in-[dialog]:hidden" : ""} ${Row === "button" ? "group w-full rounded-[5px] border-0 bg-transparent p-0 text-left text-ink hover:bg-raised focus-visible:bg-raised" : ""}`}
              key={index}
              aria-hidden={!row || undefined}
            >
              <span
                className={`truncate ${Row === "button" ? "after:text-muted after:opacity-0 after:content-['_↗'] group-hover:after:opacity-100 group-focus-visible:after:opacity-100" : ""}`}
                title={row?.name}
              >
                {!row ? (
                  <>
                    <Skeleton className="mr-[9px] size-5.5 align-middle" />
                    <Skeleton className="h-2.5 w-[42%] align-middle" />
                  </>
                ) : (
                  <>
                    {apps ? (
                      <AppIcon apps={apps} name={row.name} id={row.id} />
                    ) : (
                      <ActivityIcon name={row.name} project={project} />
                    )}
                    {apps ? findApp(apps, row.name, row.id)?.name || row.name : row.name}
                  </>
                )}
              </span>
              <strong className="block h-[22px] text-left leading-[22px] font-normal tabular-nums">
                {row ? duration(row.seconds) : <Skeleton className="h-2.5 w-[42px] align-middle" />}
              </strong>
              <span className="block h-[22px] text-left text-[10px] leading-[22px] text-subtle">
                {row ? (
                  `${total ? Math.round((row.seconds / total) * 100) : 0}%`
                ) : (
                  <Skeleton className="h-[9px] w-[22px] align-middle" />
                )}
              </span>
              <span className="col-span-full h-[3px] overflow-hidden rounded-[2px] bg-[var(--track)]">
                <span
                  className={`block h-full w-full origin-left rounded-[2px] bg-crumb ${loading ? "animate-skeleton motion-reduce:animate-none" : ""}`}
                  style={{
                    transform: `scaleX(${row && total ? row.seconds / total : loading ? 0.3 + (index % 3) * 0.15 : 0})`,
                  }}
                />
              </span>
            </Row>
          );
        })}
        {!loading && !rows.length && (
          <p className="muted absolute inset-x-0 top-0 text-[12px] text-muted">
            No sampled activity in this range.
          </p>
        )}
      </div>
      <div className="flex h-8 shrink-0 items-center justify-between gap-3 text-[10px]">
        {onSelect && <span className="muted text-muted">Select a category to explore</span>}
        <button
          className="quiet pl-0 text-[11px]"
          style={{ visibility: more ? "visible" : "hidden" }}
          disabled={!more}
          aria-hidden={!more}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "Show less" : `Show all ${rows.length}`}
        </button>
      </div>
    </div>
  );
}
function ActivityExplorer({
  name,
  days,
  catalog,
  local,
  onClose,
  onDay,
}: {
  name: string;
  days: InsightDay[];
  catalog: AppEntry[];
  local: boolean;
  onClose: () => void;
  onDay: (day: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const points = days.map((day) => ({
    day: day.day,
    seconds: (day.activities ?? [])
      .filter((row) => activityName(row.name) === name)
      .reduce((n, row) => n + row.seconds, 0),
    detail: Object.entries(day.activityDetails ?? {})
      .filter(([key]) => activityName(key) === name)
      .map(([, value]) => value),
  }));
  const total = points.reduce((n, point) => n + point.seconds, 0);
  const indexed = points.flatMap((point) => point.detail);
  const join = (key: "apps" | "projects") => combined(indexed, key, catalog);
  const peak = Math.max(1, ...points.map((point) => point.seconds));
  const covered = indexed.reduce((n, value) => n + value.seconds, 0);
  return (
    <dialog
      ref={dialog}
      className="max-h-[calc(100dvh_-_48px)] w-[min(760px,calc(100vw_-_32px))] overflow-auto rounded-[18px] border border-line bg-bg p-7 text-ink backdrop:bg-[#0009] backdrop:[backdrop-filter:blur(5px)] max-[600px]:p-5"
      aria-labelledby="activity-title"
      onClose={() => {
        if (dialog.current && !dialog.current.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onClose();
        }
      }}
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <ActivityIcon name={name} />
          <h2 id="activity-title" className="m-0 text-[20px]">
            {name}
          </h2>
        </div>
        <button className="quiet shrink-0" onClick={onClose} aria-label="Close activity details">
          ✕
        </button>
      </header>
      <p className={dialogText}>{activityDescription(name)}</p>
      <div className="my-[26px] flex items-baseline gap-3.5 max-[600px]:flex-col max-[600px]:gap-1">
        <strong className="text-[36px] font-semibold">{duration(total)}</strong>
        <span className="text-[12px] text-muted">
          estimated · {points.filter((point) => point.seconds > 0).length} active days
        </span>
      </div>
      <h3 className="m-0 text-[14px]">Daily breakdown</h3>
      <p className={dialogText}>Select a day to explore it on your dashboard.</p>
      <div className="activity-days mt-[18px] mb-[26px] flex gap-2 overflow-x-auto">
        {points.map((point) => (
          <button
            key={point.day}
            className="block max-w-[100px] min-w-[38px] flex-1 rounded-[4px] border-0 bg-transparent p-0 hover:bg-transparent"
            onClick={() => onDay(point.day)}
            disabled={!point.seconds}
            aria-label={`Explore ${name} on ${point.day}: ${duration(point.seconds)}`}
            title={`${point.day} · ${duration(point.seconds)}`}
          >
            <span className="activity-day-space flex h-[90px] items-end">
              <span
                className="w-full rounded-t-[6px] rounded-b-[1px] bg-crumb"
                style={{ height: `${Math.max(2, (point.seconds / peak) * 100)}%` }}
              />
            </span>
            <small className="mt-2 block text-[10px] text-muted">{point.day.slice(5)}</small>
          </button>
        ))}
      </div>
      {covered < total - 1 && (
        <p className={note(local, "mt-6 text-[13px] leading-[1.6] text-subtle")}>
          App and project details cover {duration(covered)} of {duration(total)} while older
          captures are indexed.
        </p>
      )}
      <div className="insight-columns grid grid-cols-[1fr_1fr] gap-6 max-[620px]:grid-cols-[1fr]">
        <section className="ranking-panel flex min-w-0 flex-col">
          <h3 className="m-0 mb-[18px] text-[14px]">Apps used</h3>
          <Ranking rows={join("apps")} total={covered} apps={catalog} />
        </section>
        <section className="ranking-panel flex min-w-0 flex-col">
          <h3 className="m-0 mb-[18px] text-[14px]">Projects</h3>
          <Ranking rows={join("projects")} total={covered} project />
        </section>
      </div>
      <p className={note(local, "mt-6 text-[13px] leading-[1.6] text-subtle")}>
        Estimated from focused-window context. Visible content does not establish attention or
        productive work. Background apps are not added to this time.
      </p>
    </dialog>
  );
}
export function TimeDashboard({
  days,
  loading = false,
  timeZone = "UTC",
  local = false,
}: {
  days: InsightDay[];
  loading?: boolean;
  timeZone?: string;
  local?: boolean;
}) {
  const [activity, setActivity] = useState<string | null>(null);
  const [range, setRange] = useState("7"),
    [selected, setSelected] = useState<string | null>(null),
    [hourSelection, setHourSelection] = useState<{ day: string; hour: number } | null>(null),
    [catalog, setCatalog] = useState<AppEntry[]>(appSeed),
    [catalogReady, setCatalogReady] = useState(false),
    [breakdown, setBreakdown] = useState<"apps" | "activities">("apps");
  const today = calendarClock(timeZone)(Date.now() / 1000 - REFERENCE).day;
  const zoneLabel = timeZone === "UTC" ? "UTC" : "Local time";
  useEffect(() => {
    if (local) return;
    const controller = new AbortController();
    let mounted = true;
    const timeout = setTimeout(() => controller.abort(), 8000);
    fetch("/api/apps", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => {
        if (Array.isArray(value?.apps) && !controller.signal.aborted) setCatalog(value.apps);
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        if (mounted) setCatalogReady(true);
      });
    return () => {
      mounted = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [local]);
  const pending = loading || (!local && !catalogReady);
  const end = Date.parse(today);
  const cutoff = range === "all" ? -Infinity : end - (Number(range) - 1) * 86400000;
  const period = days
    .filter((day) => Date.parse(day.day) >= cutoff && Date.parse(day.day) <= end)
    .sort((a, b) => a.day.localeCompare(b.day));
  const filtered = selected ? period.filter((day) => day.day === selected) : period;
  const total = filtered.reduce((sum, day) => sum + day.seconds, 0);
  const captures = filtered.reduce((sum, day) => sum + day.captures, 0);
  const first = Math.min(
    ...filtered.flatMap((day) => (day.firstCapture == null ? [] : [day.firstCapture])),
  );
  const last = Math.max(
    ...filtered.flatMap((day) => (day.lastCapture == null ? [] : [day.lastCapture])),
  );
  const span = Number.isFinite(first) && Number.isFinite(last) ? Math.max(0, last - first) : null;
  const apps = combined(filtered, "apps", catalog);
  const build = filtered.reduce(
    (sum, day) => {
      const time = buildTime(day);
      return { build: sum.build + time.build, ai: sum.ai + time.ai };
    },
    { build: 0, ai: 0 },
  );
  const streaks = streak(days, today),
    week = weekly(days, today);
  const chartDays: InsightDay[] = [];
  const start = range === "all" ? end - 89 * 86400000 : cutoff;
  const lookup = new Map(period.map((day) => [day.day, day]));
  for (let date = start; date <= end; date += 86400000) {
    const day = new Date(date).toISOString().slice(0, 10);
    chartDays.push(lookup.get(day) ?? { day, seconds: 0, captures: 0, lastSynced: "" });
  }
  const maximum = Math.max(3600, ...chartDays.map((day) => day.seconds));
  const heatmapDays = selected
    ? chartDays.filter((day) => day.day === selected)
    : chartDays.slice(-14);
  const hourDay = hourSelection ? lookup.get(hourSelection.day) : undefined;
  const hourDetail = hourSelection ? hourDay?.hourly?.[hourSelection.hour] : undefined;
  const readable = (day: string) =>
    new Date(day + "T12:00:00Z").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return (
    <div className="time-dashboard" aria-busy={pending}>
      {activity && (
        <ActivityExplorer
          name={activity}
          days={filtered}
          catalog={catalog}
          local={local}
          onClose={() => setActivity(null)}
          onDay={(day) => {
            setSelected(day);
            setHourSelection(null);
            setActivity(null);
          }}
        />
      )}
      <span className="sr-only" role="status">
        {pending ? "Loading time dashboard…" : ""}
      </span>
      <div
        className={`insights-toolbar mb-7 flex items-center justify-between gap-5 ${local ? "max-[620px]:items-start max-[620px]:gap-3" : "max-[620px]:flex-wrap max-[620px]:gap-4"}`}
      >
        <div className={local ? undefined : "max-[620px]:basis-full"}>
          <h1 className={local ? undefined : "page-title"}>Where your time went</h1>
          <p className={local ? "muted m-0 text-[13px] text-muted" : "page-intro"}>
            A little perspective on your days.
          </p>
        </div>
        <TimeRange
          value={range}
          disabled={pending}
          onChange={(value) => {
            setRange(value);
            setSelected(null);
            setHourSelection(null);
          }}
        />
      </div>
      <div className="insight-stats mb-[30px] grid grid-cols-4 max-[900px]:grid-cols-[1fr_1fr] max-[900px]:gap-y-5">
        <div className={stat}>
          <span
            className={statLabel}
            title="Coding, testing, research, AI collaboration, design, writing, and other making. Excludes messaging, video, social, and unclassified time."
          >
            Build time
          </span>
          <strong className={statValue}>
            {pending ? <Skeleton className={metricSkeleton} /> : duration(build.build)}
          </strong>
          <small className={statNote}>
            {pending ? (
              <Skeleton className="skeleton-caption" />
            ) : build.build ? (
              `${Math.round((build.ai / build.build) * 100)}% in AI conversations`
            ) : (
              "Nothing built yet"
            )}
          </small>
        </div>
        <div className={stat}>
          <span
            className={statLabel}
            title={`Days in a row with at least ${STREAK_SECONDS / 60} minutes of build time`}
          >
            Streak
          </span>
          <strong className={statValue}>
            {pending ? (
              <Skeleton className={metricSkeleton} />
            ) : (
              `${streaks.current} ${streaks.current === 1 ? "day" : "days"}`
            )}
          </strong>
          <small className={statNote}>
            {pending ? (
              <Skeleton className="skeleton-caption" />
            ) : streaks.current && !streaks.today ? (
              `Build ${STREAK_SECONDS / 60} min today to keep it`
            ) : streaks.best > streaks.current ? (
              `Best: ${streaks.best} days`
            ) : streaks.current ? (
              "Your best yet"
            ) : (
              `${STREAK_SECONDS / 60} min of building starts one`
            )}
          </small>
        </div>
        <div className={stat}>
          <span className={statLabel}>Observed time</span>
          <strong className={statValue}>
            {pending ? <Skeleton className={metricSkeleton} /> : duration(total)}
          </strong>
          <small className={statNote}>
            {pending ? (
              <Skeleton className="skeleton-caption" />
            ) : selected ? (
              readable(selected)
            ) : (
              `${filtered.filter((day) => day.seconds > 0).length} active days`
            )}
          </small>
        </div>
        <div className={stat}>
          <span className={statLabel}>Most used app</span>
          <strong
            className="stat-app flex h-[46px] items-center gap-2 overflow-hidden text-[25px] leading-[1.84] font-semibold tracking-[-0.02em] text-ellipsis whitespace-nowrap tabular-nums max-[620px]:text-[22px] [&_.app-monogram]:m-0 [&_.app-monogram]:size-6 [&_.app-monogram]:flex-[0_0_24px] [&_.app-monogram]:text-[11px] [&_.app-monogram]:text-muted [&_.catalog-app-icon]:m-0 [&_.catalog-app-icon]:size-6 [&_.catalog-app-icon]:flex-[0_0_24px]"
            title={apps[0]?.name}
          >
            {pending ? (
              <Skeleton className={`${metricSkeleton} align-middle`} />
            ) : apps[0] ? (
              <>
                <AppIcon apps={catalog} name={apps[0].name} id={apps[0].id} />
                <span className="min-w-0 overflow-hidden text-ellipsis">
                  {findApp(catalog, apps[0].name, apps[0].id)?.name || apps[0].name}
                </span>
              </>
            ) : (
              "—"
            )}
          </strong>
          <small className={statNote}>
            {pending ? (
              <Skeleton className="skeleton-caption" />
            ) : apps[0] ? (
              duration(apps[0].seconds)
            ) : (
              "Waiting for captures"
            )}
          </small>
        </div>
      </div>
      <section className="mb-9 rounded-[14px] bg-surface px-5 py-4" aria-label="This week">
        <h2 className="m-0 mb-2.5 text-[14px] font-semibold">This week</h2>
        <dl className="m-0 grid grid-cols-4 gap-x-[18px] gap-y-3 max-[620px]:grid-cols-[1fr_1fr]">
          {[
            ["Days building", `${week.days} of 7`],
            [
              "vs. week before",
              !week.previous
                ? "—"
                : Math.abs(week.change) < 60
                  ? "Same"
                  : `${week.change > 0 ? "+" : "−"}${duration(Math.abs(week.change))}`,
            ],
            [
              "Best day",
              week.best
                ? new Date(week.best.day + "T12:00:00Z").toLocaleDateString(undefined, {
                    weekday: "long",
                    timeZone: "UTC",
                  })
                : "—",
            ],
            ["Top project", week.project?.name ?? "—"],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-[11px] text-muted">{label}</dt>
              <dd
                className="m-0 mt-0.5 h-6 overflow-hidden text-[15px] leading-6 text-ellipsis whitespace-nowrap tabular-nums"
                title={pending ? undefined : value}
              >
                {pending ? <Skeleton className="skeleton-caption" /> : value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section
        className="daily-panel relative mb-[18px] min-w-0 overflow-hidden pt-2 pb-9"
        aria-label="Daily activity"
      >
        <div className={`${heading} mb-[22px]`}>
          <h2 className={headingTitle}>Daily rhythm</h2>
          <span className={headingNote}>
            {selected ? (
              <button className={`quiet ${headingButton}`} onClick={() => setSelected(null)}>
                Clear day ×
              </button>
            ) : (
              "Select a day to explore"
            )}
          </span>
        </div>
        <div
          className="daily-chart grid h-[174px] grid-rows-[minmax(0,1fr)] gap-1.5 overflow-x-auto overflow-y-hidden max-[620px]:gap-1"
          style={{
            gridTemplateColumns: `repeat(${chartDays.length}, minmax(0,1fr))`,
            columnGap: chartDays.length > 7 ? 2 : 6,
          }}
        >
          {chartDays.map((day, index) => (
            <button
              key={index}
              aria-label={`${readable(day.day)}: ${duration(day.seconds)}`}
              aria-pressed={selected === day.day}
              className="day-column group flex min-w-0 flex-col items-stretch rounded-[3px] border-0 bg-transparent p-0 text-muted hover:bg-surface disabled:opacity-100"
              disabled={pending}
              onClick={() => {
                setSelected(selected === day.day ? null : day.day);
                setHourSelection(null);
              }}
              title={`${readable(day.day)} · ${duration(day.seconds)}`}
            >
              <span className="flex h-[150px] flex-[0_0_150px] items-end border-b border-line">
                {/* Clipping (not height) shows the bar, so loading data never shifts layout. */}
                <span
                  className={`mx-auto block h-full w-full max-w-14 origin-bottom opacity-80 [clip-path:inset(calc((1_-_var(--h,0))_*_100%)_0_0_round_6px_6px_1px_1px)] [transition:opacity_120ms_ease] group-hover:bg-crumb-strong group-hover:opacity-100 group-aria-pressed:bg-crumb-strong group-aria-pressed:opacity-100 ${pending ? "animate-skeleton rounded-[4px] bg-raised motion-reduce:animate-none" : "bg-crumb"}`}
                  style={
                    {
                      "--h": pending
                        ? 0.3 + (index % 4) * 0.15
                        : day.seconds
                          ? Math.max(0.015, day.seconds / maximum)
                          : 0,
                    } as CSSProperties
                  }
                />
              </span>
              <span
                className="pt-1.5 text-[10px] leading-[18px] whitespace-nowrap"
                style={{ visibility: pending ? "hidden" : undefined }}
              >
                {chartDays.length <= 7
                  ? new Date(day.day + "T12:00:00Z").toLocaleDateString(undefined, {
                      weekday: "short",
                      timeZone: "UTC",
                    })
                  : index % Math.ceil(chartDays.length / 7) === 0
                    ? readable(day.day)
                    : ""}
              </span>
            </button>
          ))}
        </div>
        <div className="mt-3 grid h-[15px] grid-cols-[1fr_2fr_1fr] justify-between gap-2.5 text-[10px] text-subtle">
          <span>{readable(chartDays[0].day)}</span>
          <span className="text-center">
            {pending ? (
              <Skeleton className="skeleton-caption" />
            ) : (
              <>
                Peak {duration(Math.max(0, ...chartDays.map((day) => day.seconds)))}/day ·{" "}
                {zoneLabel}
              </>
            )}
          </span>
          <span className="text-right">{readable(chartDays.at(-1)!.day)}</span>
        </div>
        {!pending && !captures && (
          <div className="absolute inset-[68px_22px_42px] flex flex-col items-center justify-center bg-bg text-center">
            <h3 className="m-0 mb-2 text-[14px] font-medium">
              {local ? "Your history starts here" : "Connect your desktop"}
            </h3>
            <p className="m-0 max-w-[420px] text-[12px] text-muted">
              {local
                ? "Start recording in Breadcrumb. Your activity will appear here without signing in or uploading anything."
                : "In Breadcrumb, open Settings → Account. Enter this portal’s URL and sign in to start syncing."}
            </p>
          </div>
        )}
      </section>
      <div className="insight-columns grid grid-cols-[1fr_1fr] gap-[18px] max-[620px]:grid-cols-[1fr] max-[620px]:gap-0">
        <section className={`ranking-panel flex h-[480px] flex-col ${panel}`}>
          <div className={`${heading} mb-[22px] shrink-0`}>
            <h2 className={headingTitle}>In focus</h2>
            <div className="flex gap-0.5 rounded-full bg-bg p-0.5" aria-label="Breakdown">
              <button
                className={tab}
                aria-pressed={breakdown === "apps"}
                onClick={() => setBreakdown("apps")}
              >
                Apps
              </button>
              <button
                className={tab}
                aria-pressed={breakdown === "activities"}
                onClick={() => setBreakdown("activities")}
              >
                Activity
              </button>
            </div>
          </div>
          <Ranking
            rows={combined(filtered, breakdown, catalog)}
            total={total}
            apps={breakdown === "apps" ? catalog : undefined}
            onSelect={breakdown === "activities" ? setActivity : undefined}
            loading={pending}
          />
        </section>
        <section className={`ranking-panel flex h-[480px] flex-col ${panel}`}>
          <div className={`${heading} mb-[22px] shrink-0`}>
            <h2 className={headingTitle}>Projects</h2>
            <span className={headingNote}>Detected context</span>
          </div>
          <Ranking rows={combined(filtered, "projects")} total={total} project loading={pending} />
          <p className={`mb-0 ${note(local, panelNote)}`}>
            Unassigned means the capture has no project context yet. App usage alone doesn’t
            identify a project.
          </p>
        </section>
      </div>
      <section className={panel}>
        <div className={`${heading} mb-[22px]`}>
          <h2 className={headingTitle}>Day by hour</h2>
          <span className={headingNote} title={timeZone}>
            Select an hour to see its breakdown · {zoneLabel}
          </span>
        </div>
        <div
          className="hour-scroll h-[340px] max-h-[340px] overflow-auto"
          style={{ height: range === "7" ? 220 : 340 }}
        >
          <div className="grid min-w-[620px] grid-cols-[58px_repeat(24,minmax(12px,1fr))_54px] content-start items-center gap-1">
            <span className={hourLabel} title={timeZone}>
              {zoneLabel === "UTC" ? "UTC" : "Local"}
            </span>
            {Array.from({ length: 24 }, (_, hour) => (
              <span key={hour} className={hourLabel}>
                {hour % 3 === 0 ? String(hour).padStart(2, "0") : ""}
              </span>
            ))}
            <span className={hourLabel}>Total</span>
            {heatmapDays.map((day, index) => (
              <div className="contents" key={index}>
                <button
                  className="quiet px-0 py-1 text-left text-[10px] whitespace-nowrap"
                  onClick={() => {
                    setSelected(selected === day.day ? null : day.day);
                    setHourSelection(null);
                  }}
                >
                  {readable(day.day)}
                </button>
                {Array.from({ length: 24 }, (_, hour) => {
                  const seconds = day.hourly?.[hour]?.seconds ?? day.hours?.[hour] ?? 0;
                  return (
                    <button
                      key={hour}
                      className={`hour-cell flex h-[22px] items-center justify-center rounded-[50%] border-0 bg-transparent p-0 before:size-4 before:flex-none before:rounded-[50%] before:[transform:scale(calc(0.3_+_0.7_*_var(--t,0)))] hover:bg-transparent hover:before:shadow-[0_0_0_2px_var(--bg),0_0_0_3px_var(--ink)] disabled:opacity-100 aria-pressed:before:shadow-[0_0_0_2px_var(--bg),0_0_0_3px_var(--ink)] ${pending ? "animate-skeleton before:bg-raised motion-reduce:animate-none" : "before:bg-[color-mix(in_srgb,var(--crumb)_var(--mix,0%),var(--raised))]"}`}
                      style={
                        pending
                          ? undefined
                          : ({
                              "--t": Math.min(1, seconds / 3600),
                              "--mix": `${seconds ? 30 + 70 * Math.min(1, seconds / 3600) : 0}%`,
                            } as CSSProperties)
                      }
                      disabled={pending}
                      aria-label={`${readable(day.day)}, ${String(hour).padStart(2, "0")}:00 ${zoneLabel}: ${duration(seconds)}`}
                      aria-pressed={hourSelection?.day === day.day && hourSelection.hour === hour}
                      title={`${readable(day.day)} · ${String(hour).padStart(2, "0")}:00–${String(hour + 1).padStart(2, "0")}:00 ${zoneLabel} · ${duration(seconds)}`}
                      onClick={() => setHourSelection({ day: day.day, hour })}
                    ></button>
                  );
                })}
                <span className="block h-[22px] text-right text-[10px] leading-[22px] text-muted tabular-nums">
                  {pending ? <Skeleton className={timeSkeleton} /> : duration(day.seconds)}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-3.5 flex justify-between gap-3 text-[10px] text-subtle">
          <span>
            {!selected && chartDays.length > 14 ? "Most recent 14 days" : "Each crumb is one hour"}
          </span>
          <span className="flex items-center gap-[7px]">
            0 min <i className="size-[5px] rounded-full bg-raised" />
            <i className="size-2.5 rounded-full bg-[color-mix(in_srgb,var(--crumb)_65%,var(--raised))]" />
            <i className="size-4 rounded-full bg-crumb" /> 60 min
          </span>
        </div>
        {hourSelection && (
          <div className="hour-detail mt-[22px] border-t border-line pt-5" aria-live="polite">
            <div className={`${heading} mb-2`}>
              <h3 className="m-0 text-[13px] font-medium">
                {readable(hourSelection.day)} · {String(hourSelection.hour).padStart(2, "0")}:00–
                {String(hourSelection.hour + 1).padStart(2, "0")}:00 {zoneLabel}
              </h3>
              <button className={`quiet ${headingButton}`} onClick={() => setHourSelection(null)}>
                Close hourly breakdown
              </button>
            </div>
            <p className="hour-detail-total m-0 text-[12px] text-muted">
              {duration(hourDetail?.seconds ?? hourDay?.hours?.[hourSelection.hour] ?? 0)} estimated
              {hourDetail && ` · ${hourDetail.captures} captures`}
            </p>
            <div className="insight-columns hour-rankings mb-0 grid grid-cols-[1fr_1fr] gap-[18px] max-[620px]:grid-cols-[1fr] max-[620px]:gap-0">
              <div className={hourRanking}>
                <h4 className={hourHeading}>Apps in focus</h4>
                <Ranking
                  rows={mergeApps(hourDetail?.apps ?? [], catalog)}
                  total={hourDetail?.seconds ?? 0}
                  apps={catalog}
                  loading={!hourDetail && (hourDay?.hours?.[hourSelection.hour] ?? 0) > 0}
                />
              </div>
              <div className={hourRanking}>
                <h4 className={hourHeading}>Activity</h4>
                <Ranking
                  rows={hourDetail?.activities ?? []}
                  total={hourDetail?.seconds ?? 0}
                  loading={!hourDetail && (hourDay?.hours?.[hourSelection.hour] ?? 0) > 0}
                />
              </div>
            </div>
            <p className={`mb-0 h-10 overflow-auto ${note(local, panelNote)}`}>
              Projects:{" "}
              {hourDetail?.projects
                .map((row) => `${row.name} (${duration(row.seconds)})`)
                .join(" · ") || "No detected project context in this hour."}
            </p>
          </div>
        )}
      </section>
      <div className="mt-6 grid grid-cols-3 gap-4" aria-label="History coverage">
        {[
          ["History span", span == null ? "—" : duration(span)],
          ["Without samples", span == null ? "—" : duration(Math.max(0, span - total))],
          ["Coverage", span ? `${Math.min(100, Math.round((total / span) * 100))}%` : "—"],
        ].map(([label, value]) => (
          <div key={label}>
            <span className="block h-9 text-[12px] text-muted">{label}</span>
            <strong className="block h-[26px] text-[17px] leading-[26px] font-normal tabular-nums">
              {pending ? <Skeleton className={timeSkeleton} /> : value}
            </strong>
          </div>
        ))}
      </div>
      <p className={note(local)}>
        History span runs from the first to the last capture in this range. Observed time estimates
        sampled coverage; gaps can include sleep, pauses, or excluded apps. Visible context does not
        establish attention or productive work. Background apps are not added to focused time.
      </p>
      <AppIconCoverage rows={pending ? [] : apps} catalog={catalog} loading={pending} />
    </div>
  );
}
