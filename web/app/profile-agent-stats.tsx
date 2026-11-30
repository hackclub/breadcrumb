import type { SharedAgentStats } from "../lib/agent-leaderboards";
import { modelName } from "../lib/model-name";
import { agentIcon, modelIcon } from "../lib/agent-icons";
import { AgentMark } from "./agent-mark";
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
  return (
    <section className="mt-6 border-t border-line pt-[22px]" aria-label="Coding agents">
      <h2 className="m-0 text-[18px] font-medium">Coding agents</h2>
      <p className="mt-1 mb-5 text-[11px] text-muted">All shared synced usage</p>
      {stats.cost !== undefined && (
        <dl className="m-0 mb-5 flex flex-wrap gap-x-10 gap-y-3 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:text-[26px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-[12px] [&_dt]:text-muted">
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
      {(
        [
          ["Harnesses", stats.harnesses, "harness"],
          ["Models", stats.models, "model"],
        ] as const
      ).map(
        ([label, rows, kind]) =>
          rows !== undefined && (
            <div key={kind} className="mt-5">
              <h3 className="m-0 mb-2 text-[12px] font-medium text-muted">{label}</h3>
              {rows.length ? (
                <ul className="m-0 list-none p-0">
                  {rows.map((row) => (
                    <li
                      key={row.name}
                      className="flex min-w-0 items-center justify-between gap-3 border-b border-line py-2 text-[13px]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <AgentMark
                          name={row.name}
                          icon={kind === "model" ? modelIcon(row.name) : agentIcon(row.name)}
                        />
                        <span className="wrap-anywhere">
                          {kind === "model"
                            ? modelName(row.name)
                            : (harnessNames[row.name] ?? row.name)}
                        </span>
                      </span>
                      {row.cost !== undefined && (
                        <span className="shrink-0 text-muted tabular-nums">{money(row.cost)}</span>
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
      {stats.cost !== undefined && (
        <p className="mt-4 mb-0 text-[11px] leading-relaxed text-subtle">
          Estimates use standard API rates and may differ from actual bills. Unpriced models count
          toward tokens and are excluded from spend.
        </p>
      )}
    </section>
  );
}
