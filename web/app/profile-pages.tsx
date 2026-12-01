"use client";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import type { Profile, PublicProfile as ProfileView } from "../lib/profiles";
import type { ProfileStats } from "../lib/leaderboards";
import { appSeed, type AppEntry } from "../lib/apps";
import { duration } from "../lib/insights";
import { AppIcon } from "./app-icon";
import { AgentSharing } from "./agent-sharing";
import { ProfileAgentStats } from "./profile-agent-stats";
import { SiteHeader } from "./site-header";

class ProfileError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
async function request(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : "PATCH",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const value = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ProfileError(
      value.error || "Could not load this profile. Please try again.",
      response.status,
    );
  return value;
}
function Shell({ children, signedIn }: { children: ReactNode; signedIn: boolean }) {
  return (
    <main className="portal max-w-[1200px]">
      <SiteHeader signedIn={signedIn} />
      {children}
      <footer>
        <a href="https://github.com/hackclub/breadcrumb" target="_blank" rel="noreferrer">
          Source ↗
        </a>
      </footer>
    </main>
  );
}
const empty = {
  username: "",
  displayName: "",
  bio: "",
  visibility: "public" as "public" | "private",
  shareApps: false,
  apps: [] as string[],
  avatarMode: "none" as "none" | "gravatar" | "upload",
  githubUrl: "",
  websiteUrl: "",
};
// Repeated pieces of the profile pages.
const pageHeading = "m-0 mb-[9px] text-[36px] leading-[1.1] font-semibold tracking-[-0.02em]",
  section = "border-t border-line py-[26px]",
  sectionHeading = "m-0 text-[15px] font-medium",
  help = "mx-0 mt-[9px] mb-0 text-[11px] leading-[1.7] text-muted",
  optional = "muted ml-1 font-normal",
  card = "public-profile-card rounded-2xl border border-line p-7 max-[480px]:p-[22px]",
  avatarAction =
    "m-0 px-2 py-[7px] text-[12px] whitespace-nowrap max-[480px]:px-[3px] max-[480px]:text-[11px]",
  publicNote = "mx-0 my-[18px] text-[11px] leading-[1.7] text-muted";
const valid = (username: string) => /^[a-z0-9][a-z0-9_]{2,23}$/.test(username);

function Avatar({ name, source }: { name: string; source?: string | null }) {
  const [failed, setFailed] = useState("");
  const safe =
    source &&
    (source.startsWith("blob:") ||
      /^\/api\/profiles?(?:\/[a-z0-9_]+)?\/avatar(?:\?|$)/.test(source));
  return (
    <span className="profile-avatar relative inline-flex size-[72px] flex-[0_0_72px] items-center justify-center overflow-hidden rounded-full border border-line bg-raised text-[24px] font-medium text-secondary group-aria-busy/form:text-transparent">
      <svg
        className="profile-avatar-fallback"
        width="32"
        height="32"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        aria-hidden="true"
      >
        <circle cx="12" cy="8" r="4" />
        <path d="M4 22v-2a8 8 0 0 1 16 0v2" />
      </svg>
      {safe && source !== failed && (
        <img
          className="absolute inset-0 size-full rounded-[inherit] object-cover"
          src={source!}
          width="72"
          height="72"
          alt={`${name || "Your"} profile picture`}
          onError={() => setFailed(source!)}
        />
      )}
    </span>
  );
}
function ProfileLink({ url, kind }: { url?: string; kind: "github" | "website" }) {
  let href: URL;
  try {
    href = new URL(url || "");
  } catch {
    return null;
  }
  if (
    href.protocol !== "https:" ||
    href.username ||
    href.password ||
    (kind === "github" && href.hostname !== "github.com")
  )
    return null;
  return (
    <a
      href={href.href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex max-w-full items-center gap-[7px] rounded-md border border-line px-2.5 py-[7px] text-[12px] text-secondary hover:bg-[var(--hover)] hover:text-ink"
      aria-label={`${kind === "github" ? "GitHub profile" : "Personal website"} (opens in a new tab)`}
    >
      <svg
        className="shrink-0"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {kind === "github" ? (
          <>
            <path d="M9 19c-5 1-5-3-7-3m14 6v-4a3.5 3.5 0 0 0-1-2.5c3.3-.4 6.8-1.6 6.8-7A5.4 5.4 0 0 0 20.3 5c.2-.9.1-1.9-.3-2.8 0 0-1.2-.4-4 1.5a13.6 13.6 0 0 0-7 0C6.2 1.8 5 2.2 5 2.2A6.8 6.8 0 0 0 4.7 5 5.4 5.4 0 0 0 3.2 8.5c0 5.4 3.5 6.6 6.8 7A3.5 3.5 0 0 0 9 18v4" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <ellipse cx="12" cy="12" rx="4" ry="9" />
            <path d="M3 12h18" />
          </>
        )}
      </svg>
      <span className="truncate">{kind === "github" ? "GitHub" : href.hostname}</span>
      <span className="shrink-0" aria-hidden="true">
        ↗
      </span>
    </a>
  );
}

export function ProfileSettings({
  initialSignedIn = true,
  initialProfile,
  initialCatalog = appSeed,
  stats = null,
}: {
  initialSignedIn?: boolean;
  initialProfile?: Profile | null;
  initialCatalog?: AppEntry[];
  stats?: ProfileStats | null;
}) {
  const [profile, setProfile] = useState<Profile | null>(initialProfile ?? null),
    [draft, setDraft] = useState(initialProfile ? { ...empty, ...initialProfile } : empty),
    [loading, setLoading] = useState(initialProfile === undefined),
    [editing, setEditing] = useState(false),
    [unauthorized, setUnauthorized] = useState(!initialSignedIn),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0),
    [availability, setAvailability] = useState({ state: "idle", message: "" }),
    [uploading, setUploading] = useState(false),
    [progress, setProgress] = useState(0),
    [avatarMessage, setAvatarMessage] = useState(""),
    [avatarFailed, setAvatarFailed] = useState(false),
    [preview, setPreview] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null),
    transfer = useRef<XMLHttpRequest | null>(null);
  useEffect(
    () => () => {
      transfer.current?.abort();
    },
    [],
  );
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(() => {
    if (!initialSignedIn) {
      setLoading(false);
      return;
    }
    if (initialProfile !== undefined && retry === 0) return;
    let active = true;
    setLoading(true);
    setMessage("");
    setFailed(false);
    request("/api/profile")
      .then((value) => {
        if (!active) return;
        setProfile(value.profile);
        if (value.profile)
          window.history.replaceState(window.history.state, "", `/@${value.profile.username}`);
        setDraft(value.profile ? { ...empty, ...value.profile } : empty);
        setUnauthorized(false);
      })
      .catch((error) => {
        if (!active) return;
        setUnauthorized(error instanceof ProfileError && error.status === 401);
        setMessage(error instanceof Error ? error.message : "Could not load your profile.");
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [retry, initialProfile, initialSignedIn]);
  useEffect(() => {
    if (editing) document.getElementById("profile-name")?.focus({ preventScroll: true });
  }, [editing]);
  useEffect(() => {
    if (loading || profile || !valid(draft.username)) {
      setAvailability({ state: "idle", message: "" });
      return;
    }
    const controller = new AbortController();
    setAvailability({ state: "checking", message: "Checking availability…" });
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/profile/availability?username=${encodeURIComponent(draft.username)}`,
          { signal: controller.signal, cache: "no-store" },
        );
        const value = await response.json();
        if (!response.ok) {
          if (!controller.signal.aborted)
            setAvailability({
              state: response.status === 400 ? "invalid" : "error",
              message:
                response.status === 400
                  ? "That username is reserved."
                  : response.status === 429
                    ? "Please wait a minute and try again."
                    : "Availability could not be checked. Try saving.",
            });
          return;
        }
        if (!controller.signal.aborted)
          setAvailability({
            state: value.available ? "available" : "taken",
            message: value.available
              ? "Available to reserve"
              : "This username is already reserved.",
          });
      } catch (error) {
        if (!controller.signal.aborted)
          setAvailability({
            state: "error",
            message:
              error instanceof Error ? error.message : "Saving will check availability again.",
          });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draft.username, loading, profile]);
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const value = await request("/api/profile", {
        username: draft.username,
        displayName: draft.displayName,
        bio: draft.bio,
        visibility: draft.visibility,
        githubUrl: draft.githubUrl,
        websiteUrl: draft.websiteUrl,
        ...(draft.avatarMode !== "upload" ? { avatarMode: draft.avatarMode } : {}),
      });
      setProfile(value.profile);
      setDraft({ ...empty, ...value.profile });
      setMessage(profile ? "Profile saved." : "Your username is reserved.");
      setEditing(false);
      setPreview(null);
      window.history.replaceState(window.history.state, "", `/@${value.profile.username}`);
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : "Could not save your profile.");
      if (error instanceof ProfileError && error.status === 409)
        setAvailability({ state: "taken", message: "This username is already reserved." });
    } finally {
      setBusy(false);
    }
  }
  async function upload(file?: File) {
    if (!file) return;
    setAvatarMessage("");
    setAvatarFailed(false);
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 2 * 1024 * 1024 ||
      !file.size
    ) {
      setAvatarFailed(true);
      setAvatarMessage("Choose a JPG, PNG, or WebP image up to 2 MiB.");
      return;
    }
    setPreview(URL.createObjectURL(file));
    setUploading(true);
    setProgress(0);
    try {
      const value = await new Promise<{ profile: Profile }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        transfer.current = xhr;
        xhr.open("POST", "/api/profile/avatar");
        xhr.responseType = "json";
        xhr.timeout = 60000;
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100));
        };
        xhr.upload.onload = () => setProgress(100);
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve(xhr.response)
            : reject(
                new Error(
                  xhr.response?.error || "Could not upload this picture. Please try again.",
                ),
              );
        xhr.onerror = () => reject(new Error("Upload interrupted. Please try again."));
        xhr.ontimeout = () => reject(new Error("Upload took too long. Please try again."));
        xhr.onabort = () => reject(new Error("Upload cancelled."));
        const body = new FormData();
        body.append("avatar", file);
        xhr.send(body);
      });
      setProfile(value.profile);
      setDraft((current) => ({ ...current, avatarMode: value.profile.avatarMode }));
      setAvatarMessage("Picture uploaded. Other profile edits are saved separately.");
    } catch (error) {
      setPreview(null);
      setAvatarFailed(true);
      setAvatarMessage(error instanceof Error ? error.message : "Could not upload your picture.");
    } finally {
      transfer.current = null;
      setUploading(false);
    }
  }
  async function removeAvatar() {
    setUploading(true);
    setAvatarMessage("Removing picture…");
    setProgress(0);
    setAvatarFailed(false);
    try {
      const response = await fetch("/api/profile/avatar", {
        method: "DELETE",
        credentials: "same-origin",
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error || "Could not remove your picture.");
      setProfile(value.profile);
      setDraft((current) => ({ ...current, avatarMode: "none" }));
      setPreview(null);
      setAvatarMessage("Profile picture removed.");
    } catch (error) {
      setAvatarFailed(true);
      setAvatarMessage(error instanceof Error ? error.message : "Could not remove your picture.");
    } finally {
      setUploading(false);
    }
  }
  const editor = (
    <form onSubmit={save} aria-busy={loading} className="profile-form group/form">
      <fieldset
        className="m-0 min-w-0 border-0 p-0"
        disabled={loading || busy || uploading || (failed && !profile && !draft.username)}
      >
        <section className={section}>
          <h2 className={sectionHeading}>Your name</h2>
          <label htmlFor="profile-username">Username</label>
          <div className="flex items-center rounded-md border border-line bg-surface pl-3">
            <span className="text-muted" aria-hidden="true">
              @
            </span>
            <input
              className="border-0 bg-transparent"
              id="profile-username"
              name="username"
              autoComplete="username"
              spellCheck={false}
              required
              minLength={3}
              maxLength={24}
              pattern="[a-z0-9][a-z0-9_]{2,23}"
              value={draft.username}
              readOnly={Boolean(profile)}
              onChange={(event) =>
                setDraft({ ...draft, username: event.target.value.toLowerCase() })
              }
              aria-describedby="username-help username-status"
              aria-invalid={
                availability.state === "taken" || availability.state === "invalid" || undefined
              }
              placeholder={loading ? "Loading…" : "your_name"}
            />
          </div>
          <p id="username-help" className={`${help} h-14 overflow-auto`}>
            {profile
              ? "Reserved to this account. Your username cannot be changed."
              : "3–24 lowercase letters, numbers, or underscores, starting with a letter or number. Reservations stay with your account."}
          </p>
          <p
            id="username-status"
            className={`mx-0 mt-[7px] mb-0 min-h-5 text-[11px] [&>a]:underline [&>a]:underline-offset-3 ${
              availability.state === "available"
                ? "text-positive"
                : availability.state === "taken" || availability.state === "invalid"
                  ? "text-danger"
                  : "text-muted"
            }`}
            role="status"
          >
            {loading ? (
              <span className="skeleton skeleton-caption" />
            ) : profile ? (
              <a href={`/@${profile.username}`}>View your profile ↗</a>
            ) : (
              availability.message || "\u00a0"
            )}
          </p>
          <label htmlFor="profile-name">
            Display name <span className={optional}>optional</span>
          </label>
          <input
            id="profile-name"
            name="displayName"
            autoComplete="nickname"
            maxLength={60}
            value={draft.displayName}
            onChange={(event) => setDraft({ ...draft, displayName: event.target.value })}
            placeholder="What should people call you?"
          />
          <label htmlFor="profile-bio">
            A little about you <span className={optional}>optional</span>
          </label>
          <textarea
            className="min-h-[88px] w-full resize-y rounded-md border border-line bg-surface px-[11px] py-2.5 [font:inherit] text-ink focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
            id="profile-bio"
            name="bio"
            maxLength={280}
            rows={3}
            value={draft.bio}
            onChange={(event) => setDraft({ ...draft, bio: event.target.value })}
            placeholder="What are you making or exploring?"
          />
        </section>
        <section className={section}>
          <h2 className={sectionHeading}>Profile picture</h2>
          <div className="mt-[18px] flex items-center gap-[18px]">
            <Avatar
              name={draft.displayName || draft.username}
              source={
                draft.avatarMode === "upload" && preview
                  ? preview
                  : draft.avatarMode === profile?.avatarMode
                    ? profile?.avatarURL
                    : null
              }
            />
            <div className="min-w-0 flex-1">
              <label htmlFor="profile-avatar-mode" className="sr-only">
                Profile picture source
              </label>
              <select
                className="w-full py-[9px] pr-[30px] pl-[13px] text-[13px]"
                id="profile-avatar-mode"
                value={draft.avatarMode}
                disabled={!profile}
                onChange={(event) => {
                  setDraft({
                    ...draft,
                    avatarMode: event.target.value as typeof draft.avatarMode,
                  });
                  setPreview(null);
                  setAvatarMessage("");
                  setAvatarFailed(false);
                }}
              >
                <option value="none">Default icon</option>
                <option value="gravatar">Gravatar (opt in)</option>
                <option value="upload">Upload an image</option>
              </select>
              <div className="mt-2 flex flex-wrap gap-[7px] max-[480px]:gap-[3px]">
                <button
                  type="button"
                  className={`quiet ${avatarAction}`}
                  disabled={!profile || draft.avatarMode !== "upload"}
                  onClick={() => fileInput.current?.click()}
                >
                  Choose image
                </button>
                <button
                  type="button"
                  className={`quiet ${avatarAction}`}
                  disabled={!profile || profile.avatarMode === "none"}
                  onClick={() => void removeAvatar()}
                >
                  Remove picture
                </button>
              </div>
              <input
                ref={fileInput}
                type="file"
                className="sr-only"
                tabIndex={-1}
                accept="image/jpeg,image/png,image/webp"
                aria-label="Upload profile picture"
                disabled={!profile || draft.avatarMode !== "upload"}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  void upload(file);
                }}
              />
            </div>
          </div>
          <p className={help}>
            JPG, PNG, or WebP up to 2 MiB, saved as soon as you choose it. Gravatar sees a hash of
            your email only if you pick it. Your email is never shown.
          </p>
          <div
            className="mt-3.5 h-[3px] overflow-hidden rounded-[2px] bg-[var(--track)]"
            role={uploading ? "progressbar" : undefined}
            aria-label="Updating profile picture"
            aria-valuemin={uploading ? 0 : undefined}
            aria-valuemax={uploading ? 100 : undefined}
            aria-valuenow={uploading ? progress : undefined}
            aria-hidden={!uploading}
            style={{ visibility: uploading ? "visible" : "hidden" }}
          >
            <span
              className="block size-full origin-left bg-accent [transition:transform_120ms_linear]"
              style={{ transform: `scaleX(${progress / 100})` }}
            />
          </div>
          <p
            className={`profile-avatar-feedback mx-0 mt-2 mb-0 h-[58px] overflow-auto text-[12px] leading-[1.6] ${avatarFailed ? "text-danger" : "text-muted"}`}
            role={avatarFailed ? "alert" : "status"}
          >
            {uploading
              ? avatarMessage ||
                (progress === 100 ? "Processing picture…" : `Uploading… ${progress}%`)
              : avatarMessage ||
                (!profile
                  ? "Reserve a username first to choose a picture."
                  : draft.avatarMode === "upload" && profile.avatarMode !== "upload"
                    ? "Choose an image to finish selecting Upload."
                    : draft.avatarMode !== profile.avatarMode
                      ? "Save your profile to apply this picture source."
                      : "\u00a0")}
          </p>
        </section>
        <section className={section}>
          <h2 className={sectionHeading}>Links</h2>
          <p className={help}>Optional links appear only when your profile is public.</p>
          <label htmlFor="profile-github">GitHub</label>
          <input
            id="profile-github"
            name="githubUrl"
            type="url"
            inputMode="url"
            autoComplete="url"
            pattern="https://.*"
            maxLength={300}
            value={draft.githubUrl}
            onChange={(event) => setDraft({ ...draft, githubUrl: event.target.value })}
            placeholder="https://github.com/yourname"
          />
          <label htmlFor="profile-website">Personal website</label>
          <input
            id="profile-website"
            name="websiteUrl"
            type="url"
            inputMode="url"
            autoComplete="url"
            pattern="https://.*"
            maxLength={300}
            value={draft.websiteUrl}
            onChange={(event) => setDraft({ ...draft, websiteUrl: event.target.value })}
            placeholder="https://example.com"
          />
        </section>
        <section className={section}>
          <label className="my-[22px] flex items-center justify-between gap-5 text-[13px]">
            <span>
              Public profile
              <small className="mt-1 block max-w-[440px] text-[11px] leading-[1.7] font-normal text-muted">
                Shows your name, picture, bio, and links, plus the time and apps you share on the
                leaderboard. Screenshots and window titles never appear. Turning it off keeps your
                username.
              </small>
            </span>
            <input
              className="m-0 size-4 shrink-0 accent-accent"
              type="checkbox"
              role="switch"
              checked={draft.visibility === "public"}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  visibility: event.target.checked ? "public" : "private",
                })
              }
            />
          </label>
        </section>
      </fieldset>
      <div className="profile-save-row flex items-center gap-[15px] border-t border-line pt-[23px] max-[480px]:flex-col max-[480px]:items-start max-[480px]:gap-2.5">
        <button
          className="m-0 min-w-[150px]"
          disabled={
            loading ||
            busy ||
            uploading ||
            (draft.avatarMode === "upload" && profile?.avatarMode !== "upload") ||
            (failed && !profile && !draft.username) ||
            !valid(draft.username) ||
            availability.state === "taken" ||
            availability.state === "invalid" ||
            availability.state === "checking"
          }
        >
          {busy ? "Saving…" : profile ? "Save profile" : "Reserve username"}
        </button>
        <span className="muted text-[11px] max-[480px]:min-h-[34px]">
          {profile ? "Save to apply changes." : "Choose your privacy settings before reserving."}
        </span>
      </div>
    </form>
  );
  return (
    <Shell signedIn={!unauthorized}>
      <section
        className={`group mx-auto my-12 w-full flex-1 max-[480px]:my-8 ${editing || !profile ? "max-w-[620px]" : "max-w-[1080px]"}`}
      >
        {profile ? (
          <div className={card}>
            {editing ? (
              <>
                <div className="mb-7 flex items-start justify-between gap-5 max-[480px]:mb-5">
                  <h1 className={pageHeading}>Edit profile</h1>
                  <button
                    type="button"
                    className="quiet"
                    disabled={busy || uploading}
                    onClick={() => {
                      setDraft({ ...empty, ...profile });
                      setPreview(null);
                      setMessage("");
                      setAvatarMessage("");
                      setEditing(false);
                    }}
                  >
                    Cancel
                  </button>
                </div>
                {editor}
                <AgentSharing />
              </>
            ) : (
              <ProfileDetails
                profile={{ ...profile, avatarURL: profile.avatarURL ?? undefined }}
                stats={stats}
                catalog={initialCatalog}
                actions={
                  <button
                    type="button"
                    className="quiet profile-edit-button shrink-0 rounded-md border border-line bg-surface px-3 py-2"
                    onClick={() => {
                      setMessage("");
                      setEditing(true);
                    }}
                  >
                    Edit profile
                  </button>
                }
              />
            )}
          </div>
        ) : (
          <>
            <div className="mb-7 flex items-start justify-between gap-5 max-[480px]:mb-5">
              <div>
                <h1 className={pageHeading}>Your profile</h1>
                <p className="m-0 max-w-[360px] text-[13px] text-muted">
                  A small place for your name and the tools you choose to share.
                </p>
              </div>
            </div>
            {unauthorized ? (
              <div className="min-h-[400px] rounded-[14px] border border-line p-7">
                <h2 className="text-[20px] font-medium">Make it yours</h2>
                <p className="max-w-[370px] text-[13px] leading-[1.7] text-muted">
                  Sign in to reserve a username and choose what appears on your profile.
                </p>
                <a className="button-link" href="/?next=/profile">
                  Sign in
                </a>
              </div>
            ) : (
              editor
            )}
          </>
        )}
        {(message || !profile || editing) && (
          <p
            className={`profile-feedback mx-0 mt-3 mb-0 h-[60px] overflow-auto text-[12px] leading-[1.7] group-has-[.profile-edit-button]:h-6 ${failed ? "text-danger" : "text-positive"}`}
            role={failed ? "alert" : "status"}
          >
            {message || "\u00a0"}
            {failed && !profile && !draft.username && (
              <button type="button" className="quiet m-0 ml-2" onClick={() => setRetry(retry + 1)}>
                Try again
              </button>
            )}
          </p>
        )}
        {profile && !editing && (
          <p className={publicNote}>
            {profile.visibility === "private" ? (
              "Your profile is private. Only you can see it."
            ) : stats ? (
              "Screenshots and window titles stay private."
            ) : (
              <>
                Your time isn’t shown yet. Join the <a href="/leaderboard">leaderboard</a> to add
                it.
              </>
            )}{" "}
            <a href={`/@${profile.username}`}>View your profile ↗</a>
          </p>
        )}
      </section>
    </Shell>
  );
}

const weekday = (day: string, style: "narrow" | "long") =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { weekday: style, timeZone: "UTC" });
function Stats({ stats, catalog }: { stats: ProfileStats; catalog: AppEntry[] }) {
  const peak = Math.max(1, ...stats.days.map((day) => day.seconds));
  const appPeak = Math.max(1, ...(stats.apps ?? []).map((app) => app.seconds));
  return (
    <section className="profile-stats mt-6 border-t border-line pt-[22px]" aria-label="Time">
      <dl className="profile-totals m-0 flex flex-wrap gap-x-10 gap-y-3 [&_dd]:m-0 [&_dd]:mt-1 [&_dd]:text-[28px] [&_dd]:font-semibold [&_dd]:tracking-[-0.02em] [&_dd]:tabular-nums [&_dt]:text-[12px] [&_dt]:text-muted">
        <div>
          <dt>Last 7 days</dt>
          <dd>{duration(stats.weekSeconds)}</dd>
        </div>
        <div>
          <dt>All time</dt>
          <dd>{duration(stats.totalSeconds)}</dd>
        </div>
      </dl>
      <ol
        className="profile-week m-0 mt-[22px] grid list-none grid-cols-[repeat(7,1fr)] gap-2 p-0"
        aria-label="Time each day"
      >
        {stats.days.map(({ day, seconds }) => (
          <li
            key={day}
            className="flex flex-col items-center gap-[7px] text-[11px] text-muted"
            title={`${weekday(day, "long")}: ${duration(seconds)}`}
            style={{ "--h": seconds / peak } as CSSProperties}
          >
            {/* Bars are clipped rather than resized, so they never move the layout. */}
            <i
              className="relative block h-16 w-full rounded-[6px_6px_1px_1px] bg-[var(--track)] after:absolute after:inset-0 after:bg-crumb after:[clip-path:inset(calc((1_-_var(--h,0))_*_100%)_0_0_round_6px_6px_1px_1px)]"
              aria-hidden="true"
            />
            <span aria-hidden="true">{weekday(day, "narrow")}</span>
            <span className="sr-only">
              {weekday(day, "long")}: {duration(seconds)}
            </span>
          </li>
        ))}
      </ol>
      {stats.apps && (
        <div className="mt-6 border-t border-line pt-5">
          <h2 className="m-0 mb-3.5 text-[13px] font-medium">Top apps</h2>
          {stats.apps.length ? (
            <ol
              className="m-0 grid list-none grid-cols-1 gap-x-8 p-0 min-[640px]:grid-cols-2"
              aria-label="Top apps by time in the last 7 days"
            >
              {stats.apps.map((app) => (
                <li
                  className="public-app grid min-w-0 grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-b border-line py-3 text-[13px] [&_.app-monogram]:m-0 [&_.app-monogram]:size-[22px] [&_.catalog-app-icon]:m-0 [&_.catalog-app-icon]:size-[22px]"
                  key={app.id ?? app.name}
                >
                  <AppIcon apps={catalog} name={app.name} id={app.id} />
                  <span className="min-w-0 truncate" title={app.name}>
                    {app.name}
                  </span>
                  <span className="shrink-0 text-[12px] text-muted tabular-nums">
                    {duration(app.seconds)}
                  </span>
                  <span
                    className="col-start-2 col-end-4 block h-[2px] overflow-hidden rounded-full bg-[var(--track)]"
                    aria-hidden="true"
                  >
                    <span
                      className="block h-full bg-crumb opacity-50"
                      style={{
                        width: `${Math.min(100, (app.seconds / appPeak) * 100)}%`,
                      }}
                    />
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="m-0 text-[12px] text-muted">No app time in the last 7 days.</p>
          )}
        </div>
      )}
    </section>
  );
}
function ProfileDetails({
  profile,
  stats,
  catalog,
  actions,
}: {
  profile: Omit<ProfileView, "apps">;
  stats: ProfileStats | null;
  catalog: AppEntry[];
  actions?: ReactNode;
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-[18px] max-[600px]:flex-wrap">
        <div className="flex min-w-0 flex-1 items-center gap-[18px] max-[600px]:basis-full">
          <Avatar name={profile.displayName || profile.username} source={profile.avatarURL} />
          <div className="min-w-0">
            <h1 className="m-0 mb-1.5 text-[32px] leading-[1.15] font-medium tracking-[-0.8px] wrap-anywhere max-[480px]:text-[24px]">
              {profile.displayName || profile.username}
            </h1>
            <p className="m-0 text-[13px] wrap-anywhere text-muted">@{profile.username}</p>
          </div>
        </div>
        {actions}
      </div>
      {profile.bio && (
        <p className="mx-0 mt-[22px] mb-0 max-w-[65ch] text-[14px] leading-[1.75] wrap-anywhere whitespace-pre-wrap">
          {profile.bio}
        </p>
      )}
      {(profile.githubUrl || profile.websiteUrl) && (
        <nav className="mt-[18px] flex flex-wrap gap-2.5" aria-label="Profile links">
          <ProfileLink url={profile.githubUrl} kind="github" />
          <ProfileLink url={profile.websiteUrl} kind="website" />
        </nav>
      )}
      {stats && <Stats stats={stats} catalog={catalog} />}
      {stats?.agents && <ProfileAgentStats stats={stats.agents} />}
    </>
  );
}

export function PublicProfile({
  profile,
  stats = null,
  catalog = appSeed,
  failed = false,
  signedIn = false,
}: {
  profile: ProfileView | null;
  stats?: ProfileStats | null;
  catalog?: AppEntry[];
  failed?: boolean;
  signedIn?: boolean;
}) {
  return (
    <Shell signedIn={signedIn}>
      <section className="mx-auto my-16 w-full max-w-[1080px] flex-1 max-[480px]:my-9">
        <div className={card}>
          {profile ? (
            <ProfileDetails profile={profile} stats={stats} catalog={catalog} />
          ) : (
            <div className="flex min-h-[180px] flex-col items-start justify-center">
              <h1 className="m-0 mb-2 text-[25px] font-medium">
                {failed ? "Profile unavailable" : "Profile not found"}
              </h1>
              <p className="max-w-[350px] text-[13px] text-muted">
                {failed
                  ? "We couldn’t load this profile. Please try again."
                  : "This profile is private or doesn’t exist."}
              </p>
              {failed && <button onClick={() => location.reload()}>Try again</button>}
            </div>
          )}
        </div>
        <p className={publicNote}>Screenshots and window titles stay private.</p>
      </section>
    </Shell>
  );
}
