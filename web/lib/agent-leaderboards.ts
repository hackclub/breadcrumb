import type { Pool } from "pg";
import { z } from "zod";
import { agentSnapshot, type AgentIndex, type AgentSnapshot } from "./agents";
import { estimate, processedTokens } from "./agent-pricing";
import { LeaderboardError, type LeaderboardRange } from "./leaderboards";

export type SharedAgentStats = {
  cost?: number;
  tokens?: number;
  models?: { name: string; cost?: number; tokens?: number }[];
  harnesses?: { name: string; cost?: number; tokens?: number }[];
};
const cursorSchema = z
  .object({
    kind: z.literal("agents"),
    range: z.enum(["7", "30", "all"]),
    day: z.iso.date(),
    cost: z.number().finite().nonnegative(),
    username: z.string().regex(/^[a-z0-9][a-z0-9_]{2,23}$/),
  })
  .strict();
const offset = (day: string, days: number) =>
  new Date(Date.parse(day + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);

/** Revisions replace each device's hour, including downward corrections and empty hours. */
export function publicAgentHour(snapshot: AgentSnapshot) {
  const grouped = new Map<
    string,
    { model: string; harness: string; cost: number; tokens: number }
  >();
  for (const row of snapshot.rows) {
    const key = JSON.stringify([row.provider, row.model]);
    const value = grouped.get(key) ?? {
      model: row.model,
      harness: row.provider,
      cost: 0,
      tokens: 0,
    };
    value.cost += estimate(row, row.model)?.cost ?? 0;
    value.tokens += processedTokens(row);
    grouped.set(key, value);
  }
  const breakdown = [...grouped.values()];
  return {
    source: snapshot.source,
    hour: snapshot.hour,
    revision: snapshot.revision,
    cost: breakdown.reduce((sum, row) => sum + row.cost, 0),
    tokens: breakdown.reduce((sum, row) => sum + row.tokens, 0),
    breakdown,
  };
}
export class AgentLeaderboards {
  constructor(
    private pool: Pool,
    private now: () => Date = () => new Date(),
  ) {}
  async write(participant: string, snapshots: AgentSnapshot[]) {
    if (!/^[a-f0-9]{64}$/.test(participant) || snapshots.length > 10000)
      throw new LeaderboardError(400, "Invalid coding-agent index batch.");
    const values = snapshots.map((s) => publicAgentHour(agentSnapshot.parse(s)));
    if (!values.length) return;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // Same lock order as sharing changes: withdrawing cannot race with ingest/backfill.
      const allowed = await client.query(
        `SELECT 1 FROM breadcrumb_leaderboards.preferences WHERE participant=$1 AND enabled AND (share_agent_spend OR share_agent_models OR share_agent_harnesses) FOR UPDATE`,
        [participant],
      );
      if (allowed.rowCount) {
        // Multiple revisions can arrive in one batch. Keep only the newest per device/hour.
        await client.query(
          `INSERT INTO breadcrumb_leaderboards.agent_hours AS current (participant,source,hour,revision,cost,tokens,breakdown)
          SELECT $1,source,hour,revision,cost,tokens,breakdown FROM (
            SELECT DISTINCT ON(source,hour) * FROM jsonb_to_recordset($2::jsonb) AS r(source text,hour timestamptz,revision bigint,cost float8,tokens float8,breakdown jsonb) ORDER BY source,hour,revision DESC
          ) newest ON CONFLICT(participant,source,hour) DO UPDATE SET revision=excluded.revision,cost=excluded.cost,tokens=excluded.tokens,breakdown=excluded.breakdown,updated_at=now() WHERE excluded.revision>current.revision`,
          [participant, JSON.stringify(values)],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async refresh(participant: string, index: AgentIndex, cursor = "") {
    const today = this.now().toISOString().slice(0, 10);
    const day = cursor || offset(today, -92);
    if (!z.iso.date().safeParse(day).success || day < offset(today, -92) || day > today)
      throw new LeaderboardError(400, "Invalid coding-agent refresh cursor. Start again.");
    const allowed = await this.pool.query(
      `SELECT 1 FROM breadcrumb_leaderboards.preferences WHERE participant=$1 AND enabled AND (share_agent_spend OR share_agent_models OR share_agent_harnesses)`,
      [participant],
    );
    if (!allowed.rowCount) return { done: true, nextCursor: "" };
    const end = [offset(day, 7), offset(today, 1)].sort()[0];
    const snapshots = await index.readAgents(
      participant,
      day + "T00:00:00.000Z",
      offset(end, -1) + "T23:59:59.999Z",
    );
    await this.write(participant, snapshots);
    return { done: end > today, nextCursor: end > today ? "" : end };
  }
  async leaderboard(options: { range?: string; limit?: number; cursor?: string }) {
    const range = options.range ?? "7",
      limit = options.limit ?? 20;
    if (!["7", "30", "all"].includes(range) || !Number.isInteger(limit) || limit < 1 || limit > 50)
      throw new LeaderboardError(
        400,
        "Choose a supported leaderboard range and a limit from 1 to 50.",
      );
    const today = this.now().toISOString().slice(0, 10);
    let cursor: z.infer<typeof cursorSchema> | undefined;
    if (options.cursor) {
      try {
        if (options.cursor.length > 1000) throw Error();
        cursor = cursorSchema.parse(
          JSON.parse(Buffer.from(options.cursor, "base64url").toString()),
        );
        if (cursor.range !== range || cursor.day !== today) throw Error();
      } catch {
        throw new LeaderboardError(
          400,
          "This leaderboard cursor has expired or is invalid. Start from the first page.",
        );
      }
    }
    const { rows } = await this.pool.query<{
      rank: string;
      username: string;
      displayName: string;
      avatarMode: string;
      profileUpdatedAt: Date;
      cost: number;
      updatedAt: Date;
    }>(
      `WITH totals AS (
      SELECT h.participant,SUM(h.cost) AS cost,MAX(h.updated_at) AS updated_at FROM breadcrumb_leaderboards.agent_hours h
      WHERE h.hour >= $1::timestamptz AND h.hour < $2::timestamptz GROUP BY h.participant HAVING SUM(h.cost)>0
    ), ranked AS (
      SELECT ROW_NUMBER() OVER(ORDER BY t.cost DESC,p.username) AS rank,p.username,p.display_name AS "displayName",p.avatar_mode AS "avatarMode",p.updated_at AS "profileUpdatedAt",t.cost,t.updated_at AS "updatedAt"
      FROM totals t JOIN breadcrumb_leaderboards.preferences l USING(participant) JOIN breadcrumb_profiles.profiles p ON p.owner_id=l.owner_id
      WHERE l.enabled AND l.share_agent_spend AND p.visibility='public'
    ) SELECT * FROM ranked WHERE ($3::float8 IS NULL OR cost<$3 OR (cost=$3 AND username>$4)) ORDER BY cost DESC,username LIMIT $5`,
      [
        range === "all" ? "0001-01-01T00:00:00Z" : offset(today, 1 - Number(range)) + "T00:00:00Z",
        offset(today, 1) + "T00:00:00Z",
        cursor?.cost ?? null,
        cursor?.username ?? "",
        limit + 1,
      ],
    );
    const shown = rows.slice(0, limit);
    return {
      kind: "agents",
      range: range as LeaderboardRange,
      entries: shown.map((row) => ({
        rank: Number(row.rank),
        username: row.username,
        displayName: row.displayName,
        profileURL: `/@${row.username}`,
        cost: row.cost,
        ...(row.avatarMode !== "none"
          ? {
              avatarURL: `/api/profiles/${row.username}/avatar?v=${new Date(row.profileUpdatedAt).getTime()}`,
            }
          : {}),
      })),
      nextCursor:
        rows.length > limit
          ? Buffer.from(
              JSON.stringify({
                kind: "agents",
                range,
                day: today,
                cost: shown.at(-1)!.cost,
                username: shown.at(-1)!.username,
              }),
            ).toString("base64url")
          : "",
      updatedAt: shown.length
        ? new Date(Math.max(...shown.map((row) => new Date(row.updatedAt).getTime()))).toISOString()
        : null,
    };
  }
  async profileStats(username: string): Promise<SharedAgentStats | null> {
    // Read permissions and aggregates in the same statement; private fields never reach the browser.
    const { rows } = await this.pool.query<{
      spend: boolean;
      models: boolean;
      harnesses: boolean;
      cost: number;
      tokens: number;
      breakdown: { model: string; harness: string; cost: number; tokens: number }[];
    }>(
      `SELECT l.share_agent_spend AS spend,l.share_agent_models AS models,l.share_agent_harnesses AS harnesses,
      COALESCE((SELECT SUM(cost) FROM breadcrumb_leaderboards.agent_hours WHERE participant=l.participant),0) AS cost,
      COALESCE((SELECT SUM(tokens) FROM breadcrumb_leaderboards.agent_hours WHERE participant=l.participant),0) AS tokens,
      CASE WHEN l.share_agent_models OR l.share_agent_harnesses THEN COALESCE((SELECT jsonb_agg(b) FROM (
        SELECT item->>'model' AS model,item->>'harness' AS harness,SUM((item->>'cost')::float8) AS cost,SUM((item->>'tokens')::float8) AS tokens
        FROM breadcrumb_leaderboards.agent_hours h CROSS JOIN LATERAL jsonb_array_elements(h.breakdown) item WHERE h.participant=l.participant GROUP BY item->>'model',item->>'harness'
      ) b),'[]'::jsonb) ELSE '[]'::jsonb END AS breakdown
      FROM breadcrumb_profiles.profiles p JOIN breadcrumb_leaderboards.preferences l ON l.owner_id=p.owner_id WHERE p.username=$1 AND p.visibility='public' AND l.enabled AND (l.share_agent_spend OR l.share_agent_models OR l.share_agent_harnesses)`,
      [username.toLowerCase()],
    );
    const row = rows[0];
    if (!row) return null;
    const group = (key: "model" | "harness") => {
      const totals = new Map<string, { cost: number; tokens: number }>();
      for (const b of row.breakdown) {
        if (b.tokens <= 0) continue;
        const total = totals.get(b[key]) ?? { cost: 0, tokens: 0 };
        total.cost += b.cost;
        total.tokens += b.tokens;
        totals.set(b[key], total);
      }
      return [...totals]
        .sort((a, b) => (row.spend ? b[1].cost - a[1].cost : 0) || a[0].localeCompare(b[0]))
        .map(([name, total]) => ({ name, ...(row.spend ? total : {}) }));
    };
    return {
      ...(row.spend ? { cost: row.cost, tokens: row.tokens } : {}),
      ...(row.models ? { models: group("model") } : {}),
      ...(row.harnesses ? { harnesses: group("harness") } : {}),
    };
  }
}
