"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { curveMonotoneX, line, max, scaleLinear, scalePoint } from "d3";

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
    right = Math.max(left + 1, width - 12),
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
    .curve(curveMonotoneX);
  const ticks = y.ticks(4);
  const decimals = Math.min(
    6,
    Math.max(2, -Math.floor(Math.log10((ticks[1] ?? 1) - (ticks[0] ?? 0)))),
  );
  const axisValue = (value: number) =>
    metric === "cost"
      ? `$${value < 1000 ? value.toFixed(decimals) : compact(value)}`
      : compact(value);
  const format = (value: number) =>
    metric === "cost"
      ? value.toLocaleString(undefined, { style: "currency", currency: "USD" })
      : value.toLocaleString();
  const tickIndices = useMemo(() => {
    const count = Math.min(width < 480 ? 3 : 6, days.length);
    return [
      ...new Set(
        Array.from({ length: count }, (_, i) =>
          Math.round((i * (days.length - 1)) / Math.max(1, count - 1)),
        ),
      ),
    ];
  }, [days.length, width]);
  const current = active === null ? null : Math.min(active, days.length - 1);
  return (
    <div className="my-7">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-[15px] font-semibold">
          {metric === "cost" ? "Daily API estimate" : "Daily processed tokens"}
        </h2>
        <span className="w-[150px] text-right text-[11px] text-muted">
          {ready ? timeZone.replaceAll("_", " ") : ""}
        </span>
      </div>
      <div ref={container} className="relative h-[240px]">
        <svg
          className="block h-full w-full rounded-md focus-visible:outline-2 focus-visible:outline-accent"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          tabIndex={0}
          aria-label={`Daily ${metric} by coding agent. Use left and right arrow keys to explore dates.`}
          onPointerMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            const at = ((event.clientX - bounds.left) * width) / bounds.width;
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
                strokeDasharray={value ? "3 5" : undefined}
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
              textAnchor={i === 0 ? "start" : i === days.length - 1 ? "end" : "middle"}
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
            className="pointer-events-none absolute top-0 z-10 max-w-[calc(100%_-_60px)] rounded-lg border border-line bg-bg px-3 py-2 text-[12px] shadow-lg"
            style={x(current)! > width / 2 ? { left: 60 } : { right: 8 }}
            role="status"
          >
            <p className="m-0 mb-1 font-semibold">{dateLabel(days[current])}</p>
            {series.map((s, i) =>
              muted.has(s.id) ? null : (
                <div key={s.id} className="flex justify-between gap-4">
                  <span style={{ color: seriesColor(s.id, i) }}>{s.name}</span>
                  <span>{format(s.values[current] ?? 0)}</span>
                </div>
              ),
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex min-h-[18px] flex-wrap gap-x-4 gap-y-2" aria-label="Chart series">
        {series.map((s, i) => (
          <button
            key={s.id}
            className="inline-flex items-center gap-1.5 rounded-md bg-transparent p-0 text-[12px] font-normal text-secondary hover:bg-transparent hover:text-ink aria-pressed:opacity-100"
            style={{ opacity: muted.has(s.id) ? 0.45 : 1 }}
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
            <span className="size-2 rounded-full" style={{ background: seriesColor(s.id, i) }} />
            {s.name}
          </button>
        ))}
      </div>
      <p className="mt-3 mb-0 text-[11px] text-muted">
        Select a legend item to show or hide an agent.
      </p>
    </div>
  );
}
