"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { BrandIcon } from "../lib/brand";
import { applyTheme, readTheme, themes, type Theme } from "../lib/theme";

const accountLinks = [
  { href: "/", label: "Dashboard" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/agents", label: "Coding agents" },
  { href: "/screenshots", label: "Screenshots" },
  { href: "/connections", label: "Connections" },
  { href: "/profile", label: "Profile" },
];
const publicLinks = [{ href: "/leaderboard", label: "Leaderboard" }];

export function SiteHeader({
  signedIn = false,
  nav = true,
}: {
  /** Session state resolved on the server, so the header renders without a flash. */
  signedIn?: boolean;
  /** Hide navigation and account actions, e.g. on authorization screens. */
  nav?: boolean;
}) {
  const [theme, setTheme] = useState<Theme>("dark"),
    [signingOut, setSigningOut] = useState(false);
  const path = usePathname();
  useEffect(() => setTheme(readTheme()), []);
  const links = signedIn ? accountLinks : publicLinks;
  // The signed-in nav needs about 850px beside the logo and actions, so it takes its own row
  // sooner. Full class names keep them visible to Tailwind.
  const wrap = signedIn
    ? {
        header: "max-[920px]:flex-wrap max-[920px]:gap-y-3.5",
        nav: "max-[920px]:order-3 max-[920px]:mr-0 max-[920px]:basis-full max-[920px]:gap-4",
      }
    : {
        header: "max-[600px]:flex-wrap max-[600px]:gap-y-3.5",
        nav: "max-[600px]:order-3 max-[600px]:mr-0 max-[600px]:basis-full max-[600px]:gap-4",
      };
  const current = (href: string) =>
    href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
  return (
    <header
      className={`flex items-center justify-between border-b border-line py-[23px] text-[12px] text-muted ${wrap.header}`}
    >
      <a
        className="mr-auto inline-flex shrink-0 items-center gap-2.5 text-[18px] font-bold tracking-[-0.01em] text-ink max-[400px]:gap-[7px] max-[400px]:text-[15px]"
        href="/"
        aria-label="Breadcrumb home"
      >
        <BrandIcon size={25} className="size-[25px] shrink-0 max-[400px]:size-[22px]" />
        Breadcrumb
      </a>
      {nav && (
        <nav
          className={`mr-[22px] -my-1 flex min-w-0 items-center gap-[18px] overflow-x-auto py-1 [scrollbar-width:none] ${wrap.nav}`}
          aria-label="Main"
        >
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="text-[12px] whitespace-nowrap text-muted hover:text-ink aria-[current=page]:text-ink"
              aria-current={current(link.href) ? "page" : undefined}
            >
              {link.label}
            </a>
          ))}
        </nav>
      )}
      <div className="flex items-center gap-4 max-[720px]:gap-2 max-[600px]:max-w-[calc(100%-120px)] max-[600px]:min-w-0 max-[600px]:flex-wrap max-[600px]:justify-end max-[400px]:gap-1">
        <a
          href="/download"
          className="text-[12px] text-secondary max-[600px]:inline-flex max-[600px]:h-7 max-[600px]:w-6 max-[600px]:items-center max-[600px]:justify-center max-[600px]:text-[11px]"
          aria-label="Download Breadcrumb"
        >
          <span className="max-[600px]:hidden">Download</span>
          <span className="hidden max-[600px]:inline max-[600px]:text-[19px]" aria-hidden="true">
            ↓
          </span>
        </a>
        <select
          className="max-w-[116px] py-1.5 pr-7 pl-3 text-muted max-[600px]:w-[94px] max-[600px]:flex-[0_0_94px] max-[480px]:max-w-[78px] max-[400px]:py-[5px] max-[400px]:pr-6 max-[400px]:pl-2.5 max-[400px]:text-[11px] max-[400px]:[background-position:right_9px_center]"
          aria-label="Theme"
          value={theme}
          onChange={(event) => {
            const value = event.currentTarget.value as Theme;
            applyTheme(value);
            setTheme(value);
          }}
        >
          {themes.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        {nav &&
          (signedIn ? (
            <button
              className="quiet px-2 py-1.5 text-[12px] max-[400px]:px-1 max-[400px]:text-[11px]"
              disabled={signingOut}
              onClick={async () => {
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
              }}
            >
              Sign out
            </button>
          ) : (
            // Home keeps its sign-in form near the bottom of the page.
            <a
              className="text-[12px] whitespace-nowrap text-muted hover:text-ink"
              href={path === "/" ? "#sign-in" : "/?next=" + encodeURIComponent(path)}
            >
              Sign in
            </a>
          ))}
      </div>
    </header>
  );
}
