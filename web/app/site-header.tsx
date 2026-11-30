"use client";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ProgressLink } from "./navigation-progress";
import { BrandIcon } from "../lib/brand";
import { applyTheme, readTheme, themes, type Theme } from "../lib/theme";

type Link = { href: string; label: string };
/** Your own pages come first; the leaderboard is the one shared, community page. */
const yourPages: Link[] = [
  { href: "/", label: "Dashboard" },
  { href: "/agents", label: "Coding agents" },
  { href: "/screenshots", label: "Screenshots" },
];
const communityPages: Link[] = [{ href: "/leaderboard", label: "Leaderboard" }];
/** Settings-like pages live in the account menu with the theme and sign out. */
const accountPages: Link[] = [
  { href: "/profile", label: "Profile" },
  { href: "/connections", label: "Connections" },
];
const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const isCurrent = (path: string, href: string) =>
  href === "/" ? path === "/" : path === href || path.startsWith(href + "/");

export function SiteHeader({
  signedIn = false,
  nav = true,
}: {
  /** Session state resolved on the server, so the header renders without a flash. */
  signedIn?: boolean;
  /** Hide navigation and account actions, e.g. on authorization screens. */
  nav?: boolean;
}) {
  const [theme, setTheme] = useState<Theme>("dark");
  const path = usePathname();
  useEffect(() => setTheme(readTheme()), []);
  const chooseTheme = (value: Theme) => {
    applyTheme(value);
    setTheme(value);
  };
  const groups = signedIn ? [yourPages, communityPages] : [communityPages];
  // Below these widths the page links take their own row under the logo. Full class names
  // keep them visible to Tailwind.
  const wrap = signedIn
    ? {
        header: "max-[840px]:flex-wrap",
        nav: "max-[840px]:order-3 max-[840px]:mr-0 max-[840px]:basis-full",
        link: "max-[840px]:pb-3",
      }
    : {
        header: "max-[600px]:flex-wrap",
        nav: "max-[600px]:order-3 max-[600px]:mr-0 max-[600px]:basis-full",
        link: "max-[600px]:pb-3",
      };
  return (
    <header
      className={`flex items-stretch justify-between border-b border-line text-[12px] text-muted ${wrap.header}`}
    >
      <ProgressLink
        className={`mr-auto inline-flex shrink-0 items-center gap-2.5 py-[23px] text-[18px] font-bold tracking-[-0.01em] text-ink max-[400px]:gap-[7px] max-[400px]:text-[15px] ${focusRing}`}
        href="/"
        aria-label="Breadcrumb home"
      >
        <BrandIcon size={25} className="size-[25px] shrink-0 max-[400px]:size-[22px]" />
        Breadcrumb
      </ProgressLink>
      {nav && (
        // The current page's underline sits on the header's own rule.
        <nav
          className={`-mb-px mr-10 flex min-w-0 items-stretch gap-[18px] overflow-x-auto max-[400px]:gap-3.5 [scrollbar-width:none] ${wrap.nav}`}
          aria-label="Main"
        >
          {groups.map((group, index) => (
            <div key={index} className="flex items-stretch gap-[18px] max-[400px]:gap-3.5">
              {index > 0 && (
                <span className={`flex items-center ${wrap.link}`} aria-hidden="true">
                  <span className="h-3.5 w-px bg-frame" />
                </span>
              )}
              {group.map((link) => (
                <ProgressLink
                  key={link.href}
                  href={link.href}
                  className={`flex items-center border-b-2 border-transparent text-[12px] whitespace-nowrap text-muted hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-[current=page]:border-ink aria-[current=page]:text-ink ${wrap.link}`}
                  aria-current={isCurrent(path, link.href) ? "page" : undefined}
                >
                  {link.label}
                </ProgressLink>
              ))}
            </div>
          ))}
        </nav>
      )}
      <div className="flex shrink-0 items-center gap-4 py-[23px] max-[720px]:gap-2 max-[400px]:gap-1">
        <ProgressLink
          href="/download"
          className={`inline-flex items-center gap-1.5 text-[12px] text-secondary hover:text-ink max-[600px]:h-7 max-[600px]:w-6 max-[600px]:justify-center ${focusRing}`}
          aria-label="Download Breadcrumb"
          aria-current={path === "/download" ? "page" : undefined}
        >
          {/* The arrow marks an action rather than another page of your data. */}
          <span className="text-[14px] leading-none max-[600px]:text-[19px]" aria-hidden="true">
            ↓
          </span>
          <span className="max-[600px]:hidden">Download</span>
        </ProgressLink>
        {nav && signedIn ? (
          <AccountMenu path={path} theme={theme} onTheme={chooseTheme} />
        ) : (
          <>
            <select
              className="max-w-[116px] py-1.5 pr-7 pl-3 text-muted max-[600px]:w-[94px] max-[600px]:flex-[0_0_94px] max-[480px]:max-w-[78px] max-[400px]:py-[5px] max-[400px]:pr-6 max-[400px]:pl-2.5 max-[400px]:text-[11px] max-[400px]:[background-position:right_9px_center]"
              aria-label="Theme"
              value={theme}
              onChange={(event) => chooseTheme(event.currentTarget.value as Theme)}
            >
              {themes.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {nav && (
              // Home keeps its sign-in form near the bottom of the page.
              <ProgressLink
                className={`text-[12px] whitespace-nowrap text-muted hover:text-ink ${focusRing}`}
                href={path === "/" ? "#sign-in" : "/?next=" + encodeURIComponent(path)}
              >
                Sign in
              </ProgressLink>
            )}
          </>
        )}
      </div>
    </header>
  );
}

/** Profile, connections, theme and sign out: everything about you rather than your data. */
function AccountMenu({
  path,
  theme,
  onTheme,
}: {
  path: string;
  theme: Theme;
  onTheme: (theme: Theme) => void;
}) {
  const [open, setOpen] = useState(false),
    [signingOut, setSigningOut] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const here = accountPages.some((page) => isCurrent(path, page.href));
  const items = () => [
    ...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]') ??
      []),
  ];
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    items()[0]?.focus();
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);
  async function signOut() {
    setSigningOut(true);
    // A plain request keeps the auth client out of every page's bundle.
    const response = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    }).catch(() => null);
    if (!response?.ok) {
      setSigningOut(false);
      alert("Could not sign out");
      return;
    }
    location.assign("/");
  }
  const item = `flex w-full items-center justify-between rounded-[4px] border-0 bg-transparent px-2.5 py-[9px] text-left text-[12px] font-normal text-ink no-underline hover:bg-raised focus-visible:bg-raised ${focusRing}`;
  return (
    <div
      className="relative"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
        }
        if (!open || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const list = items();
        const index = list.indexOf(document.activeElement as HTMLElement);
        const next =
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? list.length - 1
              : (index + (event.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
        list[next]?.focus();
      }}
    >
      <button
        ref={trigger}
        className={`flex items-center gap-2 rounded-full border border-frame bg-transparent py-1.5 pr-2.5 pl-3.5 text-[12px] hover:bg-transparent hover:text-ink max-[400px]:pr-2 max-[400px]:pl-2.5 max-[400px]:text-[11px] ${here || open ? "text-ink" : "text-secondary"} ${focusRing}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (!open && ["ArrowDown", "ArrowUp"].includes(event.key)) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }
        }}
      >
        Account
        <svg
          viewBox="0 0 16 16"
          width="14"
          height="14"
          fill="none"
          aria-hidden="true"
          className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        >
          <path
            d="m4 6 4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div
          className="absolute top-[calc(100%_+_6px)] right-0 z-30 w-[188px] rounded-[8px] border border-line bg-surface p-1 shadow-[0_8px_24px_#0003]"
          id={id}
          role="menu"
          aria-label="Account"
        >
          {accountPages.map((page) => (
            <ProgressLink
              key={page.href}
              href={page.href}
              role="menuitem"
              tabIndex={-1}
              className={item}
              aria-current={isCurrent(path, page.href) ? "page" : undefined}
            >
              {page.label}
              {isCurrent(path, page.href) && (
                <span className="size-1.5 rounded-full bg-ink" aria-hidden="true" />
              )}
            </ProgressLink>
          ))}
          <div className="mx-1 my-1 h-px bg-line" role="separator" />
          <div role="group" aria-labelledby={id + "-theme"}>
            <div id={id + "-theme"} className="px-2.5 pt-1.5 pb-1 text-[11px] text-subtle">
              Theme
            </div>
            {themes.map((option) => (
              <button
                key={option.value}
                role="menuitemradio"
                aria-checked={theme === option.value}
                tabIndex={-1}
                className={item}
                onClick={() => onTheme(option.value)}
              >
                {option.label}
                <span aria-hidden="true">{theme === option.value ? "✓" : ""}</span>
              </button>
            ))}
          </div>
          <div className="mx-1 my-1 h-px bg-line" role="separator" />
          <button
            role="menuitem"
            tabIndex={-1}
            className={item}
            disabled={signingOut}
            onClick={() => void signOut()}
          >
            {signingOut ? "Signing out…" : "Sign out"}
          </button>
        </div>
      )}
    </div>
  );
}
