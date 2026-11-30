import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import type { Pool } from "pg";
import type { Store } from "./store";
import { APIProblem } from "./api-http";
import { canonical } from "./canonical";
const uuid = z.uuid();
const hidden = () =>
  new APIProblem(
    404,
    "screenshot_not_found",
    "Screenshot not found or no longer shared.",
    "Check the link or ask its owner to share it again.",
  );
const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const MAX_SECONDS = 9_999_999_999;
/** Newest first: the key starts with the time remaining until a far-off date. */
const indexKey = (participant: string, id: string, date: number) =>
  `screenshot-index/${participant}/${String(
    // Clamped so dates outside 1970–2286 still make a key that sorts and parses.
    Math.min(MAX_SECONDS, Math.max(0, MAX_SECONDS - Math.floor(date + 978307200))),
  ).padStart(10, "0")}-${id}`;
const refKey = (participant: string, ref: string, id: string) =>
  `screenshot-refs/${participant}/${ref}/${id}`;
const progressKey = (participant: string) => `screenshot-index-progress/${participant}.json`;
type Progress = { cursor: string; checked: number; done: boolean };
type StoredCapture = {
  participant: string;
  digest?: string;
  upload: { record: { id: string; date: number }; payload: { jpeg?: string; jpegRef?: string } };
};

/** Record that a synced capture has a screenshot, so people can find and delete it. */
export async function indexScreenshot(
  store: Store,
  participant: string,
  id: string,
  date: number,
  ref: string,
) {
  await store.create(refKey(participant, ref, id), new Uint8Array());
  await store.create(indexKey(participant, id, date), new Uint8Array());
}

/**
 * Which of these synced captures still have a screenshot. The desktop app asks so a clip
 * stops saying its screenshots are uploaded once they are deleted here.
 */
export async function keptScreenshots(
  store: Store,
  participant: string,
  captures: { id: string; date: number }[],
) {
  const raw = await store.get(progressKey(participant));
  // Until the scan finishes, screenshots synced before the index need a look at the capture.
  const indexed = raw ? (JSON.parse(Buffer.from(raw).toString()) as Progress).done : false;
  const kept: string[] = [];
  for (let i = 0; i < captures.length; i += 10)
    await Promise.all(
      captures.slice(i, i + 10).map(async ({ id, date }) => {
        id = id.toLowerCase();
        if (await store.exists(indexKey(participant, id, date))) return kept.push(id);
        if (indexed) return;
        const value = await store.get(`captures/${participant}/${id}.json`);
        if (!value) return;
        const entry = JSON.parse(Buffer.from(value).toString()) as StoredCapture;
        if (
          entry.participant === participant &&
          (entry.upload.payload.jpegRef || entry.upload.payload.jpeg)
        )
          kept.push(id);
      }),
    );
  return kept;
}

export const sharesSchema = `CREATE TABLE IF NOT EXISTS breadcrumb_integrations.shares (
  id text PRIMARY KEY, secret_hash text NOT NULL, owner_id text NOT NULL REFERENCES breadcrumb_auth."user"(id) ON DELETE CASCADE,
  participant text NOT NULL, capture_id text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
); CREATE INDEX IF NOT EXISTS shares_owner_listing_v2 ON breadcrumb_integrations.shares(owner_id,created_at DESC) INCLUDE (capture_id,expires_at);
DROP INDEX IF EXISTS breadcrumb_integrations.shares_owner;
CREATE INDEX IF NOT EXISTS shares_owner_expiry ON breadcrumb_integrations.shares(owner_id,expires_at);`;
export class Screenshots {
  constructor(
    private store: Store,
    private pool: Pool,
  ) {}
  async capture(participant: string, id: string) {
    if (!uuid.safeParse(id).success) throw hidden();
    const raw = await this.store.get(`captures/${participant}/${id.toLowerCase()}.json`);
    if (!raw) throw hidden();
    const value = JSON.parse(Buffer.from(raw).toString());
    if (value.participant !== participant) throw hidden();
    return value as {
      participant: string;
      upload: {
        record: { id: string; date: number };
        payload: { jpeg?: string; jpegRef?: string };
      };
    };
  }
  async image(participant: string, id: string) {
    const entry = await this.capture(participant, id);
    const payload = entry.upload.payload;
    const data = payload.jpeg
      ? Buffer.from(payload.jpeg, "base64")
      : /^[a-f0-9]{64}$/.test(payload.jpegRef ?? "")
        ? await this.store.get(`images/${participant}/${payload.jpegRef}.jpg`)
        : null;
    if (!data) throw hidden();
    return new Response(Buffer.from(data), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  }
  async progress(participant: string): Promise<Progress> {
    const raw = await this.store.get(progressKey(participant));
    return raw ? JSON.parse(Buffer.from(raw).toString()) : { cursor: "", checked: 0, done: false };
  }
  /** Finds screenshots synced before the index existed, one page of captures per call. */
  async reindex(participant: string) {
    const before = await this.progress(participant);
    if (before.done) return before;
    const page = await this.store.list(`captures/${participant}/`, before.cursor, 100);
    for (let i = 0; i < page.keys.length; i += 10)
      await Promise.all(
        page.keys.slice(i, i + 10).map(async (key) => {
          const raw = await this.store.get(key);
          if (!raw) return;
          const entry = JSON.parse(Buffer.from(raw).toString()) as StoredCapture;
          if (entry.participant !== participant) return;
          let ref = entry.upload.payload.jpegRef;
          if (!ref && entry.upload.payload.jpeg) {
            // Very old uploads kept pixels inline. Move them to shared image storage.
            const image = Buffer.from(entry.upload.payload.jpeg, "base64");
            const inline = sha(image);
            await this.store.create(`images/${participant}/${inline}.jpg`, image);
            await this.store.update(key, (current) => {
              if (!current) return null;
              const value = JSON.parse(Buffer.from(current).toString()) as StoredCapture;
              if (!value.upload.payload.jpeg) return null;
              value.upload.payload.jpegRef = inline;
              value.upload.payload.jpeg = "";
              value.digest = sha(canonical(value.upload));
              return Buffer.from(JSON.stringify(value));
            });
            ref = inline;
          }
          if (ref)
            await indexScreenshot(
              this.store,
              participant,
              entry.upload.record.id,
              entry.upload.record.date,
              ref,
            );
        }),
      );
    const next = {
      cursor: page.cursor,
      checked: before.checked + page.keys.length,
      done: !page.cursor,
    };
    await this.store.update(progressKey(participant), (current) => {
      const value = current ? (JSON.parse(Buffer.from(current).toString()) as Progress) : null;
      if (value && (value.done || value.cursor !== before.cursor)) return null;
      return Buffer.from(JSON.stringify(next));
    });
    return next;
  }
  async list(participant: string, cursor = "", limit = 20) {
    if (cursor.length > 2048)
      throw new APIProblem(
        400,
        "invalid_cursor",
        "Invalid cursor.",
        "Use nextCursor from the previous response.",
      );
    const [page, progress] = await Promise.all([
      this.store.list(
        `screenshot-index/${participant}/`,
        cursor,
        Math.min(Math.max(limit, 1), 100),
      ),
      this.progress(participant),
    ]);
    return {
      entries: page.keys.map((key) => {
        const name = key.split("/").at(-1)!;
        return {
          id: name.slice(11),
          date: new Date((MAX_SECONDS - Number(name.slice(0, 10))) * 1000).toISOString(),
          hasScreenshot: true,
        };
      }),
      nextCursor: page.cursor,
      complete: progress.done,
    };
  }
  /** Deletes screenshots and keeps the rest of each capture. Pixels go once nothing uses them. */
  async remove(owner: string, participant: string, ids: string[]) {
    // Until the scan finishes, an older capture may share pixels without a ref key yet.
    if (!(await this.progress(participant)).done)
      throw new APIProblem(
        409,
        "screenshot_scan_incomplete",
        "Screenshots synced earlier are still being found.",
        "Call POST /api/v1/screenshots/index until done is true, then delete.",
      );
    let deleted = 0;
    for (const id of ids) {
      if (!uuid.safeParse(id).success) continue;
      const key = `captures/${participant}/${id.toLowerCase()}.json`;
      let found: { ref: string; date: number } | null = null;
      let date: number | null = null;
      await this.store.update(key, (current) => {
        found = null;
        if (!current) return null;
        const value = JSON.parse(Buffer.from(current).toString()) as StoredCapture;
        const payload = value.upload.payload;
        if (value.participant !== participant) return null;
        date = value.upload.record.date;
        if (!payload.jpegRef && !payload.jpeg) return null;
        found = {
          ref: payload.jpegRef || sha(Buffer.from(payload.jpeg!, "base64")),
          date: value.upload.record.date,
        };
        delete payload.jpegRef;
        payload.jpeg = "";
        value.digest = sha(canonical(value.upload));
        return Buffer.from(JSON.stringify(value));
      });
      const removed = found as { ref: string; date: number } | null;
      if (!removed) {
        // A scan or upload racing an earlier delete can leave an entry behind; clear it.
        const at = date as number | null;
        if (at !== null) await this.store.remove(indexKey(participant, id.toLowerCase(), at));
        continue;
      }
      await this.store.remove(indexKey(participant, id.toLowerCase(), removed.date));
      await this.store.remove(refKey(participant, removed.ref, id.toLowerCase()));
      const others = await this.store.list(`screenshot-refs/${participant}/${removed.ref}/`, "", 1);
      if (!others.keys.length) await this.store.remove(`images/${participant}/${removed.ref}.jpg`);
      deleted++;
    }
    if (deleted)
      await this.pool.query(
        "DELETE FROM breadcrumb_integrations.shares WHERE owner_id=$1 AND capture_id = ANY($2)",
        [owner, ids.map((id) => id.toLowerCase())],
      );
    return { deleted };
  }
  /** Prepares older uploads, then deletes up to 50 screenshots per call. */
  async removeAll(owner: string, participant: string) {
    if (!(await this.progress(participant)).done) {
      const progress = await this.reindex(participant);
      if (!progress.done) return { deleted: 0, more: true, checked: progress.checked };
    }
    const page = await this.list(participant, "", 50);
    const { deleted } = await this.remove(
      owner,
      participant,
      page.entries.map((entry) => entry.id),
    );
    return { deleted, more: Boolean(page.nextCursor) || !page.complete };
  }
  async share(owner: string, participant: string, input: unknown) {
    const value = z
      .object({ captureId: uuid, expiresInHours: z.number().int().min(1).max(168).default(24) })
      .strict()
      .safeParse(input);
    if (!value.success)
      throw new APIProblem(
        400,
        "invalid_share",
        "Choose a capture and an expiry between 1 and 168 hours.",
        "Send captureId and optional expiresInHours.",
      );
    const image = await this.capture(participant, value.data.captureId);
    if (!image.upload.payload.jpeg && !image.upload.payload.jpegRef) throw hidden();
    const id = randomBytes(16).toString("hex"),
      secret = randomBytes(32).toString("base64url"),
      hash = createHash("sha256").update(secret).digest("hex");
    // Bound active links per account; serialize creation using the existing owner row.
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query('SELECT id FROM breadcrumb_auth."user" WHERE id=$1 FOR UPDATE', [owner]);
      const count = await client.query(
        "SELECT count(*)::int AS n FROM breadcrumb_integrations.shares WHERE owner_id=$1 AND expires_at>now()",
        [owner],
      );
      if (count.rows[0].n >= 100)
        throw new APIProblem(
          429,
          "too_many_shares",
          "You have 100 active screenshot links.",
          "Revoke an existing link before creating another.",
        );
      const result = await client.query(
        "INSERT INTO breadcrumb_integrations.shares(id,secret_hash,owner_id,participant,capture_id,expires_at) VALUES($1,$2,$3,$4,$5,now()+$6*interval '1 hour') RETURNING expires_at",
        [
          id,
          hash,
          owner,
          participant,
          value.data.captureId.toLowerCase(),
          value.data.expiresInHours,
        ],
      );
      await client.query("COMMIT");
      return {
        id,
        token: `${id}.${secret}`,
        expiresAt: new Date(result.rows[0].expires_at).toISOString(),
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  async resolve(token: string) {
    if (!/^[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/.test(token)) throw hidden();
    const [id, secret] = token.split(".");
    const { rows } = await this.pool.query(
      "SELECT participant,capture_id FROM breadcrumb_integrations.shares WHERE id=$1 AND secret_hash=$2 AND expires_at>now()",
      [id, createHash("sha256").update(secret).digest("hex")],
    );
    if (!rows[0]) throw hidden();
    return rows[0] as { participant: string; capture_id: string };
  }
  async shared(token: string) {
    const row = await this.resolve(token);
    return this.image(row.participant, row.capture_id);
  }
  async shares(owner: string) {
    const { rows } = await this.pool.query(
      'SELECT id,capture_id AS "captureId",expires_at AS "expiresAt" FROM breadcrumb_integrations.shares WHERE owner_id=$1 AND expires_at>now() ORDER BY created_at DESC LIMIT 100',
      [owner],
    );
    return { entries: rows };
  }
  async revoke(owner: string, id: string) {
    await this.pool.query(
      "DELETE FROM breadcrumb_integrations.shares WHERE owner_id=$1 AND id=$2",
      [owner, id],
    );
  }
}
