"use client";
import { useState } from "react";
import type { SharedAgentStats } from "../lib/agent-leaderboards";
import { modelName } from "../lib/model-name";
import { agentIcon, modelIcon } from "../lib/agent-icons";
import { AgentMark } from "./agent-mark";
import { ProfileModelDetails } from "./profile-model-details";
const harnessNames: Record<string, string> = {
  claude: "Claude Code",
  codex: "Codex",
  grok: "Grok Build",
  opencode: "OpenCode",
  antigravity: "Antigravity",
};
const money = (cost: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cost);
export function ProfileAgentStats({ stats }: { stats: SharedAgentStats }) {
  const [metric, setMetric] = useState<"cost" | "tokens">("cost");
  return (
    <section className="mt-6 border-t border-line pt-[22px]" aria-label="Coding agents">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div>
          <h2 className="m-0 text-[18px] font-medium">Coding agents</h2>
          <p className="mt-1 mb-0 text-[12px] text-muted">All shared synced usage</p>
        </div>
        {stats.cost !== undefined && (
          <dl className="m-0 flex flex-wrap gap-x-8 gap-y-3 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:text-[24px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-[12px] [&_dt]:text-muted">
            <div>
              <dt>API estimate</dt>
              <dd>{money(stats.cost)}</dd>
            </div>
            <div>
              <dt>Processed tokens</dt>
              <dd>
                {new Intl.NumberFormat("en-US", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }).format(stats.tokens ?? 0)}
              </dd>
            </div>
          </dl>
        )}
      </div>
      {stats.cost !== undefined && (
        <div className="mt-5 flex gap-1" role="group" aria-label="Coding-agent usage metric">
          {(
            [
              ["cost", "API estimate"],
              ["tokens", "Tokens"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={metric === value}
              onClick={() => setMetric(value)}
              className="rounded-[4px] bg-transparent px-2.5 py-[7px] text-[11px] text-muted hover:text-ink aria-pressed:bg-[var(--selected)] aria-pressed:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="profile-agent-breakdowns mt-6 grid grid-cols-1 gap-x-8 gap-y-6 min-[760px]:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] [&>div:only-child]:col-span-full">
        {(
          [
            ["Harnesses", stats.harnesses, "harness"],
            ["Models", stats.models, "model"],
          ] as const
        ).map(
          ([label, rows, kind]) =>
            rows !== undefined && (
              <div key={kind} className="min-w-0">
                <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2">
                  <h3 className="m-0 text-[13px] font-medium">
                    {label}{" "}
                    <span className="ml-1 text-[11px] font-normal text-muted">{rows.length}</span>
                  </h3>
                  {stats.cost !== undefined && (
                    <span className="text-[11px] text-muted">
                      {metric === "cost" ? "API estimate" : "Processed tokens"}
                    </span>
                  )}
                </div>
                {rows.length ? (
                  <ul className="m-0 list-none p-0">
                    {[...rows]
                      .sort((a, b) =>
                        stats.cost !== undefined
                          ? (b[metric] ?? 0) - (a[metric] ?? 0) || a.name.localeCompare(b.name)
                          : 0,
                      )
                      .map((row) => (
                        <li
                          key={row.name}
                          className="flex min-w-0 items-center justify-between gap-3 border-b border-line py-1.5 text-[12px]"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <AgentMark
                              name={row.name}
                              icon={kind === "model" ? modelIcon(row.name) : agentIcon(row.name)}
                            />
                            {kind === "model" ? (
                              <ProfileModelDetails id={row.name} name={modelName(row.name)} />
                            ) : (
                              <span className="wrap-anywhere">
                                {harnessNames[row.name] ?? row.name}
                              </span>
                            )}
                          </span>
                          {row.cost !== undefined && (
                            <span className="shrink-0 text-muted tabular-nums">
                              {metric === "cost"
                                ? money(row.cost)
                                : new Intl.NumberFormat("en-US").format(row.tokens ?? 0)}
                            </span>
                          )}
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="text-[12px] text-muted">No synced usage yet.</p>
                )}
              </div>
            ),
        )}
      </div>
      {stats.cost !== undefined && (
        <p className="mt-4 mb-0 text-[11px] leading-relaxed text-subtle">
          Estimates use standard API rates, excluding fast-mode premiums, and may differ from actual
          bills. Unpriced models count toward tokens and are excluded from spend.
        </p>
      )}
    </section>
  );
}
