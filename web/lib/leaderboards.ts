import { AgentLeaderboards, type SharedAgentStats } from "./agent-leaderboards";
import type { Pool } from "pg";
import { platformDB } from "./platform-db";
import { z } from "zod";
import { appSeed, mergeApps } from "./apps";
import { summarize, type Breakdown, type InsightDay } from "./insights";
import { syncedSummary } from "./sync";
import type { Store } from "./store";
import type { AnalyticsIndex, SampleDay } from "./analytics";

export type LeaderboardRange = "7" | "30" | "all";
export type LeaderboardPreferences = {
  enabled: boolean;
  shareApps: boolean;
  shareAgentSpend: boolean;
  shareAgentModels: boolean;
  shareAgentHarnesses: boolean;
  profileReady: boolean;
};
export type LeaderboardEntry = {
  rank: number;
  username: string;
  displayName: string;
  profileURL: string;
  avatarURL?: string;
  seconds: number;
  apps?: Breakdown;
};
export type Leaderboard = {
  range: LeaderboardRange;
  entries: LeaderboardEntry[];
  nextCursor: string;
  updatedAt: string | null;
};
/** What a public profile shows: the same time, and apps, the person shares on the leaderboard. */
export type ProfileStats = {
  agents?: SharedAgentStats | null;
  /** The last seven UTC days, oldest first. */
  days: { day: string; seconds: number }[];
  weekSeconds: number;
  totalSeconds: number;
  /** Most-used apps over those seven days, only when app usage is shared. */
  apps?: Breakdown;
};
export class LeaderboardError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const preferencesPatch = z
  .object({
    enabled: z.boolean().optional(),
    shareApps: z.boolean().optional(),
    shareAgentSpend: z.boolean().optional(),
    shareAgentModels: z.boolean().optional(),
    shareAgentHarnesses: z.boolean().optional(),
  })
  .strict();
const cursorSchema = z
  .object({
    range: z.enum(["7", "30", "all"]),
    day: z.iso.date(),
    seconds: z.number().finite().nonnegative(),
    username: z.string().regex(/^[a-z0-9][a-z0-9_]{2,23}$/),
  })
  .strict();
const dayOffset = (day: string, offset: number) =>
  new Date(Date.parse(day + "T12:00:00Z") + offset * 86400000).toISOString().slice(0, 10);
const daySchema = z.object({
  day: z.iso.date(),
  seconds: z.number().finite().min(0).max(86400),
  captures: z.number().int().nonnegative(),
  lastSynced: z.iso.datetime(),
  apps: z
    .array(
      z.object({
        name: z.string().max(200),
        id: z.string().max(200).optional(),
        seconds: z.number().finite().min(0).max(86400),
      }),
    )
    .max(10000),
});
type PublicRow = {
  rank: string;
  username: string;
  displayName: string;
  avatarMode: string;
  profileUpdatedAt: Date;
  seconds: number;
  shareApps: boolean;
  apps: Breakdown | null;
  updatedAt: Date;
};
export class PostgresLeaderboards {
  constructor(
    private pool: Pool,
    private now: () => Date = () => new Date(),
  ) {}
  async preferences(owner: string): Promise<LeaderboardPreferences> {
    const { rows } = await this.pool.query(
      `SELECT COALESCE(l.enabled,true) AS enabled, COALESCE(l.share_app_usage,false) AS "shareApps",
       COALESCE(l.share_agent_spend,false) AS "shareAgentSpend",
       COALESCE(l.share_agent_models,false) AS "shareAgentModels",
       COALESCE(l.share_agent_harnesses,false) AS "shareAgentHarnesses",
       COALESCE(p.visibility='public',false) AS "profileReady"
       FROM breadcrumb_auth."user" u
       LEFT JOIN breadcrumb_profiles.profiles p ON p.owner_id=u.id
       LEFT JOIN breadcrumb_leaderboards.preferences l ON l.owner_id=u.id WHERE u.id=$1`,
      [owner],
    );
    return (
      rows[0] ?? {
        enabled: true,
        shareApps: false,
        shareAgentSpend: false,
        shareAgentModels: false,
        shareAgentHarnesses: false,
        profileReady: false,
      }
    );
  }
  async savePreferences(
    owner: string,
    participant: string,
    value: unknown,
  ): Promise<LeaderboardPreferences> {
    const parsed = preferencesPatch.safeParse(value);
    if (!parsed.success || !/^[a-f0-9]{64}$/.test(participant))
      throw new LeaderboardError(400, "Choose valid leaderboard sharing settings.");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const profile = await client.query(
        `SELECT p.visibility,encode(sha256(convert_to(lower(btrim(u.email)),'UTF8')),'hex') AS participant
        FROM breadcrumb_auth."user" u LEFT JOIN breadcrumb_profiles.profiles p ON p.owner_id=u.id
        WHERE u.id=$1 FOR UPDATE OF u`,
        [owner],
      );
      if (profile.rows[0]?.participant !== participant)
        throw new LeaderboardError(400, "This account cannot update those leaderboard settings.");
      if (parsed.data.enabled && profile.rows[0]?.visibility !== "public")
        throw new LeaderboardError(409, "Reserve a public profile before joining the leaderboard.");
      await client.query(
        `INSERT INTO breadcrumb_leaderboards.preferences AS current (owner_id,participant,enabled,share_app_usage,share_agent_spend,share_agent_models,share_agent_harnesses)
        VALUES ($1,$2,COALESCE($3,true),COALESCE($4,false),COALESCE($5,false),COALESCE($6,false),COALESCE($7,false)) ON CONFLICT (owner_id) DO UPDATE SET
        enabled=COALESCE($3,current.enabled),share_app_usage=COALESCE($4,current.share_app_usage),share_agent_spend=COALESCE($5,current.share_agent_spend),share_agent_models=COALESCE($6,current.share_agent_models),share_agent_harnesses=COALESCE($7,current.share_agent_harnesses),updated_at=now()`,
        [
          owner,
          participant,
          parsed.data.enabled,
          parsed.data.shareApps,
          parsed.data.shareAgentSpend,
          parsed.data.shareAgentModels,
          parsed.data.shareAgentHarnesses,
        ],
      );
      await client.query(
        `DELETE FROM breadcrumb_leaderboards.days d USING breadcrumb_leaderboards.preferences p
        WHERE p.owner_id=$1 AND d.participant=p.participant AND NOT p.enabled`,
        [owner],
      );
      await client.query(
        `DELETE FROM breadcrumb_leaderboards.agent_hours h USING breadcrumb_leaderboards.preferences p
        WHERE p.owner_id=$1 AND h.participant=p.participant AND (NOT p.enabled OR NOT (p.share_agent_spend OR p.share_agent_models OR p.share_agent_harnesses))`,
        [owner],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return this.preferences(owner);
  }
  async ensureParticipant(participant: string, owner?: string) {
    if (!/^[a-f0-9]{64}$/.test(participant))
      throw new LeaderboardError(400, "Invalid participant.");
    // The stored mapping makes future ingests indexed lookups. First-time lookup
    // binds the supplied participant to Better Auth's verified account identity.
    await this.pool.query(
      `INSERT INTO breadcrumb_leaderboards.preferences (owner_id,participant,enabled)
      SELECT u.id,$1,true FROM breadcrumb_auth."user" u
      WHERE ($2::text IS NULL OR u.id=$2) AND
        encode(sha256(convert_to(lower(btrim(u.email)),'UTF8')),'hex')=$1
        AND NOT EXISTS(SELECT 1 FROM breadcrumb_leaderboards.preferences p WHERE p.participant=$1)
      ON CONFLICT DO NOTHING`,
      [participant, owner ?? null],
    );
  }
  async write(
    participant: string,
    input: Pick<InsightDay, "day" | "seconds" | "captures" | "apps" | "lastSynced">[],
  ) {
    if (!/^[a-f0-9]{64}$/.test(participant) || input.length > 62)
      throw new LeaderboardError(400, "Invalid leaderboard index batch.");
    const days = input.map((day) => daySchema.parse(day));
    if (!days.length) return;
    // Lock preferences before daily rows, as savePreferences does. Disabling cannot
    // race with an in-flight ingest and repopulate a withdrawn user's index.
    await this.ensureParticipant(participant);
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const preference = await client.query(
        `SELECT 1 FROM breadcrumb_leaderboards.preferences WHERE participant=$1 AND enabled FOR UPDATE`,
        [participant],
      );
      if (preference.rowCount) {
        const snapshots = days.map((day) => ({
          day: day.day,
          seconds: day.seconds,
          captures: day.captures,
          apps: mergeApps(day.apps, appSeed).slice(0, 100),
          sourceUpdatedAt: day.lastSynced,
        }));
        await client.query(
          `INSERT INTO breadcrumb_leaderboards.days AS current (participant,day,seconds,captures,apps,source_updated_at)
          SELECT $1,r.day,r.seconds,r.captures,r.apps,r."sourceUpdatedAt"
          FROM jsonb_to_recordset($2::jsonb) AS r(day date,seconds double precision,captures integer,apps jsonb,"sourceUpdatedAt" timestamptz)
          ON CONFLICT (participant,day) DO UPDATE SET
          seconds=excluded.seconds,captures=excluded.captures,apps=excluded.apps,source_updated_at=excluded.source_updated_at
          WHERE (excluded.source_updated_at > current.source_updated_at OR
            (excluded.source_updated_at=current.source_updated_at AND
              (excluded.captures>current.captures OR (excluded.captures=current.captures AND excluded.seconds>=current.seconds))))
            AND ROW(excluded.seconds,excluded.captures,excluded.apps,excluded.source_updated_at)
              IS DISTINCT FROM ROW(current.seconds,current.captures,current.apps,current.source_updated_at)`,
          [participant, JSON.stringify(snapshots)],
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
  async refresh(participant: string, store: Store, cursor = "", index?: AnalyticsIndex) {
    const page = await syncedSummary(store, participant, cursor, "UTC", index);
    await this.write(participant, page.days);
    return { done: !page.nextCursor, nextCursor: page.nextCursor, daysIndexed: page.days.length };
  }
  async refreshDays(participant: string, store: Store, days: string[], index?: AnalyticsIndex) {
    if (days.length > 3 || days.some((day) => !z.iso.date().safeParse(day).success))
      throw new LeaderboardError(400, "Invalid leaderboard days.");
    if (!days.length) return;
    const ordered = [...new Set(days)].sort();
    const from = dayOffset(ordered[0], -1),
      to = dayOffset(ordered.at(-1)!, 1);
    let source: Map<string, SampleDay>;
    let historyStart: number | undefined;
    if (index) {
      const [nearby, first] = await Promise.all([
        index.read(participant, from, to),
        index.page(participant, "", 1),
      ]);
      source = nearby;
      historyStart = first.historyStart ?? undefined;
    } else {
      const wanted = [
        ...new Set(ordered.flatMap((day) => [-1, 0, 1].map((offset) => dayOffset(day, offset)))),
      ];
      source = new Map();
      await Promise.all(
        wanted.map(async (day) => {
          const raw = await store.get(`sync/days/${participant}/${day}.json`);
          if (raw) source.set(day, JSON.parse(Buffer.from(raw).toString()));
        }),
      );
      const firstKey = (await store.list(`sync/days/${participant}/`, "", 1)).keys[0];
      if (firstKey) {
        const firstDay = firstKey.split("/").at(-1)!.slice(0, -5);
        const loaded = source.get(firstDay);
        const raw = loaded ? null : await store.get(firstKey);
        const first: SampleDay | undefined =
          loaded ?? (raw ? JSON.parse(Buffer.from(raw).toString()) : undefined);
        const dates = Object.values(first?.samples ?? {})
          .map((sample) => sample.date)
          .filter(Number.isFinite);
        if (dates.length) historyStart = Math.min(...dates);
      }
    }
    const values = ordered.flatMap((day) => {
      const nearby = [-1, 0, 1].flatMap((offset) => source.get(dayOffset(day, offset)) ?? []);
      if (!nearby.length) return [];
      const samples = nearby.flatMap((value) =>
        Object.entries(value.samples)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([, sample]) => sample),
      );
      const value = summarize(samples, day, undefined, "UTC", historyStart);
      return [
        {
          day,
          ...value,
          lastSynced: nearby
            .map((entry) => entry.updatedAt)
            .sort()
            .at(-1)!,
        },
      ];
    });
    await this.write(participant, values);
  }
  async profileStats(username: string): Promise<ProfileStats | null> {
    const { rows } = await this.pool.query<{
      participant: string;
      totalSeconds: number;
      shareApps: boolean;
    }>(
      `SELECT l.participant,l.total_seconds AS "totalSeconds",l.share_app_usage AS "shareApps"
      FROM breadcrumb_profiles.profiles p JOIN breadcrumb_leaderboards.preferences l ON l.owner_id=p.owner_id
      WHERE p.username=$1 AND p.visibility='public' AND l.enabled`,
      [username.toLowerCase()],
    );
    const owner = rows[0];
    if (!owner) return null;
    const today = this.now().toISOString().slice(0, 10),
      since = dayOffset(today, -6);
    const [daily, apps] = await Promise.all([
      this.pool.query<{ day: string; seconds: number }>(
        `SELECT to_char(day,'YYYY-MM-DD') AS day,seconds FROM breadcrumb_leaderboards.days
        WHERE participant=$1 AND day >= $2::date AND day <= $3::date`,
        [owner.participant, since, today],
      ),
      owner.shareApps
        ? this.pool.query<{ name: string; id: string | null; seconds: number }>(
            `SELECT app->>'name' AS name,app->>'id' AS id,SUM((app->>'seconds')::float8) AS seconds
            FROM breadcrumb_leaderboards.days d CROSS JOIN LATERAL jsonb_array_elements(d.apps) app
            WHERE d.participant=$1 AND d.day >= $2::date AND d.day <= $3::date
            GROUP BY app->>'name',app->>'id' HAVING SUM((app->>'seconds')::float8)>0
            ORDER BY seconds DESC,name LIMIT 6`,
            [owner.participant, since, today],
          )
        : null,
    ]);
    const byDay = new Map(daily.rows.map((row) => [row.day, row.seconds]));
    const days = Array.from({ length: 7 }, (_, i) => {
      const day = dayOffset(since, i);
      return { day, seconds: byDay.get(day) ?? 0 };
    });
    const agents = await new AgentLeaderboards(this.pool, this.now).profileStats(username);
    return {
      ...(agents ? { agents } : {}),
      days,
      weekSeconds: days.reduce((sum, day) => sum + day.seconds, 0),
      totalSeconds: owner.totalSeconds,
      ...(apps
        ? {
            apps: apps.rows.map(({ name, id, seconds }) => ({
              name,
              ...(id ? { id } : {}),
              seconds,
            })),
          }
        : {}),
    };
  }
  async leaderboard(options: {
    range?: string;
    limit?: number;
    cursor?: string;
  }): Promise<Leaderboard> {
    const range = options.range ?? "7";
    if (
      !["7", "30", "all"].includes(range) ||
      (options.limit !== undefined &&
        (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > 50))
    )
      throw new LeaderboardError(
        400,
        "Choose a supported leaderboard range and a limit from 1 to 50.",
      );
    const limit = options.limit ?? 20;
    const today = this.now().toISOString().slice(0, 10);
    const since = range === "all" ? "0001-01-01" : dayOffset(today, 1 - Number(range));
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
    const totals =
      range === "all"
        ? `SELECT owner_id,participant,total_seconds AS seconds,updated_at,share_app_usage FROM breadcrumb_leaderboards.preferences WHERE enabled AND total_seconds>0`
        : `SELECT participant,SUM(seconds) AS seconds,MAX(source_updated_at) AS updated_at FROM breadcrumb_leaderboards.days WHERE day >= $1::date AND day <= $2::date GROUP BY participant HAVING SUM(seconds)>0`;
    const privacyJoin =
      range === "all"
        ? `FROM totals t JOIN breadcrumb_profiles.profiles p ON p.owner_id=t.owner_id WHERE p.visibility='public'`
        : `FROM totals t JOIN breadcrumb_leaderboards.preferences l USING(participant)
         JOIN breadcrumb_profiles.profiles p ON p.owner_id=l.owner_id WHERE l.enabled AND p.visibility='public'`;
    const sharing = range === "all" ? "t.share_app_usage" : "l.share_app_usage";
    // LIMIT is applied before app aggregation; no request scans capture contents.
    const query = `WITH totals AS (${totals}), ranked AS (
      SELECT ROW_NUMBER() OVER (ORDER BY t.seconds DESC,p.username) AS rank,
        p.username,p.display_name AS "displayName",p.avatar_mode AS "avatarMode",p.updated_at AS "profileUpdatedAt",
        t.participant,t.seconds,t.updated_at AS "updatedAt",${sharing} AS "shareApps"
      ${privacyJoin}
    ), page AS (SELECT * FROM ranked WHERE ($3::float8 IS NULL OR seconds<$3 OR (seconds=$3 AND username>$4)) ORDER BY seconds DESC,username LIMIT $5)
    SELECT page.*,CASE WHEN page."shareApps" THEN (
      SELECT jsonb_agg(jsonb_build_object('name',name,'id',id,'seconds',seconds) ORDER BY seconds DESC,name) FROM (
        SELECT app->>'name' AS name,app->>'id' AS id,SUM((app->>'seconds')::float8) AS seconds
        FROM breadcrumb_leaderboards.days d CROSS JOIN LATERAL jsonb_array_elements(d.apps) app
        WHERE d.participant=page.participant AND d.day >= $1::date AND d.day <= $2::date
        GROUP BY app->>'name',app->>'id' ORDER BY seconds DESC,name LIMIT 5
      ) top_apps
    ) ELSE NULL END AS apps FROM page ORDER BY seconds DESC,username`;
    const { rows } = await this.pool.query<PublicRow>(query, [
      since,
      today,
      cursor?.seconds ?? null,
      cursor?.username ?? "",
      limit + 1,
    ]);
    const shown = rows.slice(0, limit);
    return {
      range: range as LeaderboardRange,
      entries: shown.map((row) => ({
        rank: Number(row.rank),
        username: row.username,
        displayName: row.displayName,
        profileURL: `/@${row.username}`,
        seconds: row.seconds,
        ...(row.avatarMode !== "none"
          ? {
              avatarURL: `/api/profiles/${row.username}/avatar?v=${new Date(row.profileUpdatedAt).getTime()}`,
            }
          : {}),
        ...(row.shareApps ? { apps: row.apps ?? [] } : {}),
      })),
      nextCursor:
        rows.length > limit
          ? Buffer.from(
              JSON.stringify({
                range,
                day: today,
                seconds: shown.at(-1)!.seconds,
                username: shown.at(-1)!.username,
              }),
            ).toString("base64url")
          : "",
      updatedAt: shown.length
        ? new Date(Math.max(...shown.map((row) => new Date(row.updatedAt).getTime()))).toISOString()
        : null,
    };
  }
}
let instance: PostgresLeaderboards | undefined;
export function getLeaderboards() {
  if (!process.env.DATABASE_URL) throw Error("DATABASE_URL is required");
  return (instance ??= new PostgresLeaderboards(platformDB()));
}
