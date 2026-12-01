// Exercise real rankings, corrections and privacy against disposable PostgreSQL only.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { AgentLeaderboards, publicAgentHour } from "../lib/agent-leaderboards";
import { PostgresLeaderboards, LeaderboardError } from "../lib/leaderboards";
import { leaderboardsSchema } from "../lib/leaderboards-schema";
import { profilesSchema } from "../lib/profiles-schema";
import { MemoryStore } from "../lib/store";
import { R2AgentIndex } from "../lib/agents-r2";
import type { AgentSnapshot } from "../lib/agents";
const connection = process.env.LEADERBOARD_TEST_DATABASE_URL;
if (!connection) throw Error("LEADERBOARD_TEST_DATABASE_URL is required");
const url = new URL(connection);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
  url.pathname !== "/breadcrumb_leaderboards_test"
)
  throw Error("Use the disposable local breadcrumb_leaderboards_test database");
const pool = new Pool({ connectionString: connection, max: 5 });
const now = () => new Date("2026-11-30T18:00:00Z");
const repo = new AgentLeaderboards(pool, now),
  sharing = new PostgresLeaderboards(pool, now);
const prefix = randomUUID().replaceAll("-", "").slice(0, 10);
const owners = Array.from({ length: 4 }, (_, i) => `agents_${prefix}_${i}`);
const people = owners.map((owner) =>
  createHash("sha256")
    .update(owner + "@example.invalid")
    .digest("hex"),
);
const names = owners.map((_, i) => `${prefix}_${i}`);
const snapshot = (
  input: number,
  revision = 1,
  hour = "2026-11-30T15:00:00.000Z",
  source = "a".repeat(32),
): AgentSnapshot => ({
  source,
  hour,
  revision,
  rows: [
    {
      provider: "claude",
      model: "claude-haiku-4-5",
      project: "never-publish-this-project",
      input,
      cacheRead: 0,
      cacheWrite: 0,
      cacheWrite1h: 0,
      output: 0,
      reasoning: 0,
      events: 1,
      sessions: 1,
    },
  ],
});
const invalid = (promise: Promise<unknown>) =>
  assert.rejects(
    promise,
    (error: unknown) => error instanceof LeaderboardError && error.status === 400,
  );
try {
  await pool.query(
    'CREATE SCHEMA IF NOT EXISTS breadcrumb_auth; CREATE TABLE IF NOT EXISTS breadcrumb_auth."user"(id text PRIMARY KEY,email text NOT NULL UNIQUE)',
  );
  await pool.query(profilesSchema + leaderboardsSchema);
  for (const [i, owner] of owners.entries()) {
    await pool.query('INSERT INTO breadcrumb_auth."user"(id,email) VALUES($1,$2)', [
      owner,
      owner + "@example.invalid",
    ]);
    await pool.query("INSERT INTO breadcrumb_profiles.profiles(owner_id,username) VALUES($1,$2)", [
      owner,
      names[i],
    ]);
    await sharing.ensureParticipant(people[i], owner);
  }
  assert.equal((await sharing.preferences(owners[0])).shareAgentSpend, false);
  await repo.write(people[0], [snapshot(1000000)]);
  assert.equal(
    (await repo.leaderboard({})).entries.length,
    0,
    "No publication without separate consent",
  );
  assert.equal(await repo.profileStats(names[0]), null);
  for (let i = 0; i < 3; i++)
    await sharing.savePreferences(owners[i], people[i], { shareAgentSpend: true });
  await repo.write(people[0], [
    snapshot(2000000),
    snapshot(1000000, 1, "2026-11-30T15:00:00.000Z", "b".repeat(32)),
    snapshot(7000000, 1, "2026-11-23T23:00:00.000Z"),
  ]);
  await repo.write(people[1], [snapshot(3000000)]);
  await repo.write(people[2], [snapshot(1000000)]);
  let first = await repo.leaderboard({ limit: 1 });
  assert.equal(first.entries[0].username, names[0]);
  assert.equal(
    first.entries[0].cost,
    3,
    "Independent device hours add without counting project duplicates",
  );
  const next = await repo.leaderboard({ limit: 1, cursor: first.nextCursor });
  assert.equal(next.entries[0].username, names[1]);
  assert.equal(next.entries[0].rank, 2, "Ties paginate by username with stable ranks");
  await invalid(repo.leaderboard({ range: "30", cursor: first.nextCursor }));
  await invalid(repo.leaderboard({ cursor: "bad" }));
  await invalid(repo.leaderboard({ limit: 51 }));
  await invalid(repo.leaderboard({ range: "90" }));
  assert.equal(
    (await repo.leaderboard({ range: "30" })).entries[0].cost,
    10,
    "UTC boundary excludes prior day from seven-day range",
  );
  assert.deepEqual(
    await repo.profileStats(names[0]),
    { cost: 10, tokens: 10000000 },
    "Totals-only sharing omits names entirely",
  );
  await repo.write(people[1], [snapshot(1000000, 2), snapshot(5000000, 1)]);
  assert.equal(
    (await repo.profileStats(names[1]))?.cost,
    1,
    "Newer downward corrections replace old hours",
  );
  await repo.write(people[1], [{ ...snapshot(0, 3), rows: [] }]);
  assert.equal(
    (await repo.profileStats(names[1]))?.cost,
    0,
    "An empty revision removes that hour's spend",
  );
  await sharing.savePreferences(owners[0], people[0], {
    shareAgentSpend: false,
    shareAgentModels: true,
  });
  assert.deepEqual(
    await repo.profileStats(names[0]),
    { models: [{ name: "claude-haiku-4-5" }] },
    "Models-only sharing omits all numeric totals and harnesses",
  );
  assert.ok(
    !(await repo.leaderboard({ range: "all" })).entries.some(
      (entry) => entry.username === names[0],
    ),
  );
  await sharing.savePreferences(owners[0], people[0], {
    shareAgentModels: false,
    shareAgentHarnesses: true,
  });
  assert.deepEqual(await repo.profileStats(names[0]), { harnesses: [{ name: "claude" }] });
  await sharing.savePreferences(owners[0], people[0], {
    shareAgentSpend: true,
    shareAgentModels: true,
  });
  const shared = await repo.profileStats(names[0]);
  assert.deepEqual(shared?.models, [{ name: "claude-haiku-4-5", cost: 10, tokens: 10000000 }]);
  assert.deepEqual(shared?.harnesses, [{ name: "claude", cost: 10, tokens: 10000000 }]);
  await pool.query(
    "UPDATE breadcrumb_profiles.profiles SET visibility='private' WHERE owner_id=$1",
    [owners[0]],
  );
  assert.equal(await repo.profileStats(names[0]), null);
  assert.ok(
    !(await repo.leaderboard({ range: "all" })).entries.some(
      (entry) => entry.username === names[0],
    ),
  );
  await pool.query(
    "UPDATE breadcrumb_profiles.profiles SET visibility='public' WHERE owner_id=$1",
    [owners[0]],
  );
  await Promise.all([
    repo.write(people[0], [snapshot(9000000, 3)]),
    sharing.savePreferences(owners[0], people[0], { enabled: false }),
  ]);
  await repo.write(people[0], [snapshot(9000000, 4)]);
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS count FROM breadcrumb_leaderboards.agent_hours WHERE participant=$1",
        [people[0]],
      )
    ).rows[0].count,
    0,
    "Opt-out wins against in-flight and later writes",
  );
  await sharing.savePreferences(owners[3], people[3], { shareAgentHarnesses: true });
  const index = new R2AgentIndex(new MemoryStore());
  await index.writeAgents(people[3], [snapshot(1000000)]);
  assert.deepEqual(await repo.refresh(people[3], index, "2026-11-30"), {
    done: true,
    nextCursor: "",
  });
  assert.deepEqual(await repo.profileStats(names[3]), { harnesses: [{ name: "claude" }] });
  await sharing.savePreferences(owners[3], people[3], { shareAgentHarnesses: false });
  assert.equal(await repo.profileStats(names[3]), null);
  const aggregate = publicAgentHour(snapshot(1000000));
  assert.ok(!JSON.stringify(aggregate).includes("never-publish-this-project"));
  const unknown = publicAgentHour({
    ...snapshot(1000000),
    rows: [{ ...snapshot(1000000).rows[0], model: "unpriced-model" }],
  });
  assert.equal(unknown.cost, 0);
  assert.equal(unknown.tokens, 1000000);
  await pool.query('DELETE FROM breadcrumb_auth."user" WHERE id=$1', [owners[2]]);
  assert.ok(!(await repo.leaderboard({})).entries.some((entry) => entry.username === names[2]));
  console.log(
    "Coding-agent PostgreSQL checks passed: consent, totals/models/harnesses, privacy, ranges, tied pagination, device revisions, corrections, backfill and withdrawal races.",
  );
} finally {
  await pool.query('DELETE FROM breadcrumb_auth."user" WHERE id=ANY($1::text[])', [owners]);
  await pool.end();
}
