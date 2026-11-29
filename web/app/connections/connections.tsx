"use client";
import { useEffect, useState } from "react";
import { permissionLabels } from "../../lib/permissions";
type Connection = {
  id: string;
  name: string;
  clientId: string;
  scopes: string[];
  device?: { name: string; platform: string; version: string } | null;
  lastUsed?: string | null;
};
const SYNC_SCOPES = ["captures:sync", "agents:sync"];
const isDevice = (c: Connection) =>
  Boolean(c.device) || c.scopes.some((scope) => SYNC_SCOPES.includes(scope));
const platformNames: Record<string, string> = {
  "darwin-arm64": "macOS · Apple silicon",
  "darwin-amd64": "macOS · Intel",
  "windows-amd64": "Windows",
  "windows-arm64": "Windows on Arm",
};
function platformName(platform: string) {
  if (platformNames[platform]) return platformNames[platform];
  const os = platform.split("-")[0];
  return { darwin: "macOS", windows: "Windows", linux: "Linux" }[os] ?? platform;
}
/** Desktop clients renew their five-minute access tokens while they run. */
const ONLINE_MS = 10 * 60_000;
function lastSeen(iso: string | null | undefined, now: number) {
  if (!iso) return { online: false, label: "Not used yet" };
  const ago = now - Date.parse(iso);
  if (ago < ONLINE_MS) return { online: true, label: "Online" };
  const format = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const minutes = Math.round(ago / 60_000),
    hours = Math.round(ago / 3_600_000),
    days = Math.round(ago / 86_400_000);
  const when =
    minutes < 60
      ? format.format(-minutes, "minute")
      : hours < 48
        ? format.format(-hours, "hour")
        : days < 60
          ? format.format(-days, "day")
          : new Date(iso).toLocaleDateString();
  return { online: false, label: "Last used " + when };
}
// `connections-panel` and `connection-row` are kept as hooks for the browser tests.
const panel =
  "connections-panel mb-5 rounded-[10px] border border-line p-[22px] narrow:p-4 [&_li]:text-[13px] [&_li]:text-muted [&_p]:text-[13px] [&_p]:text-muted";
const online =
  "text-ink before:mr-1.5 before:inline-block before:size-[7px] before:rounded-full before:bg-[#2f9e5b] before:align-[1px]";
const heading = "mt-0 text-[18px] font-medium";
const recent = (a: Connection, b: Connection) =>
  (b.lastUsed ? Date.parse(b.lastUsed) : 0) - (a.lastUsed ? Date.parse(a.lastUsed) : 0);
async function call(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api/v1/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw Error(
      response.status === 401
        ? "Sign in to manage connections."
        : (result.detail ?? "Could not complete this request."),
    );
  return result;
}
export function Connections() {
  const [connections, setConnections] = useState<Connection[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    call("connections")
      .then((grants) => {
        if (active) setConnections(grants.entries);
      })
      .catch((e) => {
        if (active) {
          setError(e.message);
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed.");
    } finally {
      setBusy(false);
    }
  }
  const now = Date.now(),
    sorted = connections && [...connections].sort(recent),
    devices = sorted?.filter(isDevice) ?? null,
    apps = sorted?.filter((c) => !isDevice(c)) ?? null;
  function connectionList(list: Connection[] | null, empty: string, expected: "row" | "line") {
    if (list === null)
      return failed ? (
        <p>Connections couldn’t be loaded.</p>
      ) : expected === "row" ? (
        // Most people have one device: the placeholder lays out exactly like one row.
        <div
          className="flex items-start justify-between gap-4 border-t border-line py-3.5 narrow:flex-wrap"
          aria-hidden="true"
        >
          <div className="min-w-0">
            <h3 className="m-0 text-[15px] font-medium">
              <span className="skeleton text-transparent">Breadcrumb laptop</span>
            </h3>
            <p className="mt-1 mb-0 flex flex-wrap gap-x-3.5 gap-y-1">
              {/* Typical labels; the first leaves room for the online dot. */}
              {["Online", "macOS · Apple silicon", "v0.2.14"].map((text, index) => (
                <span
                  key={text}
                  className={`skeleton text-transparent ${index ? "" : "pl-[13px]"}`}
                >
                  {text}
                </span>
              ))}
            </p>
            <p className="mt-1.5 mb-0 text-[13px]">
              <span className="skeleton text-transparent">3 permissions</span>
            </p>
          </div>
          <button className="quiet invisible shrink-0" tabIndex={-1} disabled>
            Disconnect
          </button>
        </div>
      ) : (
        <p aria-hidden="true">
          <span className="skeleton text-transparent">No apps connected yet.</span>
        </p>
      );
    if (!list.length) return <p>{empty}</p>;
    return list.map((app) => {
      const seen = lastSeen(app.lastUsed, now),
        details = app.device
          ? [platformName(app.device.platform), app.device.version && "v" + app.device.version]
          : [isDevice(app) ? "Device name not reported" : null];
      return (
        <article
          key={app.id}
          className="connection-row flex items-start justify-between gap-4 border-t border-line py-3.5 narrow:flex-wrap"
        >
          <div className="min-w-0">
            <h3 className="m-0 text-[15px] font-medium">{app.device?.name ?? app.name}</h3>
            <p className="mt-1 mb-0 flex flex-wrap gap-x-3.5 gap-y-1">
              <span className={seen.online ? online : undefined}>{seen.label}</span>
              {details.filter(Boolean).map((detail) => (
                <span key={detail as string}>{detail}</span>
              ))}
            </p>
            <details className="mt-1.5 text-[13px] text-muted">
              <summary className="w-fit cursor-pointer">
                {app.scopes.length} {app.scopes.length === 1 ? "permission" : "permissions"}
              </summary>
              <ul className="mt-1.5 mb-0 pl-[18px]">
                {app.scopes.map((scope) => (
                  <li key={scope}>{permissionLabels[scope] ?? scope}</li>
                ))}
              </ul>
            </details>
          </div>
          <button
            className="quiet shrink-0"
            disabled={busy}
            onClick={() =>
              void action(async () => {
                await call("connections", "DELETE", { id: app.id });
                setConnections((current) => current?.filter((c) => c.id !== app.id) ?? null);
              })
            }
          >
            Disconnect
          </button>
        </article>
      );
    });
  }
  return (
    <>
      <p className="min-h-7 text-danger" role="status">
        {error}
      </p>
      <section className={panel}>
        <h2 className={heading}>Devices</h2>
        <p>Computers running Breadcrumb Desktop. Each device keeps one connection.</p>
        {connectionList(devices, "No devices connected yet.", "row")}
      </section>
      <section className={panel}>
        <h2 className={heading}>Connected apps</h2>
        <p>
          Disconnecting stops API and MCP access immediately. App names are supplied by their
          developers.
        </p>
        {connectionList(apps, "No apps connected yet.", "line")}
      </section>
      <section className={panel}>
        <h2 className={heading}>Screenshots</h2>
        <p>
          View, share and delete the screenshots you uploaded from saved clips in the desktop app.
        </p>
        <a href="/screenshots">Manage screenshots →</a>
      </section>
    </>
  );
}
