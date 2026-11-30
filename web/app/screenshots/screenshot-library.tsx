"use client";
import { useEffect, useMemo, useRef, useState } from "react";

type Shot = { id: string; date: string };
type Share = { id: string; captureId: string; expiresAt: string };
const PAGE = 60;
const quiet =
  "rounded-full border border-line bg-transparent px-3.5 py-1.5 text-[13px] font-medium text-secondary hover:bg-surface hover:text-ink disabled:opacity-40";
const danger =
  "rounded-full border border-line bg-transparent px-3.5 py-1.5 text-[13px] font-medium text-danger hover:bg-surface disabled:opacity-40";

async function call(path: string, method = "GET", body?: unknown, retries = 2): Promise<any> {
  const response = await fetch("/api/v1/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 429 && retries > 0) {
    // Long scans can reach the request limit; wait it out instead of stopping.
    const wait = Math.min(Number(response.headers.get("Retry-After")) || 5, 60);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    return call(path, method, body, retries - 1);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    throw Error(
      response.status === 401
        ? "Sign in to manage your screenshots."
        : (result.detail ?? "Could not complete this request. Please try again."),
    );
  return result;
}
const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const plural = (n: number) => `${n.toLocaleString()} screenshot${n === 1 ? "" : "s"}`;

export function ScreenshotLibrary() {
  const [shots, setShots] = useState<Shot[] | null>(null),
    [cursor, setCursor] = useState(""),
    [scanned, setScanned] = useState<number | null>(null),
    [shares, setShares] = useState<Share[] | null>(null),
    [selected, setSelected] = useState<Set<string>>(new Set()),
    [open, setOpen] = useState<string | null>(null),
    [hours, setHours] = useState("24"),
    [link, setLink] = useState(""),
    [busy, setBusy] = useState(false),
    [allPending, setAllPending] = useState(false),
    [status, setStatus] = useState(""),
    [error, setError] = useState("");
  const viewer = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const scanRequest = useRef<Promise<any> | null>(null);

  async function firstPage(version: number) {
    const page = await call(`screenshots?limit=${PAGE}`);
    if (generation.current !== version) return page.complete as boolean;
    setShots(page.entries);
    setCursor(page.nextCursor);
    return page.complete as boolean;
  }
  useEffect(() => {
    let active = true;
    const version = generation.current;
    const current = () => active && generation.current === version;
    (async () => {
      try {
        const complete = await firstPage(version);
        if (!current()) return;
        call("shares")
          .then((value) => current() && setShares(value.entries))
          .catch(() => current() && setShares([]));
        if (complete) return;
        // Screenshots synced before this page existed are found once, a page at a time.
        setScanned(0);
        for (;;) {
          scanRequest.current = call("screenshots/index", "POST", {});
          const progress = await scanRequest.current;
          if (!current()) return;
          setScanned(progress.checked);
          if (progress.done) break;
        }
        await firstPage(version);
        if (current()) setScanned(null);
      } catch (caught) {
        if (current()) setError(caught instanceof Error ? caught.message : String(caught));
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => {
    const result: { day: string; shots: Shot[] }[] = [];
    for (const shot of shots ?? []) {
      const label = day(shot.date);
      if (result.at(-1)?.day !== label) result.push({ day: label, shots: [] });
      result.at(-1)!.shots.push(shot);
    }
    return result;
  }, [shots]);
  const index = shots && open ? shots.findIndex((shot) => shot.id === open) : -1;
  const current = index >= 0 ? shots![index] : null;

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }
  function forget(ids: string[]) {
    const gone = new Set(ids);
    setShots((value) => value?.filter((shot) => !gone.has(shot.id)) ?? null);
    setSelected((value) => new Set([...value].filter((id) => !gone.has(id))));
    setShares((value) => value?.filter((share) => !gone.has(share.captureId)) ?? null);
  }
  async function remove(ids: string[]) {
    if (
      !ids.length ||
      !confirm(
        `Delete ${plural(ids.length)} from your account? The captures stay, and any share links for them stop working. Copies on your computer are not affected.`,
      )
    )
      return;
    await run(async () => {
      let deleted = 0;
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        deleted += (await call("screenshots/delete", "POST", { ids: chunk })).deleted;
        forget(chunk);
      }
      if (ids.includes(open ?? "")) close();
      setStatus(`Deleted ${plural(deleted)}.`);
    });
  }
  async function removeAll() {
    if (
      !confirm(
        "Delete every screenshot you uploaded? Your captures and time stay. Share links stop working. Copies on your computer are not affected.",
      )
    )
      return;
    // Hand the scan over to deletion and ignore gallery responses already in flight.
    generation.current++;
    setAllPending(true);
    setScanned(null);
    setStatus("Preparing to delete all screenshots…");
    await run(async () => {
      await scanRequest.current?.catch(() => {});
      let deleted = 0;
      for (;;) {
        const result = await call("screenshots/delete", "POST", { all: true });
        deleted += result.deleted;
        setStatus(
          result.checked !== undefined
            ? `Preparing to delete all screenshots… ${result.checked.toLocaleString()} captures checked.`
            : `Deleting… ${plural(deleted)} so far.`,
        );
        if (!result.more) break;
      }
      setShots([]);
      setCursor("");
      setSelected(new Set());
      setShares((value) => (value ? [] : value));
      close();
      setAllPending(false);
      setStatus(`Deleted ${plural(deleted)}.`);
    });
  }
  function show(id: string) {
    setOpen(id);
    setLink("");
    if (!viewer.current?.open) viewer.current?.showModal();
  }
  function close() {
    viewer.current?.close();
    setOpen(null);
  }
  function toggle(ids: string[], on: boolean) {
    setSelected((value) => {
      const next = new Set(value);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return (
    <div className="pb-16">
      <div className="sticky top-0 z-10 -mx-2 mb-1 flex flex-wrap items-center gap-2 bg-bg/90 px-2 py-3 backdrop-blur">
        <span className="mr-auto text-sm text-secondary">
          {shots === null
            ? "Loading…"
            : selected.size
              ? `${plural(selected.size)} selected`
              : shots.length
                ? `${plural(shots.length)}${cursor ? "+" : ""}`
                : "No screenshots"}
        </span>
        {selected.size > 0 && (
          <>
            <button className={quiet} disabled={busy} onClick={() => setSelected(new Set())}>
              Clear selection
            </button>
            <button
              className={danger}
              disabled={busy || scanned !== null}
              onClick={() => void remove([...selected])}
            >
              Delete selected
            </button>
          </>
        )}
        {(shots === null || !!shots.length || scanned !== null || allPending) && (
          <button className={danger} disabled={busy} onClick={() => void removeAll()}>
            Delete all screenshots
          </button>
        )}
      </div>
      <p className="mb-4 min-h-5 text-sm text-muted" role="status">
        {scanned !== null
          ? `Looking for screenshots synced earlier… ${scanned.toLocaleString()} captures checked.`
          : error || status}
      </p>

      {shots === null ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-hidden="true">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="aspect-[16/10] animate-pulse rounded-xl bg-surface" />
          ))}
        </div>
      ) : shots.length === 0 && scanned === null ? (
        <section className="rounded-[18px] bg-surface p-7">
          <h2 className="m-0 text-lg font-semibold">No uploaded screenshots</h2>
          <p className="mt-2 max-w-[520px] text-sm leading-relaxed text-muted">
            Sync never uploads screenshots on its own. To share some, open History in the desktop
            app, save a time range as a clip, and choose to upload its screenshots.
          </p>
        </section>
      ) : (
        groups.map((group) => {
          const ids = group.shots.map((shot) => shot.id);
          const all = ids.every((id) => selected.has(id));
          return (
            <section key={group.day} className="mb-9" aria-label={group.day}>
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="m-0 text-[15px] font-semibold">{group.day}</h2>
                <button
                  className="bg-transparent p-0 text-[13px] font-medium text-muted hover:bg-transparent hover:text-ink"
                  onClick={() => toggle(ids, !all)}
                >
                  {all ? "Clear day" : "Select day"}
                </button>
              </div>
              <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-3 md:grid-cols-4">
                {group.shots.map((shot) => {
                  const on = selected.has(shot.id);
                  return (
                    <li
                      key={shot.id}
                      className={`group relative overflow-hidden rounded-xl border bg-preview ${on ? "border-accent" : "border-line"}`}
                    >
                      <button
                        className="block w-full rounded-none bg-transparent p-0 hover:bg-transparent"
                        onClick={() => show(shot.id)}
                        aria-label={`Open screenshot from ${time(shot.date)}`}
                      >
                        <img
                          className="block aspect-[16/10] w-full object-cover"
                          src={`/api/v1/screenshots/${shot.id}/image`}
                          alt=""
                          loading="lazy"
                          decoding="async"
                        />
                      </button>
                      <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-xs text-secondary">
                        <span>{time(shot.date)}</span>
                        {shares?.some((share) => share.captureId === shot.id) && (
                          <span className="text-crumb-strong">Shared</span>
                        )}
                      </div>
                      <label className="absolute top-2 left-2 flex size-7 cursor-pointer items-center justify-center rounded-full bg-bg/80">
                        <input
                          type="checkbox"
                          className="m-0 size-4 p-0 accent-[var(--accent)]"
                          checked={on}
                          onChange={(event) => toggle([shot.id], event.target.checked)}
                          aria-label={`Select screenshot from ${time(shot.date)}`}
                        />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
      {cursor && (
        <button
          className={quiet}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const page = await call(
                `screenshots?limit=${PAGE}&cursor=${encodeURIComponent(cursor)}`,
              );
              setShots((value) => [...(value ?? []), ...page.entries]);
              setCursor(page.nextCursor);
            })
          }
        >
          Show more
        </button>
      )}

      {!!shares?.length && (
        <section className="mt-12 border-t border-line pt-8">
          <h2 className="m-0 text-lg font-semibold">Active share links</h2>
          <p className="mt-1 text-sm text-muted">
            Anyone with a link can view that one screenshot until it expires or you revoke it.
          </p>
          <ul className="mt-4 list-none p-0">
            {shares.map((share) => {
              const shot = shots?.find((item) => item.id === share.captureId);
              return (
                <li
                  key={share.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 text-sm"
                >
                  <span>
                    {shot ? `${day(shot.date)}, ${time(shot.date)}` : "Screenshot"}
                    <span className="text-muted">
                      {" "}
                      · expires {new Date(share.expiresAt).toLocaleString()}
                    </span>
                  </span>
                  <button
                    className={quiet}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await call("shares", "DELETE", { id: share.id });
                        setShares((value) => value?.filter((item) => item.id !== share.id) ?? null);
                        setLink("");
                      })
                    }
                  >
                    Revoke link
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <dialog
        ref={viewer}
        onClose={() => setOpen(null)}
        onKeyDown={(event) => {
          if (!shots || index < 0) return;
          if (event.key === "ArrowLeft" && index > 0) show(shots[index - 1].id);
          if (event.key === "ArrowRight" && index < shots.length - 1) show(shots[index + 1].id);
        }}
        className="m-auto w-[min(1100px,calc(100vw-32px))] max-w-none rounded-[18px] border border-frame bg-bg p-0 text-ink backdrop:bg-black/70"
        aria-label="Screenshot"
      >
        {current && (
          <div>
            <div className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="text-sm">
                {day(current.date)}, {time(current.date)}
              </span>
              <div className="flex gap-1.5">
                <button
                  className={quiet}
                  disabled={index <= 0}
                  onClick={() => show(shots![index - 1].id)}
                  aria-label="Previous screenshot"
                >
                  ←
                </button>
                <button
                  className={quiet}
                  disabled={index >= shots!.length - 1}
                  onClick={() => show(shots![index + 1].id)}
                  aria-label="Next screenshot"
                >
                  →
                </button>
                <button className={quiet} onClick={close}>
                  Close
                </button>
              </div>
            </div>
            <img
              className="block max-h-[70vh] w-full bg-preview object-contain"
              src={`/api/v1/screenshots/${current.id}/image`}
              alt="Your uploaded screenshot. Check what it shows before sharing it."
            />
            <div className="flex flex-wrap items-center gap-2 px-5 py-4">
              <label className="flex items-center gap-2 text-sm text-secondary">
                Link expires after
                <select
                  className="w-auto"
                  value={hours}
                  onChange={(event) => setHours(event.target.value)}
                >
                  <option value="1">1 hour</option>
                  <option value="24">24 hours</option>
                  <option value="168">7 days</option>
                </select>
              </label>
              <button
                className="rounded-full px-4 py-1.5 text-[13px]"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const share = await call("shares", "POST", {
                      captureId: current.id,
                      expiresInHours: Number(hours),
                    });
                    setLink(share.url);
                    setShares((value) => [
                      { id: share.id, captureId: current.id, expiresAt: share.expiresAt },
                      ...(value ?? []),
                    ]);
                  })
                }
              >
                Create share link
              </button>
              <button
                className={`${danger} ml-auto`}
                disabled={busy}
                onClick={() => void remove([current.id])}
              >
                Delete screenshot
              </button>
              {link && (
                <div className="flex w-full items-center gap-2">
                  <input
                    aria-label="Screenshot share link"
                    readOnly
                    value={link}
                    onFocus={(event) => event.target.select()}
                  />
                  <button
                    className={quiet}
                    onClick={() =>
                      void run(async () => {
                        await navigator.clipboard.writeText(link);
                        setStatus("Link copied.");
                      })
                    }
                  >
                    Copy
                  </button>
                </div>
              )}
              {error && <p className="m-0 w-full text-sm text-danger">{error}</p>}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
