import { test } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { MemoryStore } from "../lib/store";
import { Screenshots } from "../lib/screenshots";
import { Service, sha } from "../lib/service";

const root = "https://breadcrumb.example";
const identity = { id: sha("friend@example.com"), email: "friend@example.com" };
const token = "test-upload-token";
const image = Buffer.from([1, 2, 3]).toString("base64");
const ref = sha(Buffer.from([1, 2, 3]));
const id = (n: number) => `${String(n).padStart(8, "0")}-1234-4234-8234-123456789abc`;
const capture = (n: number, date: number, jpeg: string | null) => ({
  schemaVersion: 1,
  consent: true,
  record: { id: id(n), date, app: "Editor", bundleID: "example.editor", windowTitle: "Synthetic" },
  payload: { jpeg, tree: [] },
});
function fixture() {
  const store = new MemoryStore();
  const queries: unknown[][] = [];
  const pool = {
    query: async (...args: unknown[]) => {
      queries.push(args);
      return { rows: [] };
    },
  } as unknown as Pool;
  const service = new Service(
    store,
    { NODE_ENV: "test" as const, PUBLIC_URL: root, ALLOWED_EMAILS: identity.email },
    {
      session: async () => null,
      upload: async (req) =>
        req.headers.get("authorization") === "Bearer " + token ? identity : null,
    },
  );
  const ingest = (body: unknown) =>
    service.dispatch(
      new Request(root + "/v1/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify(body),
      }),
    );
  const status = (captures: unknown) =>
    service.dispatch(
      new Request(root + "/v1/screenshots/status", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ captures }),
      }),
    );
  return { store, queries, screenshots: new Screenshots(store, pool), ingest, status };
}

test("uploaded and attached screenshots are listed newest first", async () => {
  const { screenshots, ingest } = fixture();
  assert.equal((await ingest(capture(1, 100, image))).status, 201);
  assert.equal((await ingest(capture(2, 300, null))).status, 201);
  assert.equal((await ingest(capture(3, 200, null))).status, 201);
  // A clip upload attaches a screenshot to a capture that synced without one.
  assert.equal((await ingest(capture(3, 200, image))).status, 200);
  await screenshots.reindex(identity.id);
  const page = await screenshots.list(identity.id);
  assert.deepEqual(
    page.entries.map((entry) => entry.id),
    [id(3), id(1)],
  );
  assert.equal(page.entries[0].date, new Date((200 + 978307200) * 1000).toISOString());
  assert.equal(page.complete, true);
});

test("the scan finds screenshots synced before the index, including inline ones", async () => {
  const { store, screenshots } = fixture();
  const participant = identity.id;
  const put = (n: number, payload: Record<string, unknown>) =>
    store.create(
      `captures/${participant}/${id(n)}.json`,
      Buffer.from(
        JSON.stringify({
          participant,
          receivedAt: new Date().toISOString(),
          digest: "",
          upload: { ...capture(n, 100 + n, null), payload: { tree: [], ...payload } },
        }),
      ),
    );
  await store.create(`images/${participant}/${ref}.jpg`, Buffer.from([1, 2, 3]));
  await put(1, { jpeg: "", jpegRef: ref });
  await put(2, { jpeg: image });
  await put(3, { jpeg: "" });
  assert.equal((await screenshots.list(participant)).complete, false);
  const progress = await screenshots.reindex(participant);
  assert.deepEqual(progress, { cursor: "", checked: 3, done: true });
  const page = await screenshots.list(participant);
  assert.deepEqual(page.entries.map((entry) => entry.id).sort(), [id(1), id(2)]);
  // Inline pixels move to shared image storage, so they can be deleted like the rest.
  const moved = JSON.parse(
    Buffer.from((await store.get(`captures/${participant}/${id(2)}.json`))!).toString(),
  );
  assert.equal(moved.upload.payload.jpeg, "");
  assert.equal(moved.upload.payload.jpegRef, ref);
});

test("deleting keeps the capture and removes pixels once no capture uses them", async () => {
  const { store, screenshots, ingest, queries } = fixture();
  await ingest(capture(1, 100, image));
  await ingest(capture(2, 200, image));
  await screenshots.reindex(identity.id);
  assert.deepEqual(await screenshots.remove("owner", identity.id, [id(1)]), { deleted: 1 });
  assert.equal((await store.list("images/")).keys.length, 1, "the other capture still uses it");
  const kept = JSON.parse(
    Buffer.from((await store.get(`captures/${identity.id}/${id(1)}.json`))!).toString(),
  );
  assert.equal(kept.upload.record.app, "Editor");
  assert.equal(kept.upload.payload.jpegRef, undefined);
  assert.deepEqual(queries.at(-1)?.[1], ["owner", [id(1)]]);
  // Deleting twice is harmless.
  assert.deepEqual(await screenshots.remove("owner", identity.id, [id(1)]), { deleted: 0 });
  assert.deepEqual(await screenshots.removeAll("owner", identity.id), { deleted: 1, more: false });
  assert.equal((await store.list("images/")).keys.length, 0);
  assert.equal((await screenshots.list(identity.id)).entries.length, 0);
  await assert.rejects(screenshots.image(identity.id, id(2)));
  // The capture can still take a screenshot again from a later clip upload.
  assert.equal((await ingest(capture(2, 200, image))).status, 200);
  assert.equal((await screenshots.list(identity.id)).entries.length, 1);
});

test("the desktop app can tell which clip screenshots were deleted on the web", async () => {
  const { store, screenshots, ingest, status } = fixture();
  await ingest(capture(1, 100, image));
  await ingest(capture(2, 200, image));
  await ingest(capture(3, 300, null));
  const asked = [1, 2, 3].map((n) => ({ id: id(n), date: n * 100 }));
  const kept = async () => (await (await status(asked)).json()).kept.sort();
  assert.deepEqual(await kept(), [id(1), id(2)]);
  // Screenshots synced before the index are still found until the scan finishes.
  const entries = (await store.list(`screenshot-index/${identity.id}/`)).keys;
  await store.remove(entries[0]);
  assert.deepEqual(await kept(), [id(1), id(2)]);
  // Deleting waits for the scan, which could still find pixels shared with older captures.
  await assert.rejects(screenshots.remove("owner", identity.id, [id(1)]), /still being found/);
  await screenshots.reindex(identity.id);
  await screenshots.remove("owner", identity.id, [id(1)]);
  assert.deepEqual(await kept(), [id(2)]);
  await screenshots.remove("owner", identity.id, [id(2)]);
  assert.deepEqual(await kept(), []);
  // Once the scan is done, the index alone answers.
  await ingest(capture(2, 200, image));
  assert.deepEqual(await kept(), [id(2)]);
  await store.remove((await store.list(`screenshot-index/${identity.id}/`)).keys[0]);
  assert.deepEqual(await kept(), []);
  assert.equal((await status([{ id: "../x", date: 1 }])).status, 400);
  assert.equal((await status(Array.from({ length: 101 }, () => asked[0]))).status, 400);
});

test("delete all prepares an incomplete index and deletes every page without a separate scan", async () => {
  const { store, screenshots, ingest } = fixture();
  for (let n = 1; n <= 105; n++) await ingest(capture(n, n, image));
  // Include an older inline screenshot with no index or ref entry.
  await store.create(
    `captures/${identity.id}/${id(106)}.json`,
    Buffer.from(
      JSON.stringify({
        participant: identity.id,
        upload: capture(106, 106, image),
      }),
    ),
  );
  assert.deepEqual(await screenshots.removeAll("owner", identity.id), {
    deleted: 0,
    more: true,
    checked: 100,
  });
  assert.equal((await store.list("images/")).keys.length, 1);
  let deleted = 0;
  for (let calls = 0; ; calls++) {
    assert.ok(calls < 5, "deletion must finish");
    const result = await screenshots.removeAll("owner", identity.id);
    deleted += result.deleted;
    if (!result.more) break;
  }
  assert.equal(deleted, 106);
  assert.equal((await store.list("images/")).keys.length, 0);
  assert.equal((await screenshots.list(identity.id)).entries.length, 0);
  assert.equal(store.data.has(`captures/${identity.id}/${id(106)}.json`), true);
  assert.deepEqual(await screenshots.removeAll("owner", identity.id), { deleted: 0, more: false });
});

test("stale index entries can be deleted, far-future dates still list, and shares match any ID case", async () => {
  const { store, screenshots, ingest } = fixture();
  await ingest(capture(1, 100, image));
  // A date past 2286 used to make a key that sorted first and broke the whole list.
  await ingest(capture(2, 9_500_000_000, image));
  await screenshots.reindex(identity.id);
  const listed = await screenshots.list(identity.id);
  assert.deepEqual(listed.entries.map((entry) => entry.id).sort(), [id(1), id(2)]);
  // A scan racing a delete can leave an index entry for a capture without a screenshot.
  await screenshots.remove("owner", identity.id, [id(1)]);
  await store.create(
    `screenshot-index/${identity.id}/${String(9_999_999_999 - (100 + 978307200)).padStart(10, "0")}-${id(1)}`,
    new Uint8Array(),
  );
  assert.equal((await screenshots.list(identity.id)).entries.length, 2);
  await screenshots.remove("owner", identity.id, [id(1)]);
  assert.deepEqual(
    (await screenshots.list(identity.id)).entries.map((entry) => entry.id),
    [id(2)],
  );
});
