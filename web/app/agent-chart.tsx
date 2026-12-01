"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AgentMark } from "./agent-mark";
import { agentIcon } from "../lib/agent-icons";
import { curveLinear, line, max, scaleLinear, scalePoint } from "d3";

export type AgentSeries = { id: string; name: string; values: number[] };
const compact = (n: number) =>
  new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
const agentOrder = ["codex", "claude", "grok", "opencode", "antigravity"];
const seriesColor = (id: string, fallback: number) =>
  `var(--agent-${(agentOrder.includes(id) ? agentOrder.indexOf(id) : fallback) % 5})`;
const dateLabel = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
export function AgentChart({
  days,
  series,
  metric,
  timeZone,
}: {
  days: string[];
  series: AgentSeries[];
  metric: string;
  timeZone: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const [ready, setReady] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [muted, setMuted] = useState<Set<string>>(new Set());
  const height = 240,
    left = 52,
    right = Math.max(left + 1, width - 28),
    bottom = 205;
  useEffect(() => {
    const node = container.current!;
    setReady(true);
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(220, entry.contentRect.width)),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const visible = series.filter((s) => !muted.has(s.id));
  const x = scalePoint<number>()
    .domain(days.map((_, i) => i))
    .range([left, right]);
  const y = scaleLinear()
    .domain([0, max(visible.flatMap((s) => s.values)) || 1])
    .nice(4)
    .range([bottom, 16]);
  const path = line<number>()
    .x((_, i) => x(i)!)
    .y((d) => y(d))
    .curve(curveLinear);
  const ticks = y.ticks(4);
  const decimals = Math.min(
    6,
    Math.max(0, -Math.floor(Math.log10((ticks[1] ?? 1) - (ticks[0] ?? 0)))),
  );
  const axisValue = (value: number) =>
    metric === "cost"
      ? `$${value < 1000 ? (value === 0 ? "0" : value.toFixed(decimals)) : compact(value)}`
      : compact(value);
  const format = (value: number) =>
    metric === "cost"
      ? value.toLocaleString(undefined, { style: "currency", currency: "USD" })
      : value.toLocaleString();
  const tickIndices = useMemo(() => {
    // Use whole-day intervals so labels sit under the data they describe.
    // Reserving 64px per label keeps the same rhythm at narrow widths.
    const capacity = Math.max(2, Math.floor((right - left) / 64) + 1);
    const step = Math.max(1, Math.ceil(days.length / capacity));
    return Array.from({ length: Math.ceil(days.length / step) }, (_, i) => i * step);
  }, [days.length, right, left]);
  const current = active === null ? null : Math.min(active, days.length - 1);
  const tooltipWidth = Math.min(200, width - 16);
  const anchor = current === null ? 0 : (x(current) ?? left);
  const tooltipLeft = Math.max(
    8,
    Math.min(
      width - tooltipWidth - 8,
      anchor + 16 + tooltipWidth <= width - 8 ? anchor + 16 : anchor - tooltipWidth - 16,
    ),
  );
  const tooltipRows =
    current === null
      ? []
      : visible
          .filter((s) => (s.values[current] ?? 0) > 0)
          .sort((a, b) => (b.values[current] ?? 0) - (a.values[current] ?? 0));
  const tooltipTotal =
    current === null ? 0 : visible.reduce((n, s) => n + (s.values[current] ?? 0), 0);
  return (
    <div className="usage-chart">
      <div className="usage-chart-heading">
        <h2>{metric === "cost" ? "Daily API estimate" : "Daily processed tokens"}</h2>
        <span>{ready ? timeZone.replaceAll("_", " ") : ""}</span>
      </div>
      <div ref={container} className="usage-chart-plot">
        <svg
          className="block h-full w-full rounded-md focus-visible:outline-2 focus-visible:outline-accent"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          role="img"
          tabIndex={0}
          aria-label={`Daily ${metric} by coding agent. Use left and right arrow keys to explore dates.`}
          onPointerMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const at = ((event.clientX - bounds.left) * width) / bounds.width;
            const atY = ((event.clientY - bounds.top) * height) / bounds.height;
            if (at < left - 8 || at > right + 8 || atY < 8 || atY > bottom + 8) {
              setActive(null);
              return;
            }
            setActive(
              Math.max(
                0,
                Math.min(
                  days.length - 1,
                  Math.round(((at - left) / (right - left)) * (days.length - 1)),
                ),
              ),
            );
          }}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
          onFocus={() => setActive(days.length - 1)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
              event.preventDefault();
              setActive((i) =>
                Math.max(
                  0,
                  Math.min(
                    days.length - 1,
                    (i ?? days.length - 1) + (event.key === "ArrowRight" ? 1 : -1),
                  ),
                ),
              );
            }
            if (event.key === "Escape") setActive(null);
          }}
        >
          {ticks.map((value) => (
            <g key={value}>
              <line
                x1={left}
                x2={right}
                y1={y(value)}
                y2={y(value)}
                stroke="var(--line)"
                strokeOpacity={value ? 0.65 : 1}
              />
              <text
                x={left - 9}
                y={y(value)}
                dy="0.35em"
                textAnchor="end"
                fill="var(--muted)"
                fontSize={11}
              >
                {axisValue(value)}
              </text>
            </g>
          ))}
          {tickIndices.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={230}
              className="usage-chart-date"
              textAnchor="middle"
              fill="var(--muted)"
              fontSize={11}
            >
              {dateLabel(days[i])}
            </text>
          ))}
          {series.map((s, i) =>
            muted.has(s.id) ? null : (
              <path
                key={s.id}
                d={path(s.values) ?? ""}
                fill="none"
                stroke={seriesColor(s.id, i)}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <title>{s.name}</title>
              </path>
            ),
          )}
          {current !== null && current >= 0 && (
            <g>
              <line
                x1={x(current)}
                x2={x(current)}
                y1={16}
                y2={bottom}
                stroke="var(--muted)"
                strokeDasharray="3 4"
              />
              {series.map((s, i) =>
                muted.has(s.id) ? null : (
                  <circle
                    key={s.id}
                    cx={x(current)}
                    cy={y(s.values[current] ?? 0)}
                    r={4}
                    fill={seriesColor(s.id, i)}
                    stroke="var(--bg)"
                    strokeWidth={2}
                  />
                ),
              )}
            </g>
          )}
        </svg>
        {current !== null && current >= 0 && (
          <div
            className="usage-chart-tooltip"
            style={{ width: tooltipWidth, transform: `translateX(${tooltipLeft}px)` }}
            role="status"
          >
            <header>
              <time dateTime={days[current]}>{dateLabel(days[current])}</time>
              <strong title={format(tooltipTotal)}>
                {metric === "cost" ? format(tooltipTotal) : compact(tooltipTotal)}
              </strong>
            </header>
            {tooltipRows.length ? (
              tooltipRows.map((s) => (
                <div key={s.id} className="usage-tooltip-row">
                  <span>
                    <span
                      className="usage-series-dot"
                      style={{ background: seriesColor(s.id, series.indexOf(s)) }}
                    />
                    {s.name}
                  </span>
                  <span title={format(s.values[current] ?? 0)}>
                    {metric === "cost"
                      ? format(s.values[current] ?? 0)
                      : compact(s.values[current] ?? 0)}
                  </span>
                </div>
              ))
            ) : (
              <span className="text-muted">No usage recorded</span>
            )}
          </div>
        )}
      </div>
      <div className="usage-chart-legend" aria-label="Chart series">
        {series.map((s, i) => (
          <button
            key={s.id}
            aria-label={s.name}
            aria-pressed={!muted.has(s.id)}
            onClick={() =>
              setMuted((previous) => {
                const next = new Set(previous);
                if (next.has(s.id)) next.delete(s.id);
                else next.add(s.id);
                return next;
              })
            }
          >
            <span className="usage-series-dot" style={{ background: seriesColor(s.id, i) }} />
            <AgentMark icon={agentIcon(s.id)} name={s.name} />
            {s.name}
            <span className="usage-legend-value">
              {format(s.values.reduce((sum, value) => sum + value, 0))}
            </span>
          </button>
        ))}
      </div>
      <p className="usage-chart-note">
        Select an agent to show or hide it. Hover over the chart to explore a day.
      </p>
    </div>
  );
}
