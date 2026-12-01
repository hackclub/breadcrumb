"use client";
import { useEffect, useState } from "react";
import { calendarClock, REFERENCE } from "../lib/insights";
import { estimate, processedTokens } from "../lib/agent-pricing";
import type { AgentUsage, AgentHour } from "../lib/agent-usage-types";
import { agentIcon, modelIcon } from "../lib/agent-icons";
import { AgentMark } from "./agent-mark";
import { modelName } from "../lib/model-name";
import "./agent-usage.css";
import { AgentChart } from "./agent-chart";
import { AgentDetails, type DetailSelection } from "./agent-details";
// Shared with the desktop dashboard's view switcher.
export const controlsClass = "my-3 flex flex-wrap items-center gap-3";
export const toggleClass =
  "bg-transparent text-muted shadow-[inset_0_0_0_1px_var(--frame)] hover:bg-transparent hover:text-ink aria-pressed:bg-accent aria-pressed:text-accent-ink aria-pressed:shadow-none";
const labelClass = "m-0 inline-flex items-center gap-2 text-[12px] font-medium text-muted";
const cell = "border-b border-line px-2 py-3";
const count = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });
const money = (n: number) =>
  n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const detailAction =
  "inline-flex max-w-full min-w-0 items-center gap-2 rounded-md bg-transparent p-0 text-left text-[14px] font-semibold text-ink hover:bg-transparent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent";
export function AgentUsageView({
  loadUsage,
  remote = false,
  openLink,
}: {
  loadUsage: (range: number, timeZone: string) => Promise<AgentUsage>;
  remote?: boolean;
  openLink?: (url: string) => Promise<void>;
}) {
  const [range, setRange] = useState(7),
    [metric, setMetric] = useState("cost"),
    [by, setBy] = useState("model"),
    [data, setData] = useState<AgentUsage | null>(null),
    [error, setError] = useState("");
  const [timeZone, setTimeZone] = useState("UTC");
  const [detail, setDetail] = useState<DetailSelection | null>(null);
  useEffect(() => setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"), []);
  useEffect(() => {
    let live = true;
    setData(null);
    const load = () =>
      loadUsage(range, timeZone)
        .then((d) => {
          if (live) {
            setData(d);
            setError("");
          }
        })
        .catch(() => {
          if (live) setError("Could not load coding-agent usage.");
        });
    void load();
    const timer = setInterval(load, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [range, timeZone, loadUsage]);
  const hours = data?.hours ?? [],
    tokens = hours.reduce((n, h) => n + processedTokens(h), 0),
    cost = hours.reduce((n, h) => n + (estimate(h, h.model)?.cost ?? 0), 0),
    savings = hours.reduce((n, h) => n + (estimate(h, h.model)?.savings ?? 0), 0);
  const clock = calendarClock(timeZone),
    dayByHour = new Map<string, string>();
  for (const h of hours)
    if (!dayByHour.has(h.hour))
      dayByHour.set(h.hour, clock(Date.parse(h.hour) / 1000 - REFERENCE).day);
  const day = (h: AgentHour) => dayByHour.get(h.hour)!;
  const agents = Array.from(
    new Set([
      ...(data?.status.providers
        .filter((p) => p.enabled)
        .map((p) => p.usageID ?? p.id)
        .filter(Boolean) ?? []),
      ...hours.map((h) => h.provider),
    ]),
  );
  const label = (a: string) =>
    data?.status.providers.find((p) => (p.usageID ?? p.id) === a)?.name ?? a;
  const days = Array.from(
    new Set(
      Array.from(
        { length: range * 24 + 1 },
        (_, i) => clock((Date.now() - i * 3600000) / 1000 - REFERENCE).day,
      ),
    ),
  ).sort();
  const amount = (rows: AgentHour[]) =>
    rows.reduce(
      (n, h) => n + (metric === "cost" ? (estimate(h, h.model)?.cost ?? 0) : processedTokens(h)),
      0,
    );
  const groups = new Map<string, AgentHour[]>();
  for (const hour of hours) {
    const key = by === "model" ? hour.model : day(hour);
    const rows = groups.get(key) ?? [];
    rows.push(hour);
    groups.set(key, rows);
  }
  const groupCost = (key: string) =>
    groups.get(key)!.reduce((n, h) => n + (estimate(h, h.model)?.cost ?? 0), 0);
  const keys = [...groups.keys()].sort((a, b) =>
    by === "model"
      ? (metric === "tokens" ? amount(groups.get(b)!) - amount(groups.get(a)!) : 0) ||
        Number(groups.get(b)!.some((h) => estimate(h, h.model) !== null)) -
          Number(groups.get(a)!.some((h) => estimate(h, h.model) !== null)) ||
        groupCost(b) - groupCost(a) ||
        a.localeCompare(b)
      : b.localeCompare(a),
  );
  const daily = new Map<string, AgentHour[]>();
  for (const hour of hours) {
    const key = `${hour.provider}:${day(hour)}`;
    const group = daily.get(key) ?? [];
    group.push(hour);
    daily.set(key, group);
  }
  const activeDays = new Set(hours.filter((h) => processedTokens(h) > 0).map(day)).size;
  const modelCount = new Set(hours.filter((h) => processedTokens(h) > 0).map((h) => h.model)).size;
  const leadingAgent = [...agents].sort(
    (a, b) =>
      amount(hours.filter((h) => h.provider === b)) -
        amount(hours.filter((h) => h.provider === a)) || a.localeCompare(b),
  )[0];
  const compact = (n: number) =>
    new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
  return (
    <section
      className="agent-usage text-[14px] text-ink [--agent-0:var(--ink)] [--agent-1:#8f75b5] [--agent-2:#358679] [--agent-3:#ba854a] [--agent-4:#4a7fb8]"
      aria-busy={!data && !error}
    >
      {/* insights-toolbar lets the desktop's local-dashboard.css restyle the heading. */}
      <div className={`insights-toolbar usage-heading${remote ? " page-heading" : ""}`}>
        <div>
          <h1 className={remote ? "page-title" : "m-0 mb-1.5 text-[26px] font-medium"}>
            Coding agents
          </h1>
          <p className={remote ? "page-intro" : "muted m-0 text-[13px] text-muted"}>
            {remote
              ? "Your synced coding activity, across agents and models."
              : "Your coding activity on this device, across agents and models."}
          </p>
        </div>
      </div>
      <div className="usage-controls">
        <div className="usage-metric-switch" role="group" aria-label="Usage metric">
          {["cost", "tokens"].map((m) => (
            <button
              key={m}
              className="usage-metric"
              aria-pressed={metric === m}
              onClick={() => setMetric(m)}
            >
              {m === "cost" ? "Cost" : "Tokens"}
            </button>
          ))}
        </div>
        <label className={labelClass}>
          Range{" "}
          <select
            aria-label="Range"
            value={range}
            onChange={(e) => setRange(Number(e.target.value))}
          >
            {[
              [1, "Past 24h"],
              [7, "Past 7 days"],
              [30, "Past 30 days"],
              [90, "Past 90 days"],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p role="status" className="usage-status">
        {error ||
          (!data
            ? "Loading usage…"
            : data.status.pending
              ? `Scanning history · ${count(data.status.bytes)} bytes processed · ${data.status.pending} files pending`
              : !hours.length
                ? remote
                  ? "No usage synced yet. Connect token usage in desktop Settings to begin."
                  : "No usage yet. Enable providers in Settings to begin."
                : "")}
      </p>
      <dl className="usage-overview" aria-label="Usage summary">
        <div className="usage-overview-primary">
          <dt>{metric === "cost" ? "Estimated API value" : "Processed tokens"}</dt>
          <dd className="usage-total-value">
            {data ? (metric === "cost" ? money(cost) : compact(tokens)) : "—"}
          </dd>
          <p>{metric === "cost" ? "At standard API rates" : "Input, cache and output"}</p>
        </div>
        <div>
          <dt>{metric === "cost" ? "Processed tokens" : "Estimated API value"}</dt>
          <dd>{data ? (metric === "cost" ? compact(tokens) : money(cost)) : "—"}</dd>
          <p>
            {data
              ? `${modelCount} ${modelCount === 1 ? "model" : "models"} used`
              : "Across your models"}
          </p>
        </div>
        <div>
          <dt>Active days</dt>
          <dd>{data ? count(activeDays) : "—"}</dd>
          <p>In this period</p>
        </div>
        <div>
          <dt>Leading harness</dt>
          <dd className="usage-leading-agent">
            {data && leadingAgent && hours.length ? (
              <>
                <AgentMark icon={agentIcon(leadingAgent)} name={label(leadingAgent)} />
                <span>{label(leadingAgent)}</span>
              </>
            ) : (
              "—"
            )}
          </dd>
          <p>{metric === "cost" ? "By estimated API value" : "By processed tokens"}</p>
        </div>
      </dl>
      <p className="usage-estimate-note">
        Estimates use standard API rates and may differ from your subscription or bill.
      </p>
      <AgentChart
        days={days}
        metric={metric}
        timeZone={timeZone}
        series={agents.map((id) => ({
          id,
          name: label(id),
          values: days.map((d) => amount(daily.get(`${id}:${d}`) ?? [])),
        }))}
      />
      <div className="usage-section-heading">
        <h2>Harnesses</h2>
        <span>Sessions, share and usage in this period</span>
      </div>
      <div className="usage-agent-columns" aria-hidden="true">
        <span>Harness</span>
        <span>Sessions</span>
        <span>Share</span>
        <span>Tokens</span>
        <span>API estimate</span>
      </div>
      <div className="usage-agents min-h-[112px]">
        {(data
          ? [...agents].sort(
              (a, b) =>
                amount(hours.filter((h) => h.provider === b)) -
                  amount(hours.filter((h) => h.provider === a)) || a.localeCompare(b),
            )
          : ["claude", "codex"]
        ).map((a) => {
          const rows = hours.filter((h) => h.provider === a),
            value = amount(rows),
            total = metric === "cost" ? cost : tokens;
          const sessions = data
            ? count(
                remote
                  ? rows.reduce((n, h) => n + (h.sessions ?? 0), 0)
                  : new Set(data.sessions.filter((s) => s.provider === a).map((s) => s.id)).size,
              )
            : "—";
          return (
            <div
              className="agent-row grid grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))] items-center gap-x-3 gap-y-2 border-b border-line py-4 tabular-nums max-[600px]:grid-cols-2"
              key={data ? a : `loading-${a}`}
            >
              <div className="min-w-0 max-[600px]:col-span-full">
                <button
                  className={detailAction}
                  aria-label={`${label(a)} details`}
                  onClick={(event) =>
                    setDetail({ kind: "agent", id: a, name: label(a), animate: event.detail > 0 })
                  }
                >
                  <AgentMark icon={agentIcon(a)} name={label(a)} />
                  <span className="truncate">{label(a)}</span>
                </button>
              </div>
              <span>
                {sessions}
                <span className="usage-mobile-label">
                  {" "}
                  {remote ? "sessions started" : "sessions"}
                </span>
              </span>
              <span className="usage-share">
                <span>{`${total ? ((value / total) * 100).toFixed(1) : "0"}%`}</span>
                <span className="usage-share-track" aria-hidden="true">
                  <span style={{ width: `${total ? Math.min(100, (value / total) * 100) : 0}%` }} />
                </span>
              </span>
              <span>
                {data ? compact(rows.reduce((n, h) => n + processedTokens(h), 0)) : "—"}
                <span className="usage-mobile-label"> tokens</span>
              </span>
              <span>
                {data
                  ? rows.length && rows.every((h) => !estimate(h, h.model))
                    ? "Unpriced"
                    : money(rows.reduce((n, h) => n + (estimate(h, h.model)?.cost ?? 0), 0))
                  : "—"}
              </span>
            </div>
          );
        })}
      </div>
      <dl className="usage-facts">
        {[
          ["Processed tokens", tokens],
          ["Cached input", hours.reduce((n, h) => n + h.cacheRead, 0)],
          ["Uncached input", hours.reduce((n, h) => n + h.input, 0)],
          ["Cache writes", hours.reduce((n, h) => n + h.cacheWrite, 0)],
          ["Output", hours.reduce((n, h) => n + h.output, 0)],
          ["Cache savings", money(savings)],
        ].map(([label, n]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd className="mx-0 my-2 text-[22px] max-[600px]:overflow-hidden max-[600px]:text-[18px] max-[600px]:text-ellipsis">
              {data ? (typeof n === "number" ? count(n) : n) : "—"}
            </dd>
          </div>
        ))}
      </dl>
      <div className="usage-section-heading usage-breakdown-heading">
        <div>
          <h2>Breakdown</h2>
          <p>
            {by === "model"
              ? metric === "cost"
                ? "Models ranked by estimated API cost."
                : "Models ranked by processed tokens."
              : "Daily totals, newest first."}
          </p>
        </div>
        <label className={labelClass}>
          Group by{" "}
          <select aria-label="Group by" value={by} onChange={(e) => setBy(e.target.value)}>
            <option value="model">Model</option>
            <option value="day">Day</option>
          </select>
        </label>
      </div>
      <div className="agent-table">
        <table className="w-full table-fixed border-collapse text-left max-[600px]:text-[12px]">
          <thead>
            <tr>
              <th scope="col" className={`${cell} w-[48%]`}>
                {by === "model" ? "Model" : "Day"}
              </th>
              <th
                scope="col"
                className={`${cell} w-[28%]`}
                aria-sort={by === "model" && metric === "tokens" ? "descending" : undefined}
              >
                Tokens
              </th>
              <th
                scope="col"
                className={`${cell} w-[24%]`}
                aria-sort={by === "model" && metric === "cost" ? "descending" : undefined}
              >
                API estimate
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => {
              const rows = groups.get(k)!;
              return (
                <tr key={k}>
                  <th scope="row" className={`break-words ${cell}`}>
                    {by === "model" ? (
                      <button
                        className={detailAction}
                        aria-label={`${modelName(k)} details`}
                        onClick={(event) =>
                          setDetail({
                            kind: "model",
                            id: k,
                            name: modelName(k),
                            animate: event.detail > 0,
                          })
                        }
                      >
                        <AgentMark icon={modelIcon(k)} name={modelName(k)} />
                        <span className="min-w-0 [overflow-wrap:anywhere]">{modelName(k)}</span>
                      </button>
                    ) : (
                      k
                    )}
                  </th>
                  <td className={cell}>
                    {count(rows.reduce((n, h) => n + processedTokens(h), 0))}
                  </td>
                  <td className={cell}>
                    {rows.every((h) => !estimate(h, h.model))
                      ? "Unpriced"
                      : money(rows.reduce((n, h) => n + (estimate(h, h.model)?.cost ?? 0), 0))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className={`${remote ? "mt-6 " : ""}text-[12px] leading-[1.6] text-muted`}>
        Unknown models count toward tokens and are excluded from cost shares. Estimates use standard
        API rates; service tiers, long-context surcharges and account discounts may differ. Cache
        savings compare cache reads with uncached input.
      </p>
      {detail && (
        <AgentDetails
          selection={detail}
          hours={hours}
          onSelect={setDetail}
          onClose={() => setDetail(null)}
          openLink={openLink}
        />
      )}
    </section>
  );
}
